-- FA-A.37 — conversations from screenshots, and inquiries from people without an e-mail.
--
-- Production before this migration (supabase-prod, read-only, 2026-12-25):
--   inquiries.angler_email        text NOT NULL; 221 rows, none blank, so every row has a contact
--   inquiry_events_source_check   CHECK (source = ANY (ARRAY['app','webhook','cron','backfill']))
--
-- 1. inquiries.angler_email may be empty; inquiries.angler_instagram is new; every inquiry keeps at least
--    one contact (e-mail, phone or Instagram), where blank text is not a contact.
--    inquiries.party_size may be empty: a conversation often does not say how many people, and "1" would
--    be a guess shown as a fact. The default stays, so the public form writes what it always did.
-- 2. Event source 'import': a real message with its real time, copied from a screenshot by a person.
--    Not 'app' (the app did not send or receive it), not 'backfill' (nothing is guessed).
-- 3. find_client_inquiries(): whose conversation it may be. Read only; the answer is a proposal.
-- 4. The writes, each with its events in ONE transaction (CLAUDE.md rule 5):
--      add_conversation_messages()      messages on an existing inquiry
--      create_inquiry_from_panel()      a new inquiry, with its messages when it comes from screenshots
--      set_inquiry_email()              an e-mail for an inquiry that has none
--    No image, no file name and no message text ever goes into an event.
--    SECURITY INVOKER, search_path '', EXECUTE for the service role only.
--
-- Additive only: every row and every write that passed before still passes. Undo, while no inquiry
-- without an e-mail exists: drop the functions, the two constraints and the column, put back
-- NOT NULL and the old source list (only while no event has the source 'import').

-- ────────────────────────────────────────────────────────
-- 1. Contacts
-- ────────────────────────────────────────────────────────
ALTER TABLE public.inquiries ALTER COLUMN angler_email DROP NOT NULL;
ALTER TABLE public.inquiries ALTER COLUMN party_size DROP NOT NULL;
ALTER TABLE public.inquiries ADD COLUMN angler_instagram TEXT;
COMMENT ON COLUMN public.inquiries.angler_instagram IS
  'The client''s Instagram name, lower case, without @ (FA-A.37). Shown to the team only, never to a guide.';
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_angler_instagram_format
  CHECK (angler_instagram IS NULL OR angler_instagram ~ '^[a-z0-9._]{1,30}$');
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_one_contact CHECK (
  COALESCE(angler_email, '') ~ '[^[:space:]]'
  OR COALESCE(angler_phone, '') ~ '[^[:space:]]'
  OR angler_instagram IS NOT NULL
);
CREATE INDEX inquiries_angler_instagram_idx ON public.inquiries (angler_instagram) WHERE angler_instagram IS NOT NULL;

-- ────────────────────────────────────────────────────────
-- 2. Event source 'import'
-- ────────────────────────────────────────────────────────
ALTER TABLE public.inquiry_events DROP CONSTRAINT inquiry_events_source_check;
ALTER TABLE public.inquiry_events ADD CONSTRAINT inquiry_events_source_check
  CHECK (source = ANY (ARRAY['app', 'webhook', 'cron', 'backfill', 'import']));

-- ────────────────────────────────────────────────────────
-- 3. Whose conversation is it
-- ────────────────────────────────────────────────────────

