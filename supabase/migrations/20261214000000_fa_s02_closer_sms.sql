-- FA-S.02 (tj 2026-12-14) — the Closer's SMS channel (Twilio, US toll-free number).
--
--   messages.channel            + 'sms'
--   messages.drafted_by         + 'closer'   (the bot's own SMS; src/lib/closer/thread.ts reads it)
--   inquiry_events.channel      + 'sms'
--   unmatched_messages.source   + 'sms'      (an SMS from a number no open inquiry has)
--   sms_opt_outs                NEW: a phone that sent STOP / UNSUBSCRIBE. Never gets another SMS:
--                               no UPDATE or DELETE for anyone, START does not undo it.
--
--   record_closer_sms_outbound  NEW: the bot's SMS → messages row + message.sent + closer.sms_sent
--   record_closer_sms_inbound   NEW: a client's SMS → messages row + message.received + closer.sms_received
--   record_sms_opt_out          NEW: STOP → sms_opt_outs row + closer.sms_opted_out (if an inquiry matched)
--   record_closer_takeover      NEW: tj takes the thread over / stops the bot → closer.human_took_over
--
-- Each function writes the row and its events in one transaction (CLAUDE.md rule 5).
-- Payloads carry no phone number and no message text. Event types: src/lib/events/types.ts.
-- service_role only. Existing functions and rows are not touched.

-- ─── Channel values ─────────────────────────────────────────────────────────
ALTER TABLE public.messages DROP CONSTRAINT messages_channel_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_channel_check
  CHECK (channel IN ('email', 'whatsapp', 'instagram', 'sms'));

ALTER TABLE public.messages DROP CONSTRAINT messages_drafted_by_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_drafted_by_check
  CHECK (drafted_by IN ('admin', 'agent', 'closer'));

ALTER TABLE public.inquiry_events DROP CONSTRAINT inquiry_events_channel_check;
ALTER TABLE public.inquiry_events ADD CONSTRAINT inquiry_events_channel_check
  CHECK (channel IS NULL OR channel IN ('email', 'whatsapp', 'instagram', 'stripe', 'app', 'sms'));

ALTER TABLE public.unmatched_messages DROP CONSTRAINT unmatched_messages_source_check;
ALTER TABLE public.unmatched_messages ADD CONSTRAINT unmatched_messages_source_check
  CHECK (source IN ('whatsapp', 'email', 'sms'));

-- ─── Opt-outs ───────────────────────────────────────────────────────────────
CREATE TABLE public.sms_opt_outs (
  phone        text        PRIMARY KEY CHECK (phone ~ '^\+[1-9][0-9]{6,14}$'),
  keyword      text        NOT NULL,
  inquiry_id   uuid        REFERENCES public.inquiries (id) ON DELETE SET NULL,
  opted_out_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.sms_opt_outs IS
  'FA-S.02: phones (E.164) that replied STOP/UNSUBSCRIBE to the Closer. No SMS ever goes to them again; '
  'rows are never updated or deleted (START does not undo an opt-out, tj 2026-12-14). service_role only.';

ALTER TABLE public.sms_opt_outs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sms_opt_outs FROM PUBLIC, anon, authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON public.sms_opt_outs FROM service_role;
GRANT SELECT, INSERT ON public.sms_opt_outs TO service_role;

-- ─── The bot's SMS ──────────────────────────────────────────────────────────
CREATE FUNCTION public.record_closer_sms_outbound(
  p_inquiry_id  uuid,
  p_body        text,
  p_external_id text
) RETURNS uuid
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = ''
AS $$
DECLARE
  v_id  uuid;
  v_ext text := nullif(btrim(coalesce(p_external_id, '')), '');
BEGIN
  IF p_body IS NULL OR btrim(p_body) = '' THEN
    RAISE EXCEPTION 'record_closer_sms_outbound: empty body' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.messages (inquiry_id, channel, direction, counterpart, body, external_id, status, drafted_by, occurred_at)
  VALUES (p_inquiry_id, 'sms', 'outbound', 'angler', p_body, v_ext, 'sent', 'closer', now())
  RETURNING id INTO v_id;

  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, message_id, payload)
  VALUES
    (p_inquiry_id, 'message.sent',     'agent', 'app', 'sms', v_id, jsonb_build_object('drafted_by', 'closer')),
    (p_inquiry_id, 'closer.sms_sent',  'agent', 'app', 'sms', v_id, jsonb_build_object('chars', char_length(p_body)));

  RETURN v_id;
END;
$$;

-- ─── A client's SMS (matched to an inquiry) ─────────────────────────────────
CREATE FUNCTION public.record_closer_sms_inbound(
  p_inquiry_id  uuid,
  p_body        text,
  p_external_id text,
  p_occurred_at timestamptz
) RETURNS uuid
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = ''
AS $$
DECLARE
  v_id  uuid;
  v_ext text := nullif(btrim(coalesce(p_external_id, '')), '');
BEGIN
  -- Twilio retries a webhook it did not see answered: the same MessageSid is stored once.
  IF v_ext IS NOT NULL THEN
    SELECT m.id INTO v_id FROM public.messages m
     WHERE m.channel = 'sms' AND m.direction = 'inbound' AND m.external_id = v_ext;
  END IF;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  INSERT INTO public.messages (inquiry_id, channel, direction, counterpart, body, external_id, status, drafted_by, occurred_at)
  VALUES (p_inquiry_id, 'sms', 'inbound', 'angler', coalesce(p_body, ''), v_ext, 'received', NULL, coalesce(p_occurred_at, now()))
  RETURNING id INTO v_id;

  UPDATE public.inquiries SET last_contact_at = now() WHERE id = p_inquiry_id;

  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, message_id, payload)
  VALUES
    (p_inquiry_id, 'message.received',    'angler', 'webhook', 'sms', v_id, '{}'::jsonb),
    (p_inquiry_id, 'closer.sms_received', 'angler', 'webhook', 'sms', v_id, jsonb_build_object('chars', char_length(coalesce(p_body, ''))));

  RETURN v_id;
