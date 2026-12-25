-- FA-A.42 — ordering an offer: who prepares it, by when, from which accepted data, and where it stands.
--
-- 1. Table `offer_requests`: one row per order. asked → ready → sent, or withdrawn. At most one open
--    (asked or ready) per inquiry. The data is what a person accepted; nothing changes it afterwards.
-- 2. Writes: one function per change, each with exactly one inquiry_events row in the same transaction,
--    all behind the same lock of the inquiry as the offer file (lock_client_offer).
-- 3. Only a file uploaded after the order counts as its offer (tj, 2026-12-25): the file that was current
--    when it was asked is remembered in stale_file_id and refused.
-- 4. Two functions that are live are replaced, with the same arguments. Without an open order both do
--    exactly what they did: client_offer_mark refuses to turn the marker off while an offer is being
--    prepared (tj, 2026-12-25); client_offer_file_withdraw also sends a ready order back to be prepared.
--
-- Additive only. Undo, before the code ships: put back client_offer_mark from 20261223200000 and
-- client_offer_file_withdraw from 20261224200000, remove the new functions and the table. Events already
-- written stay (inquiry_events is append-only).

-- ────────────────────────────────────────────────────────
-- 1. The orders
-- ────────────────────────────────────────────────────────
CREATE TABLE public.offer_requests (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id       UUID        NOT NULL REFERENCES public.inquiries(id) ON DELETE CASCADE,
  -- The person of the team who prepares the offer, and the one who asked for it and sends it.
  assignee_id      UUID        NOT NULL,
  asked_by         UUID        NOT NULL,
  asked_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- What the person accepted. NULL: not known.
  wants            TEXT,
  trip_dates       TEXT,
  anglers          INTEGER,
  budget           TEXT,
  -- A day by the Warsaw clock, that day included.
  deadline         DATE        NOT NULL,

  state            TEXT        NOT NULL DEFAULT 'asked',
  -- The offer file that was current when it was asked: not the answer to this order.
  stale_file_id    UUID        REFERENCES public.client_offer_files(id) ON DELETE SET NULL,
  ready_at         TIMESTAMPTZ,
  ready_by         UUID,
  -- sent_message_id: the reply that carried the offer; NULL when a person marked it as sent.
  closed_at        TIMESTAMPTZ,
  closed_by        UUID,
  sent_message_id  UUID        REFERENCES public.messages(id) ON DELETE SET NULL,

  -- The e-mail to the assignee. 'sending' for longer than 2 minutes counts as failed.
  email_state      TEXT        NOT NULL DEFAULT 'sending',
  email_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT offer_requests_state CHECK (state IN ('asked', 'ready', 'sent', 'withdrawn')),
  CONSTRAINT offer_requests_wants CHECK (wants IS NULL OR (btrim(wants) <> '' AND char_length(wants) <= 2000)),
  CONSTRAINT offer_requests_trip_dates CHECK (trip_dates IS NULL OR (btrim(trip_dates) <> '' AND char_length(trip_dates) <= 200)),
  CONSTRAINT offer_requests_anglers CHECK (anglers BETWEEN 1 AND 99),
  CONSTRAINT offer_requests_budget CHECK (budget IS NULL OR (btrim(budget) <> '' AND char_length(budget) <= 200)),
  CONSTRAINT offer_requests_ready CHECK ((ready_at IS NULL) = (ready_by IS NULL)
    AND (state <> 'ready' OR ready_at IS NOT NULL) AND (state <> 'asked' OR ready_at IS NULL)),
  CONSTRAINT offer_requests_closed CHECK ((closed_at IS NULL) = (closed_by IS NULL) AND (closed_at IS NOT NULL) = (state IN ('sent', 'withdrawn'))),
  CONSTRAINT offer_requests_message CHECK (sent_message_id IS NULL OR state = 'sent'),
  CONSTRAINT offer_requests_email CHECK (email_state IN ('sending', 'sent', 'failed'))
);

CREATE UNIQUE INDEX offer_requests_one_open ON public.offer_requests (inquiry_id) WHERE state IN ('asked', 'ready');
CREATE INDEX offer_requests_inquiry ON public.offer_requests (inquiry_id, asked_at);
CREATE INDEX offer_requests_stale_file ON public.offer_requests (stale_file_id);
CREATE INDEX offer_requests_sent_message ON public.offer_requests (sent_message_id);