-- Digits that identify a number however it was typed: "+44 (0)20 …", "0044 20 …" and "020 …" end the same.
CREATE FUNCTION public.phone_digits(p_phone TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT regexp_replace(regexp_replace(replace(COALESCE(p_phone, ''), '(0)', ''), '[^0-9]', '', 'g'), '^0+', '')
$$;

-- One line, lower case: how two copies of a text are compared.
CREATE FUNCTION public.conversation_text(p_text TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT btrim(regexp_replace(lower(COALESCE(p_text, '')), '[[:space:]]+', ' ', 'g'))
$$;

CREATE FUNCTION public.name_words(p_name TEXT) RETURNS TEXT[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT array_remove(regexp_split_to_array(lower(COALESCE(p_name, '')), '[[:space:][:punct:]]+'), '')
$$;

-- Inquiries of every phase that share a contact, a name or a client's text with what was read. Nothing
-- here is a pattern: values are compared whole, so % and _ mean themselves.
--   name_match    'full': two or more words in common and one name inside the other; 'part': one word
--   shared_texts  how many of p_texts (15 characters or more) stand in the conversation or in the form
CREATE FUNCTION public.find_client_inquiries(
  p_phones     TEXT[] DEFAULT '{}',
  p_emails     TEXT[] DEFAULT '{}',
  p_instagrams TEXT[] DEFAULT '{}',
  p_names      TEXT[] DEFAULT '{}',
  p_texts      TEXT[] DEFAULT '{}'
) RETURNS TABLE (
  inquiry_id UUID, by_phone BOOLEAN, by_email BOOLEAN, by_instagram BOOLEAN, other_instagram BOOLEAN,
  name_match TEXT, shared_texts INTEGER
)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH facts AS (
    SELECT i.id, i.created_at, i.angler_instagram,
      EXISTS (
        SELECT 1 FROM unnest(p_phones) AS w(phone)
         CROSS JOIN LATERAL (SELECT public.phone_digits(w.phone) AS a, public.phone_digits(i.angler_phone) AS b) d
         WHERE length(d.a) >= 7 AND length(d.b) >= 7
           AND (d.a = d.b OR (least(length(d.a), length(d.b)) >= 8
                              AND right(d.a, least(length(d.a), length(d.b))) = right(d.b, least(length(d.a), length(d.b)))))
      ) AS by_phone,
      EXISTS (
        SELECT 1 FROM unnest(p_emails) AS w(email)
         WHERE btrim(w.email) <> '' AND lower(btrim(w.email)) = lower(btrim(i.angler_email))
      ) AS by_email,
      COALESCE(i.angler_instagram = ANY (p_instagrams), false) AS by_instagram,
      (SELECT CASE WHEN bool_or(least(cardinality(d.a), cardinality(d.b)) >= 2) THEN 'full' ELSE 'part' END
         FROM unnest(p_names) AS w(name)
         CROSS JOIN LATERAL (SELECT public.name_words(w.name) AS a, public.name_words(i.angler_name) AS b) d
        WHERE cardinality(d.a) > 0 AND cardinality(d.b) > 0 AND (d.a <@ d.b OR d.b <@ d.a)
       HAVING count(*) > 0) AS name_match,
      (SELECT count(*)::integer
         FROM (SELECT DISTINCT public.conversation_text(t.text) AS text FROM unnest(p_texts) AS t(text)) w
        WHERE length(w.text) >= 15
          AND (strpos(public.conversation_text(i.message), w.text) > 0
               OR EXISTS (SELECT 1 FROM public.messages m
                           WHERE m.inquiry_id = i.id AND m.counterpart = 'angler' AND m.direction = 'inbound'
                             AND strpos(public.conversation_text(m.body), w.text) > 0))) AS shared_texts
      FROM public.inquiries i
  )
  SELECT f.id, f.by_phone, f.by_email, f.by_instagram,
         cardinality(p_instagrams) > 0 AND f.angler_instagram IS NOT NULL AND NOT f.by_instagram,
         f.name_match, f.shared_texts
    FROM facts f
   WHERE f.by_phone OR f.by_email OR f.by_instagram OR f.name_match IS NOT NULL OR f.shared_texts > 0
   ORDER BY (f.by_phone OR f.by_email OR f.by_instagram) DESC, f.shared_texts DESC,
            (f.name_match = 'full') DESC NULLS LAST, f.created_at DESC, f.id
   LIMIT 50
$$;

-- ────────────────────────────────────────────────────────
-- 4. The writes
-- ────────────────────────────────────────────────────────

-- The messages of one conversation with their events. Called only by the two functions below, which hold
-- the lock on the inquiry. p_messages: [{"from": "client" | "us", "at": <time>, "text": <text>}].
CREATE FUNCTION public.write_conversation_messages(
  p_inquiry_id UUID, p_actor UUID, p_channel TEXT, p_messages JSONB, p_at TIMESTAMPTZ
) RETURNS INTEGER
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_message JSONB;
  v_client  BOOLEAN;
  v_sent    TIMESTAMPTZ;
  v_id      UUID;
  v_added   INTEGER := 0;
  v_latest  TIMESTAMPTZ;
BEGIN
  IF p_channel IS NULL OR p_channel NOT IN ('whatsapp', 'instagram', 'sms') THEN
    RAISE EXCEPTION 'a conversation is from WhatsApp, Instagram or SMS' USING ERRCODE = '22023';
  END IF;
  IF p_messages IS NULL OR jsonb_typeof(p_messages) <> 'array' OR jsonb_array_length(p_messages) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'expected 1 to 500 messages' USING ERRCODE = '22023';
  END IF;

  FOR v_message IN SELECT value FROM jsonb_array_elements(p_messages) LOOP
    IF COALESCE(v_message ->> 'from', '') NOT IN ('client', 'us') OR COALESCE(v_message ->> 'text', '') !~ '[^[:space:]]'
       OR (v_message ->> 'at') IS NULL THEN
      RAISE EXCEPTION 'a message needs its author, time and text' USING ERRCODE = '22023';
    END IF;
    v_client := v_message ->> 'from' = 'client';
    v_sent   := (v_message ->> 'at')::timestamptz;
    IF v_sent > p_at + interval '5 minutes' THEN
      RAISE EXCEPTION 'a message cannot be from the future' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.messages (inquiry_id, channel, direction, counterpart, body, status, drafted_by, occurred_at, created_at)
    VALUES (p_inquiry_id, p_channel, CASE WHEN v_client THEN 'inbound' ELSE 'outbound' END, 'angler', v_message ->> 'text',
            CASE WHEN v_client THEN 'received' ELSE 'sent' END, CASE WHEN v_client THEN NULL ELSE 'admin' END, v_sent, p_at)
    RETURNING id INTO v_id;

    -- Who of the team wrote it is not on the screenshot: no actor_id. Who added it is in the payload.
    INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, message_id, payload, occurred_at)
    VALUES (p_inquiry_id, CASE WHEN v_client THEN 'message.received' ELSE 'message.sent' END,
            CASE WHEN v_client THEN 'angler' ELSE 'admin' END, 'import', p_channel, v_id,
            jsonb_build_object('added_by', p_actor), v_sent);

    v_added  := v_added + 1;
    v_latest := greatest(v_latest, v_sent);
  END LOOP;

  UPDATE public.inquiries SET last_contact_at = greatest(last_contact_at, v_latest) WHERE id = p_inquiry_id;
  PERFORM public.care_event(p_inquiry_id, 'conversation.added', p_actor, jsonb_build_object('channel', p_channel, 'messages', v_added));
  RETURN v_added;
END $$;

-- Everything on the inquiry up to p_at counts as read by this person.
CREATE FUNCTION public.mark_inquiry_seen(p_inquiry_id UUID, p_user UUID, p_at TIMESTAMPTZ) RETURNS VOID
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.inquiry_read_marks AS r (inquiry_id, user_id, seen_through) VALUES (p_inquiry_id, p_user, p_at)
  ON CONFLICT (inquiry_id, user_id) DO UPDATE SET seen_through = greatest(r.seen_through, excluded.seen_through)
$$;

-- Adds messages to an existing inquiry. p_known: ids of the messages with the client the caller compared
-- the screenshots with; when another one is there by now, FA409 and nothing is written, so the caller
-- compares again and the same message never gets in twice. The person who added them gets no unread dot,
-- unless something else on the card already waits for them. The phase is not touched here.
CREATE FUNCTION public.add_conversation_messages(
  p_inquiry_id UUID, p_actor UUID, p_channel TEXT, p_messages JSONB, p_known UUID[]
) RETURNS INTEGER
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_created TIMESTAMPTZ;
  v_now     TIMESTAMPTZ;
  v_news    TIMESTAMPTZ;
  v_read    TIMESTAMPTZ;
  v_added   INTEGER;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT created_at INTO v_created FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  -- After the lock: two people adding at once get two different moments.
  v_now := clock_timestamp();
  IF EXISTS (SELECT 1 FROM public.messages m
              WHERE m.inquiry_id = p_inquiry_id AND m.counterpart = 'angler' AND m.status <> 'draft'
                AND m.id <> ALL (COALESCE(p_known, '{}'))) THEN
    RAISE EXCEPTION 'the conversation changed in the meantime' USING ERRCODE = 'FA409';
  END IF;

  -- As the unread dot is computed in packages/core/src/inquiries/list.ts.
  SELECT greatest(v_created,
           (SELECT max(e.created_at) FROM public.inquiry_events e WHERE e.inquiry_id = p_inquiry_id AND e.type = 'inquiry.created'),
           (SELECT max(m.created_at) FROM public.messages m
             WHERE m.inquiry_id = p_inquiry_id AND m.direction = 'inbound' AND m.status IN ('sent', 'delivered', 'read', 'received')))
    INTO v_news;
  SELECT greatest((SELECT s.started_at FROM public.inquiry_read_starts s WHERE s.user_id = p_actor),
                  (SELECT r.seen_through FROM public.inquiry_read_marks r WHERE r.user_id = p_actor AND r.inquiry_id = p_inquiry_id))
    INTO v_read;

  v_added := public.write_conversation_messages(p_inquiry_id, p_actor, p_channel, p_messages, v_now);
  IF v_read IS NULL OR v_news <= v_read THEN
    PERFORM public.mark_inquiry_seen(p_inquiry_id, p_actor, v_now);
  END IF;
  RETURN v_added;
END $$;

-- An inquiry a person adds in the panel; called only by packages/core/src/inquiries/create.ts. p_id comes
-- from the open form: the same form sent twice makes one inquiry, and the second call returns false.
-- With messages: it starts in `qualifying` when one of them is ours, otherwise in `new`. Nothing is sent
-- to the client and nothing here starts the automatic reply.
CREATE FUNCTION public.create_inquiry_from_panel(
  p_id              UUID,
  p_actor           UUID,
  p_name            TEXT,
  p_email           TEXT        DEFAULT NULL,
  p_phone           TEXT        DEFAULT NULL,
  p_instagram       TEXT        DEFAULT NULL,
  p_trip_country    TEXT        DEFAULT NULL,
  p_requested_dates TEXT[]      DEFAULT '{}',
  p_party_size      INTEGER     DEFAULT NULL,
  p_message         TEXT        DEFAULT NULL,
  p_internal_notes  TEXT        DEFAULT NULL,
  p_received_at     TIMESTAMPTZ DEFAULT NULL,
  p_channel         TEXT        DEFAULT NULL,
  p_messages        JSONB       DEFAULT NULL
) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_now      TIMESTAMPTZ := clock_timestamp();
  v_received TIMESTAMPTZ := COALESCE(p_received_at, v_now);
BEGIN
  IF p_id IS NULL OR p_actor IS NULL THEN
    RAISE EXCEPTION 'an inquiry needs its id and the person who added it' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(p_name, '') !~ '[^[:space:]]' THEN
    RAISE EXCEPTION 'an inquiry needs a name' USING ERRCODE = '22023';
  END IF;
  IF v_received > v_now + interval '5 minutes' THEN
    RAISE EXCEPTION 'an inquiry cannot be from the future' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.inquiries (id, angler_name, angler_email, angler_phone, angler_instagram, trip_country,
    requested_dates, party_size, message, internal_notes, source, status, created_at)
  VALUES (p_id, p_name, p_email, p_phone, p_instagram, p_trip_country,
    COALESCE(p_requested_dates, '{}'), p_party_size, p_message, p_internal_notes, 'manual', 'new', v_received)
  ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- The payload of createInquiry(), so both ways of creating read the same.
  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, payload, occurred_at)
  VALUES (p_id, 'inquiry.created', 'admin', p_actor::text, 'app', 'app',
          jsonb_build_object('inquiry_source', 'manual', 'experience_page_id', NULL, 'guide_id', NULL, 'trip_country', p_trip_country),
          v_received);

  IF p_messages IS NOT NULL THEN
    PERFORM public.write_conversation_messages(p_id, p_actor, p_channel, p_messages, v_now);
    IF p_messages @> '[{"from": "us"}]' THEN
      UPDATE public.inquiries SET status = 'qualifying' WHERE id = p_id;
      INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, from_status, to_status, payload)
      VALUES (p_id, 'status.changed', 'admin', p_actor::text, 'app', 'app', 'new', 'qualifying', jsonb_build_object(
        'reason', 'Added from screenshots with a reply from us',
        'facts', jsonb_strip_nulls(jsonb_build_object('location', p_trip_country, 'party_size', p_party_size))));
    END IF;
  END IF;

  PERFORM public.mark_inquiry_seen(p_id, p_actor, clock_timestamp());
  RETURN true;
END $$;

-- An e-mail for an inquiry that has none. One is there already: FA409, nothing changes. The event says
-- that an e-mail was added, never which one.
CREATE FUNCTION public.set_inquiry_email(p_inquiry_id UUID, p_actor UUID, p_email TEXT) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_email TEXT;
BEGIN
  IF p_actor IS NULL OR COALESCE(p_email, '') !~ '^[^@[:space:]]+@[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'expected an e-mail and the person who added it' USING ERRCODE = '22023';
  END IF;
  SELECT angler_email INTO v_email FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(v_email, '') ~ '[^[:space:]]' THEN
    RAISE EXCEPTION 'this inquiry has an e-mail already' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.inquiries SET angler_email = p_email WHERE id = p_inquiry_id;
  PERFORM public.care_event(p_inquiry_id, 'inquiry.contact_added', p_actor, jsonb_build_object('field', 'email'));
END $$;

-- EXECUTE for the service role only (default privileges grant it to everyone).
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('phone_digits', 'conversation_text', 'name_words', 'find_client_inquiries', 'write_conversation_messages',
                        'mark_inquiry_seen', 'add_conversation_messages', 'create_inquiry_from_panel', 'set_inquiry_email')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