END;
$$;

-- ─── STOP ───────────────────────────────────────────────────────────────────
CREATE FUNCTION public.record_sms_opt_out(
  p_phone      text,
  p_keyword    text,
  p_inquiry_id uuid DEFAULT NULL
) RETURNS boolean
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = ''
AS $$
DECLARE
  v_new boolean;
BEGIN
  INSERT INTO public.sms_opt_outs (phone, keyword, inquiry_id)
  VALUES (p_phone, upper(btrim(p_keyword)), p_inquiry_id)
  ON CONFLICT (phone) DO NOTHING;
  v_new := FOUND;

  IF v_new AND p_inquiry_id IS NOT NULL THEN
    INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, payload)
    VALUES (p_inquiry_id, 'closer.sms_opted_out', 'angler', 'webhook', 'sms',
            jsonb_build_object('keyword', upper(btrim(p_keyword))));
  END IF;

  RETURN v_new;
END;
$$;

-- ─── tj takes the thread over ───────────────────────────────────────────────
CREATE FUNCTION public.record_closer_takeover(
  p_inquiry_id uuid,
  p_admin_id   uuid,
  p_mode       text
) RETURNS text
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = ''
AS $$
BEGIN
  IF p_admin_id IS NULL THEN
    RAISE EXCEPTION 'record_closer_takeover: admin id is required' USING ERRCODE = '22004';
  END IF;
  IF p_mode NOT IN ('take_over', 'stop') THEN
    RAISE EXCEPTION 'record_closer_takeover: mode must be take_over or stop' USING ERRCODE = '22023';
  END IF;

  -- The row lock serialises two clicks: the second one sees the first event.
  PERFORM 1 FROM public.inquiries i WHERE i.id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;
  IF EXISTS (SELECT 1 FROM public.inquiry_events e WHERE e.inquiry_id = p_inquiry_id AND e.type = 'closer.human_took_over') THEN
    RETURN 'already';
  END IF;

  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, payload)
  VALUES (p_inquiry_id, 'closer.human_took_over', 'admin', p_admin_id::text, 'app', 'sms',
          jsonb_build_object('mode', p_mode));
  RETURN 'taken_over';
END;
$$;

COMMENT ON FUNCTION public.record_closer_sms_outbound(uuid, text, text) IS
  'FA-S.02: the Closer''s SMS → messages (channel sms, drafted_by closer) + message.sent + closer.sms_sent. service_role only.';
COMMENT ON FUNCTION public.record_closer_sms_inbound(uuid, text, text, timestamptz) IS
  'FA-S.02: a client''s SMS → messages (channel sms, inbound) + message.received + closer.sms_received; a repeated MessageSid is stored once. service_role only.';
COMMENT ON FUNCTION public.record_sms_opt_out(text, text, uuid) IS
  'FA-S.02: STOP/UNSUBSCRIBE → sms_opt_outs + closer.sms_opted_out (when an inquiry matched). Returns false if the phone had opted out already. service_role only.';
COMMENT ON FUNCTION public.record_closer_takeover(uuid, uuid, text) IS
  'FA-S.02: tj takes the thread over (take_over) or stops the bot (stop) → closer.human_took_over, once per inquiry. service_role only.';

-- ─── EXECUTE: service_role only ─────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.record_closer_sms_outbound(uuid, text, text)              FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_closer_sms_inbound(uuid, text, text, timestamptz)  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_sms_opt_out(text, text, uuid)                      FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_closer_takeover(uuid, uuid, text)                  FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.record_closer_sms_outbound(uuid, text, text)              TO service_role;
GRANT  EXECUTE ON FUNCTION public.record_closer_sms_inbound(uuid, text, text, timestamptz)  TO service_role;
GRANT  EXECUTE ON FUNCTION public.record_sms_opt_out(text, text, uuid)                      TO service_role;
GRANT  EXECUTE ON FUNCTION public.record_closer_takeover(uuid, uuid, text)                  TO service_role;
