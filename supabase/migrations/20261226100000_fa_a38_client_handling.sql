-- FA-A.38 — client handling on the card: mails written from the mailbox, changing confirmed dates, trip
-- problems, the message after the trip, deleting an inquiry.
--
-- 1. record_email(), guide_mail_candidates(): a copy of a mail sent from the mailbox joins the right
--    conversation, as a message and its event in one transaction, once.
-- 2. care_change_dates(): confirmed dates can be changed, only through this function; the old ones stay in
--    the event. A Completed trip whose new end is today or later goes back to Paid (tj, 2026-12-25). This
--    loosens one rule of FA-A.29 ("confirmed dates cannot be changed"); ticks still cannot be undone.
-- 3. trip_incidents with incident_open() / incident_resolve(): what went wrong on a trip.
-- 4. after_trip_message_sent(): the message after the trip went out — the contact is ticked, and the event
--    review.link_sent is written when it carried the link. One new row in email_templates: its text.
-- 5. inquiry_delete(): one inquiry and everything of it, for good. Owner only, never with a deposit.
--    The events go with the inquiry, so the trace is one audit_log row without any data of the client.
--
-- Additive, except that the trigger function inquiry_care_set_once() is replaced. Nothing deployed calls the
-- new functions before the code of FA-A.38 ships.
--
-- Undo, before the code ships: put back inquiry_care_set_once() from 20261221120000, drop the functions and
-- the table created here, delete the row 'after_trip_message' of email_templates. What inquiry_delete()
-- removed cannot be brought back.

-- ────────────────────────────────────────────────────────
-- 1. Mails
-- ────────────────────────────────────────────────────────

-- A mail that arrived, or a copy of one sent from the mailbox, stored with its event. NULL: the same mail is
-- already there (the provider's id, or the Message-ID in this conversation), and nothing is written.
CREATE FUNCTION public.record_email(
  p_inquiry_id     UUID,
  p_direction      TEXT,
  p_counterpart    TEXT,
  p_body           TEXT,
  p_external_id    TEXT,
  p_counterpart_id UUID        DEFAULT NULL,
  p_subject        TEXT        DEFAULT NULL,
  p_sent_at        TIMESTAMPTZ DEFAULT NULL,
  p_message_id     TEXT        DEFAULT NULL,
  p_in_reply_to    TEXT        DEFAULT NULL,
  p_references     TEXT[]      DEFAULT '{}'
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_id    UUID;
  -- A mail cannot come from the future, whatever its header says.
  v_at    TIMESTAMPTZ := least(coalesce(p_sent_at, now()), now());
  v_first BOOLEAN;
BEGIN
  IF p_external_id IS NULL OR btrim(p_external_id) = '' THEN
    RAISE EXCEPTION 'a mail needs the id of its provider' USING ERRCODE = '22023';
  END IF;
  -- Two copies of one mail wait for each other here.
  PERFORM 1 FROM public.inquiries WHERE id = p_inquiry_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_message_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.messages WHERE inquiry_id = p_inquiry_id AND email_message_id = p_message_id
  ) THEN
    RETURN NULL;
  END IF;

  v_first := p_direction = 'outbound' AND p_counterpart = 'guide' AND NOT EXISTS (
    SELECT 1 FROM public.messages
     WHERE inquiry_id = p_inquiry_id AND counterpart = 'guide' AND direction = 'outbound' AND status <> 'draft');

  INSERT INTO public.messages (inquiry_id, direction, channel, counterpart, counterpart_id, body, subject, external_id,
                               status, drafted_by, occurred_at, email_message_id, email_in_reply_to, email_references)
  VALUES (p_inquiry_id, p_direction, 'email', p_counterpart, p_counterpart_id, p_body, nullif(p_subject, ''), p_external_id,
          CASE p_direction WHEN 'outbound' THEN 'sent' ELSE 'received' END,
          CASE p_direction WHEN 'outbound' THEN 'admin' END,
          v_at, p_message_id, p_in_reply_to, coalesce(p_references, '{}'))
  ON CONFLICT (external_id) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_direction = 'inbound' AND p_counterpart = 'angler' THEN
    UPDATE public.inquiries SET last_contact_at = v_at WHERE id = p_inquiry_id;
  END IF;

  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, message_id, payload, occurred_at)
  VALUES (p_inquiry_id,
          CASE p_direction WHEN 'outbound' THEN 'message.sent' ELSE 'message.received' END,
          CASE WHEN p_direction = 'outbound' THEN 'admin' WHEN p_counterpart = 'guide' THEN 'guide' ELSE 'angler' END,
          CASE WHEN p_direction = 'inbound' AND p_counterpart = 'guide' THEN p_counterpart_id::text END,
          'webhook', 'email', v_id,
          CASE p_direction WHEN 'outbound' THEN jsonb_build_object('drafted_by', 'admin') ELSE '{}'::jsonb END
            || CASE WHEN p_direction = 'outbound' AND p_counterpart = 'guide'
                 THEN jsonb_build_object('to', 'guide', 'guide_id', p_counterpart_id) ELSE '{}'::jsonb END,
          v_at);
  IF v_first THEN
    INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, message_id, payload, occurred_at)
    VALUES (p_inquiry_id, 'guide.contacted', 'admin', 'webhook', 'email', v_id, jsonb_build_object('guide_id', p_counterpart_id), v_at);
  END IF;
  RETURN v_id;