COMMENT ON TABLE public.offer_requests IS
  'Orders of a client''s offer inside the team (FA-A.42): who prepares it, by when, the data a person accepted, and its state. At most one open per inquiry. Written by the offer_request_* functions and client_offer_file_withdraw only. Service role only.';

ALTER TABLE public.offer_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.offer_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.offer_requests TO service_role;
CREATE POLICY "service_role full access on offer_requests"
  ON public.offer_requests FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ────────────────────────────────────────────────────────
-- 2. The writes, each with its event in one transaction
-- ────────────────────────────────────────────────────────

-- A person's change of one order: the lock of the inquiry, then the order in one of p_states, or FA409.
CREATE FUNCTION public.lock_offer_request(p_inquiry_id UUID, p_actor UUID, p_request_id UUID, p_states TEXT[])
RETURNS public.offer_requests
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_request public.offer_requests;
BEGIN
  PERFORM public.lock_client_offer(p_inquiry_id, p_actor);
  SELECT * INTO v_request FROM public.offer_requests
   WHERE id = p_request_id AND inquiry_id = p_inquiry_id AND state = ANY (p_states) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this offer request was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  RETURN v_request;
END $$;

CREATE FUNCTION public.check_offer_deadline(p_deadline DATE) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF p_deadline IS NULL THEN
    RAISE EXCEPTION 'set a deadline' USING ERRCODE = '22023';
  END IF;
  IF p_deadline < (now() AT TIME ZONE 'Europe/Warsaw')::date THEN
    RAISE EXCEPTION 'the deadline cannot be in the past' USING ERRCODE = '22023';
  END IF;
END $$;

