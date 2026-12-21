-- FA-A.24 — SMS as a channel (Twilio, numbers +1 only).
--
-- Production before this migration (supabase-prod, read-only, 2026-12-21):
--   messages_channel_check          CHECK (channel = ANY (ARRAY['email','whatsapp','instagram']))
--   inquiry_events_channel_check    CHECK (channel IS NULL OR channel = ANY (ARRAY['email','whatsapp','instagram','stripe','app']))
--   unmatched_messages_source_check CHECK (source = ANY (ARRAY['whatsapp','email']))
-- Each of them only gains 'sms'; every row that passed before still passes.
--
-- 1. 'sms' is allowed in messages.channel, inquiry_events.channel and unmatched_messages.source
--    (tj 2026-12-21: an SMS whose sender matches no inquiry, or several, goes to the unmatched list).
-- 2. An unmatched SMS is kept once per Twilio message id (Twilio retries a webhook it thinks failed).
-- 3. record_inbound_sms(): an SMS from a matched sender is stored, the inquiry's last contact is moved
--    and message.received is written in ONE transaction (CLAUDE.md rule 5). The same Twilio message id
--    twice stores nothing the second time (messages.external_id is UNIQUE) and returns NULL.
--    SECURITY INVOKER, search_path '', EXECUTE for the service role only: the webhook calls it after
--    checking Twilio's signature.

-- ────────────────────────────────────────────────────────
-- 1. 'sms' in the three lists
-- ────────────────────────────────────────────────────────
ALTER TABLE public.messages DROP CONSTRAINT messages_channel_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_channel_check
  CHECK (channel = ANY (ARRAY['email', 'whatsapp', 'instagram', 'sms']));

ALTER TABLE public.inquiry_events DROP CONSTRAINT inquiry_events_channel_check;
ALTER TABLE public.inquiry_events ADD CONSTRAINT inquiry_events_channel_check
  CHECK (channel IS NULL OR channel = ANY (ARRAY['email', 'whatsapp', 'instagram', 'stripe', 'app', 'sms']));

ALTER TABLE public.unmatched_messages DROP CONSTRAINT unmatched_messages_source_check;
ALTER TABLE public.unmatched_messages ADD CONSTRAINT unmatched_messages_source_check
  CHECK (source = ANY (ARRAY['whatsapp', 'email', 'sms']));

-- ────────────────────────────────────────────────────────
-- 2. One unmatched row per Twilio message id
-- ────────────────────────────────────────────────────────
CREATE UNIQUE INDEX unmatched_messages_sms_sid_key
  ON public.unmatched_messages ((raw_payload ->> 'message_sid'))
  WHERE source = 'sms';

-- ────────────────────────────────────────────────────────
-- 3. An SMS from a matched sender: message + event in one transaction
-- ────────────────────────────────────────────────────────
CREATE FUNCTION public.record_inbound_sms(
  p_inquiry_id     UUID,
  p_counterpart    TEXT,
  p_body           TEXT,
  p_message_sid    TEXT,
  p_counterpart_id UUID DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_id UUID;
BEGIN
  IF p_message_sid IS NULL OR p_message_sid !~ '^(SM|MM)[0-9a-f]{32}$' THEN
    RAISE EXCEPTION 'not a Twilio message id' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.messages (inquiry_id, direction, channel, counterpart, counterpart_id, body, external_id, status)
  VALUES (p_inquiry_id, 'inbound', 'sms', p_counterpart, p_counterpart_id, p_body, p_message_sid, 'received')
  ON CONFLICT (external_id) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RETURN NULL;  -- the same SMS again: stored the first time
  END IF;

  UPDATE public.inquiries SET last_contact_at = now() WHERE id = p_inquiry_id;

  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, message_id)
  VALUES (p_inquiry_id, 'message.received', CASE WHEN p_counterpart = 'guide' THEN 'guide' ELSE 'angler' END,
          'webhook', 'sms', v_id);

  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.record_inbound_sms(UUID, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_inbound_sms(UUID, TEXT, TEXT, TEXT, UUID) TO service_role;