END $$;

-- Whose guide's address is among these, and which open clients that guide has: the assigned ones and those
-- the guide was asked about or wrote about. A guide without an open client comes with a NULL inquiry.
-- SECURITY DEFINER: the address of an account is in auth.users, which the service role cannot read. The
-- caller learns ids only, never an address.
CREATE FUNCTION public.guide_mail_candidates(p_emails TEXT[])
RETURNS TABLE (guide_id UUID, inquiry_id UUID)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH wanted AS (
    SELECT DISTINCT lower(btrim(e)) AS email FROM unnest(p_emails) e WHERE btrim(coalesce(e, '')) <> ''
  ), known AS (
    SELECT g.id, g.invite_email AS email FROM public.guides g
    UNION ALL SELECT g.id, u.email FROM public.guides g JOIN auth.users u ON u.id = g.user_id
    UNION ALL SELECT p.guide_id, p.email FROM public.guide_private p
    UNION ALL SELECT p.guide_id, p.invite_email FROM public.guide_private p
    UNION ALL SELECT i.guide_id, i.email FROM public.guide_invites i WHERE i.revoked_at IS NULL
  ), found AS (
    SELECT DISTINCT k.id FROM known k JOIN wanted w ON w.email = lower(btrim(k.email))
  )
  SELECT f.id, i.id
    FROM found f
    LEFT JOIN public.inquiries i
      ON i.status NOT IN ('completed', 'lost', 'cancelled')
     AND (i.assigned_guide_id = f.id
          OR EXISTS (SELECT 1 FROM public.guide_requests r WHERE r.inquiry_id = i.id AND r.guide_id = f.id)
          OR EXISTS (SELECT 1 FROM public.messages m
                      WHERE m.inquiry_id = i.id AND m.counterpart = 'guide' AND m.counterpart_id = f.id AND m.status <> 'draft'))
$$;

-- ────────────────────────────────────────────────────────
-- 2. Changing confirmed dates
-- ────────────────────────────────────────────────────────