-- "Accept and ask". Turns the marker on when it was off; the event says so. An open order: FA409. A lost
-- or cancelled client: 55000. Not a person of the team, or no deadline: 22023. Returns the order; its
-- e-mail starts as 'sending' and is sent by the site.
CREATE FUNCTION public.offer_request_add(
  p_inquiry_id UUID, p_actor UUID, p_assignee UUID, p_deadline DATE,
  p_wants TEXT DEFAULT NULL, p_trip_dates TEXT DEFAULT NULL, p_anglers INTEGER DEFAULT NULL, p_budget TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_marked BOOLEAN := public.lock_client_offer(p_inquiry_id, p_actor);
  v_status TEXT;
  v_new    UUID;
BEGIN
  PERFORM public.check_offer_deadline(p_deadline);
  PERFORM 1 FROM public.profiles WHERE id = p_assignee AND role IN ('admin', 'staff');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'choose a person of the team' USING ERRCODE = '22023';
  END IF;
  SELECT status INTO v_status FROM public.inquiries WHERE id = p_inquiry_id;
  IF v_status IN ('lost', 'cancelled') THEN
    RAISE EXCEPTION 'this client is %, no offer can be asked for', v_status USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM public.offer_requests WHERE inquiry_id = p_inquiry_id AND state IN ('asked', 'ready');
  IF FOUND THEN
    RAISE EXCEPTION 'an offer for this client has already been asked for' USING ERRCODE = 'FA409';
  END IF;

  IF NOT v_marked THEN
    UPDATE public.inquiries SET has_custom_offer = true WHERE id = p_inquiry_id;
  END IF;
  INSERT INTO public.offer_requests (inquiry_id, assignee_id, asked_by, wants, trip_dates, anglers, budget, deadline, stale_file_id)
  VALUES (p_inquiry_id, p_assignee, p_actor, nullif(btrim(p_wants), ''), nullif(btrim(p_trip_dates), ''), p_anglers, nullif(btrim(p_budget), ''), p_deadline,
    (SELECT f.id FROM public.client_offer_files f WHERE f.inquiry_id = p_inquiry_id AND f.retired_at IS NULL))
  RETURNING id INTO v_new;
  PERFORM public.care_event(p_inquiry_id, 'offer.requested', p_actor, jsonb_build_object(
    'request_id', v_new, 'assignee_id', p_assignee, 'deadline', p_deadline, 'marked', NOT v_marked));
  RETURN v_new;
END $$;

-- "Change deadline", while the offer is being prepared.
CREATE FUNCTION public.offer_request_deadline(p_inquiry_id UUID, p_actor UUID, p_request_id UUID, p_deadline DATE) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_request public.offer_requests := public.lock_offer_request(p_inquiry_id, p_actor, p_request_id, ARRAY['asked']);
BEGIN
  PERFORM public.check_offer_deadline(p_deadline);
  IF v_request.deadline = p_deadline THEN
    RAISE EXCEPTION 'this is already the deadline' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.offer_requests SET deadline = p_deadline WHERE id = p_request_id;
  PERFORM public.care_event(p_inquiry_id, 'offer.request_deadline_changed', p_actor,
    jsonb_build_object('request_id', p_request_id, 'from', v_request.deadline, 'to', p_deadline));
END $$;

-- "Withdraw", until the offer has gone to the client. The marker and the files stay.
CREATE FUNCTION public.offer_request_withdraw(p_inquiry_id UUID, p_actor UUID, p_request_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.lock_offer_request(p_inquiry_id, p_actor, p_request_id, ARRAY['asked', 'ready']);
  UPDATE public.offer_requests SET state = 'withdrawn', closed_at = now(), closed_by = p_actor WHERE id = p_request_id;
  PERFORM public.care_event(p_inquiry_id, 'offer.request_withdrawn', p_actor, jsonb_build_object('request_id', p_request_id));
END $$;

-- "Offer ready". Without a current file uploaded after the order: 55000.
CREATE FUNCTION public.offer_request_ready(p_inquiry_id UUID, p_actor UUID, p_request_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_request public.offer_requests := public.lock_offer_request(p_inquiry_id, p_actor, p_request_id, ARRAY['asked']);
  v_file    UUID;
BEGIN
  SELECT f.id INTO v_file FROM public.client_offer_files f
   WHERE f.inquiry_id = p_inquiry_id AND f.retired_at IS NULL AND f.id IS DISTINCT FROM v_request.stale_file_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'upload the offer first' USING ERRCODE = '55000';
  END IF;
  UPDATE public.offer_requests SET state = 'ready', ready_at = now(), ready_by = p_actor WHERE id = p_request_id;
  PERFORM public.care_event(p_inquiry_id, 'offer.request_ready', p_actor, jsonb_build_object('request_id', p_request_id, 'file_id', v_file));
END $$;

-- "Mark as sent": a ready offer that went out another way.
CREATE FUNCTION public.offer_request_mark_sent(p_inquiry_id UUID, p_actor UUID, p_request_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.lock_offer_request(p_inquiry_id, p_actor, p_request_id, ARRAY['ready']);
  UPDATE public.offer_requests SET state = 'sent', closed_at = now(), closed_by = p_actor WHERE id = p_request_id;
  PERFORM public.care_event(p_inquiry_id, 'offer.request_sent', p_actor, jsonb_build_object('request_id', p_request_id, 'by_hand', true));
END $$;

-- A reply with an offer file went out: closes the open order, ready or not, when that file was uploaded
-- after it. Otherwise nothing is written. Only for a message to the client that really went out: 55000.
CREATE FUNCTION public.offer_request_sent_with(p_inquiry_id UUID, p_actor UUID, p_message_id UUID, p_file_id UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_request UUID;
BEGIN
  PERFORM public.lock_client_offer(p_inquiry_id, p_actor);
  PERFORM 1 FROM public.messages WHERE id = p_message_id AND inquiry_id = p_inquiry_id
    AND direction = 'outbound' AND counterpart = 'angler' AND status IN ('sent', 'delivered', 'read');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this message did not go out to the client' USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM public.client_offer_files WHERE id = p_file_id AND inquiry_id = p_inquiry_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not an offer file of this client' USING ERRCODE = '22023';
  END IF;
  SELECT r.id INTO v_request FROM public.offer_requests r
   WHERE r.inquiry_id = p_inquiry_id AND r.state IN ('asked', 'ready') AND r.stale_file_id IS DISTINCT FROM p_file_id
     AND EXISTS (SELECT 1 FROM public.client_offer_files f WHERE f.id = p_file_id AND (f.retired_at IS NULL OR f.retired_at > r.asked_at));
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE public.offer_requests SET state = 'sent', closed_at = now(), closed_by = p_actor, sent_message_id = p_message_id WHERE id = v_request;
  PERFORM public.care_event(p_inquiry_id, 'offer.request_sent', p_actor,
    jsonb_build_object('request_id', v_request, 'by_hand', false, 'message_id', p_message_id, 'file_id', p_file_id));
  RETURN true;
END $$;

-- "Send again": only after the e-mail failed, or said nothing for 2 minutes. Two clicks: one goes on.
CREATE FUNCTION public.offer_request_email_again(p_inquiry_id UUID, p_actor UUID, p_request_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_request public.offer_requests := public.lock_offer_request(p_inquiry_id, p_actor, p_request_id, ARRAY['asked']);
BEGIN
  IF v_request.email_state = 'sent' THEN
    RAISE EXCEPTION 'the e-mail has already gone out' USING ERRCODE = 'FA409';
  END IF;
  IF v_request.email_state = 'sending' AND v_request.email_started_at > now() - interval '2 minutes' THEN
    RAISE EXCEPTION 'the e-mail is being sent' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.offer_requests SET email_state = 'sending', email_started_at = now() WHERE id = p_request_id;
  PERFORM public.care_event(p_inquiry_id, 'offer.request_email_retried', p_actor, jsonb_build_object('request_id', p_request_id));
END $$;

-- What became of the e-mail. "Sent" is final: a late answer of an earlier try cannot undo it (FA409).
-- The event is the system's; no person is named.
CREATE FUNCTION public.offer_request_email_done(p_inquiry_id UUID, p_request_id UUID, p_sent BOOLEAN) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF p_sent IS NULL THEN
    RAISE EXCEPTION 'the e-mail either went out or not' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  UPDATE public.offer_requests SET email_state = CASE WHEN p_sent THEN 'sent' ELSE 'failed' END
   WHERE id = p_request_id AND inquiry_id = p_inquiry_id AND (email_state = 'sending' OR (p_sent AND email_state = 'failed'));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the e-mail is already settled' USING ERRCODE = 'FA409';
  END IF;
  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, payload)
  VALUES (p_inquiry_id, 'offer.request_emailed', 'system', 'app', 'email', jsonb_build_object('request_id', p_request_id, 'sent', p_sent));
END $$;

-- ────────────────────────────────────────────────────────
-- 3. Two live functions, with the new parts
-- ────────────────────────────────────────────────────────

-- As in 20261223200000, and the marker stays on while an offer is asked for or waits to be sent: 55000.
CREATE OR REPLACE FUNCTION public.client_offer_mark(p_inquiry_id UUID, p_actor UUID, p_on BOOLEAN) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_marked BOOLEAN := public.lock_client_offer(p_inquiry_id, p_actor);
BEGIN
  IF p_on IS NULL THEN
    RAISE EXCEPTION 'the marker is either on or off' USING ERRCODE = '22023';
  END IF;
  IF v_marked = p_on THEN
    RAISE EXCEPTION 'the offer marker was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  IF NOT p_on THEN
    PERFORM 1 FROM public.offer_requests WHERE inquiry_id = p_inquiry_id AND state IN ('asked', 'ready');
    IF FOUND THEN
      RAISE EXCEPTION 'an offer has been asked for, withdraw that first' USING ERRCODE = '55000';
    END IF;
  END IF;
  UPDATE public.inquiries SET has_custom_offer = p_on WHERE id = p_inquiry_id;
  PERFORM public.care_event(p_inquiry_id, 'offer.custom_set', p_actor, jsonb_build_object('value', p_on));
END $$;

-- As in 20261224200000, and an offer that was ready goes back to be prepared. Still one event; it names
-- the order that went back, when there was one.
CREATE OR REPLACE FUNCTION public.client_offer_file_withdraw(p_inquiry_id UUID, p_actor UUID, p_file_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_publication UUID;
  v_request     UUID;
BEGIN
  PERFORM public.lock_client_offer(p_inquiry_id, p_actor);
  UPDATE public.client_offer_files SET retired_at = now(), retired_by = p_actor
   WHERE id = p_file_id AND inquiry_id = p_inquiry_id AND retired_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the offer file was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.client_offer_publications SET ended_at = now(), ended_by = p_actor
   WHERE inquiry_id = p_inquiry_id AND ended_at IS NULL RETURNING id INTO v_publication;
  UPDATE public.offer_requests SET state = 'asked', ready_at = NULL, ready_by = NULL
   WHERE inquiry_id = p_inquiry_id AND state = 'ready' RETURNING id INTO v_request;
  PERFORM public.care_event(p_inquiry_id, 'offer.file_removed', p_actor,
    jsonb_strip_nulls(jsonb_build_object('file_id', p_file_id, 'publication_id', v_publication, 'request_id', v_request)));
END $$;

-- EXECUTE for the service role only (default privileges grant it to everyone).
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('lock_offer_request', 'check_offer_deadline', 'offer_request_add', 'offer_request_deadline', 'offer_request_withdraw',
        'offer_request_ready', 'offer_request_mark_sent', 'offer_request_sent_with', 'offer_request_email_again', 'offer_request_email_done',
        'client_offer_mark', 'client_offer_file_withdraw')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