-- As in FA-A.29, except that confirmed dates may change to other whole dates while care_change_dates() runs
-- on this very trip: it says so for its transaction, and takes it back.
CREATE OR REPLACE FUNCTION public.inquiry_care_set_once() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (OLD.dates_confirmed_at IS NOT NULL AND (NEW.trip_start, NEW.trip_end, NEW.dates_confirmed_at, NEW.dates_confirmed_by)
        IS DISTINCT FROM (OLD.trip_start, OLD.trip_end, OLD.dates_confirmed_at, OLD.dates_confirmed_by)
      AND (NEW.dates_confirmed_at IS NULL
           OR current_setting('fa.changing_trip_dates', true) IS DISTINCT FROM OLD.inquiry_id::text))
  OR (OLD.cared_at      IS NOT NULL AND (NEW.cared_at, NEW.cared_by)           IS DISTINCT FROM (OLD.cared_at, OLD.cared_by))
  OR (OLD.before_30_at  IS NOT NULL AND (NEW.before_30_at, NEW.before_30_by)   IS DISTINCT FROM (OLD.before_30_at, OLD.before_30_by))
  OR (OLD.before_7_at   IS NOT NULL AND (NEW.before_7_at, NEW.before_7_by)     IS DISTINCT FROM (OLD.before_7_at, OLD.before_7_by))
  OR (OLD.after_trip_at IS NOT NULL AND (NEW.after_trip_at, NEW.after_trip_by) IS DISTINCT FROM (OLD.after_trip_at, OLD.after_trip_by))
  OR NEW.predates_care IS DISTINCT FROM OLD.predates_care
  OR NEW.inquiry_id    IS DISTINCT FROM OLD.inquiry_id
  THEN
    RAISE EXCEPTION 'confirmed dates and care ticks cannot be changed or undone' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;

COMMENT ON TABLE public.inquiry_care IS
  'Care after the deposit (FA-A.29): trip dates confirmed by a person and the four care contacts, each with who and when. A tick once set never changes; confirmed dates change only through care_change_dates() (FA-A.38), which keeps the old ones in its event. Service role only.';
COMMENT ON COLUMN public.inquiry_care.dates_confirmed_at IS
  'When the dates that stand here were confirmed; after a change, when they were changed (dates_confirmed_by: by whom).';

-- Other dates for a trip whose dates are confirmed. p_from_*: the dates the person saw; when they are no
-- longer the ones that stand, FA409 and nothing changes. True: the trip was Completed and is Paid again,
-- because its new end is today (Europe/Warsaw) or later — the only way from Completed to Paid.
CREATE FUNCTION public.care_change_dates(
  p_inquiry_id UUID, p_actor UUID, p_from_start DATE, p_from_end DATE, p_start DATE, p_end DATE
) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_status TEXT;
  v_care   public.inquiry_care;
  v_back   BOOLEAN;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_start > p_end THEN
    RAISE EXCEPTION 'the trip needs a start and an end, the end not before the start' USING ERRCODE = '22023';
  END IF;
  SELECT status INTO v_status FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_care FROM public.inquiry_care WHERE inquiry_id = p_inquiry_id FOR UPDATE;
  IF v_status NOT IN ('paid', 'handed_over', 'completed') OR coalesce(v_care.predates_care, false) THEN
    RAISE EXCEPTION 'trip dates are changed on a paid trip — this one is %', v_status USING ERRCODE = '55000';
  END IF;
  IF v_care.dates_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'the trip dates are not confirmed yet' USING ERRCODE = '55000';
  END IF;
  IF (v_care.trip_start, v_care.trip_end) IS DISTINCT FROM (p_from_start, p_from_end) THEN
    RAISE EXCEPTION 'the trip dates were changed by someone else' USING ERRCODE = 'FA409';
  END IF;
  IF (v_care.trip_start, v_care.trip_end) = (p_start, p_end) THEN
    RAISE EXCEPTION 'these are the dates of the trip already' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('fa.changing_trip_dates', p_inquiry_id::text, true);
  UPDATE public.inquiry_care
     SET trip_start = p_start, trip_end = p_end, dates_confirmed_at = now(), dates_confirmed_by = p_actor
   WHERE inquiry_id = p_inquiry_id;
  PERFORM set_config('fa.changing_trip_dates', '', true);

  PERFORM public.care_event(p_inquiry_id, 'trip.dates_changed', p_actor, jsonb_build_object(
    'from_start', v_care.trip_start, 'from_end', v_care.trip_end, 'trip_start', p_start, 'trip_end', p_end));

  v_back := v_status = 'completed' AND p_end >= (now() AT TIME ZONE 'Europe/Warsaw')::date;
  IF v_back THEN
    UPDATE public.inquiries SET status = 'paid' WHERE id = p_inquiry_id;
    -- A moment later than the change that caused it, so the history shows the two in order.
    INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, from_status, to_status, payload, occurred_at)
    VALUES (p_inquiry_id, 'status.changed', 'admin', p_actor::text, 'app', 'app', 'completed', 'paid',
            jsonb_build_object('reason', 'trip dates changed'), clock_timestamp());
  END IF;
  RETURN v_back;
END $$;

-- ────────────────────────────────────────────────────────
-- 3. Problems on trips
-- ────────────────────────────────────────────────────────
CREATE TABLE public.trip_incidents (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id  UUID        NOT NULL REFERENCES public.inquiries(id) ON DELETE CASCADE,
  -- The guide of the trip when the problem was written down; NULL: none was assigned.
  guide_id    UUID        REFERENCES public.guides(id) ON DELETE SET NULL,
  what        TEXT        NOT NULL,
  opened_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  opened_by   UUID        NOT NULL,
  -- How it ended; NULL while it is open.
  outcome     TEXT,
  resolved_at TIMESTAMPTZ,
  resolved_by UUID,

  CONSTRAINT trip_incidents_what    CHECK (btrim(what) <> '' AND char_length(what) <= 4000),
  CONSTRAINT trip_incidents_outcome CHECK (btrim(outcome) <> '' AND char_length(outcome) <= 4000),
  CONSTRAINT trip_incidents_resolved_whole CHECK (
    (outcome IS NULL) = (resolved_at IS NULL) AND (outcome IS NULL) = (resolved_by IS NULL))
);
CREATE INDEX trip_incidents_inquiry_idx ON public.trip_incidents (inquiry_id, opened_at);
CREATE INDEX trip_incidents_guide_idx ON public.trip_incidents (guide_id, opened_at);

COMMENT ON TABLE public.trip_incidents IS
  'Problems on trips (FA-A.38): what happened, how it ended, who and when. For the team only: the guide never sees them. Written by incident_open and incident_resolve only. Service role only.';

ALTER TABLE public.trip_incidents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trip_incidents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trip_incidents TO service_role;
CREATE POLICY "service_role full access on trip_incidents"
  ON public.trip_incidents FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE FUNCTION public.incident_open(p_inquiry_id UUID, p_actor UUID, p_what TEXT)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_status TEXT;
  v_guide  UUID;
  v_id     UUID;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT status, assigned_guide_id INTO v_status, v_guide FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_status NOT IN ('paid', 'handed_over', 'completed') THEN
    RAISE EXCEPTION 'problems are kept for trips — this one is %', v_status USING ERRCODE = '55000';
  END IF;
  INSERT INTO public.trip_incidents (inquiry_id, guide_id, what, opened_by)
  VALUES (p_inquiry_id, v_guide, btrim(p_what), p_actor) RETURNING id INTO v_id;
  PERFORM public.care_event(p_inquiry_id, 'incident.opened', p_actor, jsonb_build_object('incident_id', v_id, 'guide_id', v_guide));
  RETURN v_id;
END $$;

-- Once: a resolved problem stays as it is (FA409).
CREATE FUNCTION public.incident_resolve(p_inquiry_id UUID, p_actor UUID, p_incident_id UUID, p_outcome TEXT)
RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.trip_incidents;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  IF btrim(coalesce(p_outcome, '')) = '' THEN
    RAISE EXCEPTION 'write how it ended' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_row FROM public.trip_incidents WHERE id = p_incident_id AND inquiry_id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'problem not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.resolved_at IS NOT NULL THEN
    RAISE EXCEPTION 'this problem is already resolved' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.trip_incidents SET outcome = btrim(p_outcome), resolved_at = now(), resolved_by = p_actor WHERE id = p_incident_id;
  PERFORM public.care_event(p_inquiry_id, 'incident.resolved', p_actor, jsonb_build_object('incident_id', p_incident_id, 'guide_id', v_row.guide_id));
END $$;

-- ────────────────────────────────────────────────────────
-- 4. The message after the trip
-- ────────────────────────────────────────────────────────

-- The ready message after the trip went out as p_message_id: its link is recorded, when it carried one, and
-- the contact after the trip is ticked, unless it is ticked already or the dates have moved on. Calling it
-- again for the same message changes nothing. True: the contact was ticked now.
CREATE FUNCTION public.after_trip_message_sent(p_inquiry_id UUID, p_actor UUID, p_message_id UUID, p_with_link BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_care public.inquiry_care;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.messages WHERE id = p_message_id AND inquiry_id = p_inquiry_id
    AND direction = 'outbound' AND counterpart = 'angler' AND status IN ('sent', 'delivered', 'read');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this message did not go out to the client' USING ERRCODE = '55000';
  END IF;

  IF p_with_link AND NOT EXISTS (
    SELECT 1 FROM public.inquiry_events WHERE inquiry_id = p_inquiry_id AND type = 'review.link_sent' AND message_id = p_message_id
  ) THEN
    INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, message_id, payload)
    SELECT p_inquiry_id, 'review.link_sent', 'admin', p_actor::text, 'app', m.channel, m.id, '{}'::jsonb
      FROM public.messages m WHERE m.id = p_message_id;
  END IF;

  SELECT * INTO v_care FROM public.inquiry_care WHERE inquiry_id = p_inquiry_id;
  IF v_care.after_trip_at IS NOT NULL OR v_care.trip_end IS NULL
     OR (now() AT TIME ZONE 'Europe/Warsaw')::date <= v_care.trip_end THEN
    RETURN false;
  END IF;
  PERFORM public.care_mark_done(p_inquiry_id, p_actor, 'after_trip');
  RETURN true;
END $$;

-- Its text, edited in "Emails". It is a plain reply, so only the body is ever sent: the subject is that of
-- the conversation. {reviewLink} is our Trustpilot profile, whose address is in code.
INSERT INTO public.email_templates (key, subject, heading, body, signature)
VALUES (
  'after_trip_message',
  'After the trip',
  'After the trip',
  $t$Hi {firstName},

Thank you for fishing with us. I hope the days on the water with {guideName} were what you came for.

If you have two minutes, would you tell other anglers how it went? It helps them more than anything we could write ourselves:
{reviewLink}

And if something wasn't right, just reply to this message. I'd like to know.$t$,
  E'Tymon\nFjordAnglers'
);
COMMENT ON COLUMN public.email_templates.key IS
  'Which mail, as the code names it: inquiry_received_angler, deposit_link_angler, deposit_confirmed_angler; after_trip_message is the ready reply after a trip (FA-A.38), of which only body and signature are used.';

-- ────────────────────────────────────────────────────────
-- 5. Deleting an inquiry
-- ────────────────────────────────────────────────────────

-- One name, however it was typed.
CREATE FUNCTION public.same_person_name(p_a TEXT, p_b TEXT) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(btrim(p_a), '') <> ''
     AND lower(btrim(regexp_replace(p_a, '\s+', ' ', 'g'))) = lower(btrim(regexp_replace(p_b, '\s+', ' ', 'g')))
$$;

-- What a deletion would meet:
--   has_deposit   — a deposit was ever recorded, or the phase is Paid or Completed: it cannot be deleted;
--   other_inquiry — the client's oldest other inquiry (the same e-mail), which keeps the imported conversation;
--   groups        — imported group conversations attached to the client, and how many messages in each are
--                   signed with the client's name: [{"title", "messages"}].
CREATE FUNCTION public.inquiry_delete_check(p_inquiry_id UUID)
RETURNS TABLE (has_deposit BOOLEAN, other_inquiry UUID, groups JSONB)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT i.deposit_paid_at IS NOT NULL
           OR i.status IN ('paid', 'handed_over', 'completed')
           OR EXISTS (SELECT 1 FROM public.deposit_refunds r WHERE r.inquiry_id = i.id)
           OR EXISTS (SELECT 1 FROM public.stripe_fees f WHERE f.inquiry_id = i.id)
           OR EXISTS (SELECT 1 FROM public.inquiry_events e WHERE e.inquiry_id = i.id AND e.type = 'payment.received'),
         (SELECT o.id FROM public.inquiries o
           WHERE o.id <> i.id AND btrim(coalesce(i.angler_email, '')) <> '' AND lower(btrim(o.angler_email)) = lower(btrim(i.angler_email))
           ORDER BY o.created_at, o.id LIMIT 1),
         coalesce((SELECT jsonb_agg(jsonb_build_object('title', c.title, 'messages',
                     (SELECT count(*) FROM public.archive_messages m
                       WHERE m.conversation_id = c.id AND public.same_person_name(m.author, i.angler_name))) ORDER BY c.title, c.id)
                    FROM public.archive_conversations c WHERE c.inquiry_id = i.id AND c.is_group), '[]'::jsonb)
    FROM public.inquiries i WHERE i.id = p_inquiry_id
$$;

-- The inquiry and everything of it, for good. p_actor must be an owner (profiles.role = 'admin'); p_name is
-- the client's name as typed. p_link_off: the deposit link that was just switched off in Stripe — when the
-- inquiry holds another one, or one that nobody switched off, nothing is deleted.
-- The imported conversations of the client (tj, 2026-12-25): they move to the client's other inquiry when
-- there is one; otherwise they go, with their search entries. From a group only the messages signed with the
-- client's name go, and the search entries that hold them; the rest stays, attached to nobody.
-- Returns what is left for the caller: the ids of the reviews, whose files are kept under them, and whether
-- a group has to be indexed again.
CREATE FUNCTION public.inquiry_delete(p_inquiry_id UUID, p_actor UUID, p_name TEXT, p_link_off TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row       public.inquiries;
  v_check     RECORD;
  v_reviews   UUID[];
  v_messages  INTEGER;
  v_whole     UUID[] := '{}';
  v_imports   UUID[];
  v_group     UUID;
  v_ids       UUID[];
  v_reindex   BOOLEAN := false;
  v_result    JSONB;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor AND role = 'admin') THEN
    RAISE EXCEPTION 'only the owner deletes an inquiry' USING ERRCODE = '42501';
  END IF;
  -- A payment that lands now waits here, or has already landed and is seen below.
  SELECT * INTO v_row FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_check FROM public.inquiry_delete_check(p_inquiry_id);
  IF v_check.has_deposit THEN
    RAISE EXCEPTION 'a deposit was recorded, so this inquiry stays' USING ERRCODE = '55000';
  END IF;
  IF NOT public.same_person_name(p_name, v_row.angler_name) THEN
    RAISE EXCEPTION 'the name does not match' USING ERRCODE = '22023';
  END IF;
  IF v_row.deposit_payment_link_id IS NOT NULL AND v_row.deposit_payment_link_id IS DISTINCT FROM p_link_off THEN
    RAISE EXCEPTION 'the deposit link is still active' USING ERRCODE = 'FA409';
  END IF;

  SELECT coalesce(array_agg(id), '{}') INTO v_reviews FROM public.reviews WHERE inquiry_id = p_inquiry_id;
  SELECT count(*) INTO v_messages FROM public.messages WHERE inquiry_id = p_inquiry_id;

  IF v_check.other_inquiry IS NOT NULL THEN
    UPDATE public.archive_conversations SET inquiry_id = v_check.other_inquiry WHERE inquiry_id = p_inquiry_id;
  ELSE
    FOR v_group IN SELECT id FROM public.archive_conversations WHERE inquiry_id = p_inquiry_id AND is_group ORDER BY id FOR UPDATE LOOP
      SELECT coalesce(array_agg(id), '{}') INTO v_ids FROM public.archive_messages
       WHERE conversation_id = v_group AND public.same_person_name(author, v_row.angler_name);
      IF cardinality(v_ids) > 0 THEN
        -- An entry covers several messages in a row: those that hold one of these go, and are made again.
        DELETE FROM public.archive_chunks WHERE conversation_id = v_group AND message_ids && v_ids;
        DELETE FROM public.archive_index_state WHERE conversation_id = v_group;
        DELETE FROM public.archive_messages WHERE id = ANY (v_ids);
        v_reindex := true;
      END IF;
      UPDATE public.archive_conversations c
         SET inquiry_id = NULL, matched_by = NULL, assigned_by = NULL, assigned_at = NULL,
             participants = ARRAY(SELECT p FROM unnest(c.participants) p WHERE NOT public.same_person_name(p, v_row.angler_name)),
             message_count = s.n, first_at = s.first_at, last_at = s.last_at
        FROM (SELECT count(*)::integer AS n, min(occurred_at) AS first_at, max(occurred_at) AS last_at
                FROM public.archive_messages WHERE conversation_id = v_group) s
       WHERE c.id = v_group;
      -- Only the client wrote in it: nothing of anyone else is left to keep.
      DELETE FROM public.archive_conversations WHERE id = v_group AND message_count = 0;
    END LOOP;

    SELECT coalesce(array_agg(id), '{}') INTO v_whole FROM public.archive_conversations WHERE inquiry_id = p_inquiry_id;
    SELECT coalesce(array_agg(DISTINCT import_id), '{}') INTO v_imports
      FROM public.archive_import_conversations WHERE conversation_id = ANY (v_whole);
    -- A failed part of a file is listed by its title, which for a conversation is the person's name.
    UPDATE public.archive_imports i
       SET failures = ARRAY(SELECT f FROM unnest(i.failures) f WHERE NOT public.same_person_name(f, v_row.angler_name))
     WHERE i.id = ANY (v_imports);
    -- Messages, documents, search entries and the links to the files go with the conversation.
    DELETE FROM public.archive_conversations WHERE id = ANY (v_whole);
    -- A file that held only this client carries the name in its own name. One with other people stays.
    DELETE FROM public.archive_imports i
     WHERE i.id = ANY (v_imports) AND NOT EXISTS (SELECT 1 FROM public.archive_import_conversations l WHERE l.import_id = i.id);
  END IF;

  -- Two tables that hold the client without a foreign key that would clear them.
  DELETE FROM public.unmatched_messages WHERE matched_inquiry_id = p_inquiry_id;
  DELETE FROM public.requests WHERE legacy_inquiry_id = p_inquiry_id;
  DELETE FROM public.inquiries WHERE id = p_inquiry_id;

  v_result := jsonb_build_object('reviews', to_jsonb(v_reviews), 'reindex', v_reindex);
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('inquiries', 'DELETE', p_inquiry_id,
          v_result || jsonb_build_object('messages', v_messages, 'imported_conversations', cardinality(v_whole),
            'imported_kept_for', v_check.other_inquiry), p_actor);
  RETURN v_result;
END $$;

-- ────────────────────────────────────────────────────────
-- 6. EXECUTE for the service role only (default privileges grant it to everyone)
-- ────────────────────────────────────────────────────────
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('record_email', 'guide_mail_candidates', 'inquiry_care_set_once', 'care_change_dates', 'incident_open',
                        'incident_resolve', 'after_trip_message_sent', 'same_person_name', 'inquiry_delete_check', 'inquiry_delete')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
