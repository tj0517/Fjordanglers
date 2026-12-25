-- FA-A.36 — the fields of a client's offer: what AI read from the file, what a person made of it, and
-- the version published for the guide.
--
-- 1. client_offer_files.replaces_file_id: the version a new file took the place of. NULL for a first file
--    and for one uploaded after "Remove", which starts from nothing (tj, 2026-12-24).
-- 2. client_offer_readings: one row per file version, the state of its reading.
-- 3. client_offer_fields: one row per field and file version. `options` is what AI read, each with the
--    passages it stands in; `value` is what counts: the only option, the picked one, or what a person typed.
-- 4. client_offer_publications: what the guide may see, a copy of the ticked fields at "Confirm". One
--    current at most per inquiry. Later changes of the fields and a replaced file do not touch it.
-- 5. Writes: one function per change, each with exactly one inquiry_events row in the same transaction.
--    Based on a file or a field that changed since: FA409, nothing is written. AI has no way to a tick:
--    client_offer_read_finish takes readings only, and keeps a tick only where a person set it on the
--    replaced version and the new file reads the same.
-- 6. Two functions of FA-A.35 are replaced, with the same arguments, so the panel that is live keeps
--    working: client_offer_file_add also notes the replaced version; client_offer_file_withdraw also ends
--    the publication, still with one event.
--
-- Additive only. Undo, before the code ships: put back the two functions from 20261223200000, remove the
-- new functions, the three tables and the column. Events already written stay (inquiry_events is append-only).

-- ────────────────────────────────────────────────────────
-- 1. Which version a file replaced
-- ────────────────────────────────────────────────────────
ALTER TABLE public.client_offer_files
  ADD COLUMN replaces_file_id UUID REFERENCES public.client_offer_files(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.client_offer_files.replaces_file_id IS
  'The version this one took the place of (FA-A.36); NULL for a first file and for one uploaded after the previous was removed. Written by client_offer_file_add only.';

-- ────────────────────────────────────────────────────────
-- 2. The reading of one version
-- ────────────────────────────────────────────────────────
CREATE TABLE public.client_offer_readings (
  file_id       UUID        PRIMARY KEY REFERENCES public.client_offer_files(id) ON DELETE CASCADE,
  -- no_text: a PDF whose pages are pictures; nothing was sent to AI.
  state         TEXT        NOT NULL,
  -- Which run this is: the answer of an earlier, given-up run is refused.
  attempt       UUID        NOT NULL,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_by    UUID        NOT NULL,
  finished_at   TIMESTAMPTZ,
  model         TEXT,
  input_tokens  INTEGER,
  output_tokens INTEGER,
  -- Goes up with every change of any field; "Confirm" names the one the person saw.
  rev           INTEGER     NOT NULL DEFAULT 0,

  CONSTRAINT client_offer_readings_state CHECK (state IN ('reading', 'done', 'failed', 'no_text')),
  CONSTRAINT client_offer_readings_finished CHECK ((state = 'reading') = (finished_at IS NULL)),
  CONSTRAINT client_offer_readings_tokens CHECK (coalesce(input_tokens, 0) >= 0 AND coalesce(output_tokens, 0) >= 0)
);

COMMENT ON TABLE public.client_offer_readings IS
  'The AI reading of one version of a client''s offer file (FA-A.36): its state, its cost in tokens, and the revision of the fields. Written by the client_offer_* functions only. Service role only.';

-- ────────────────────────────────────────────────────────
-- 3. The fields of one version
-- ────────────────────────────────────────────────────────

-- Every option is exactly { value, passages: [{ quote, page }] } with at least one passage: a value
-- without the words it comes from cannot be stored as read. page is NULL for a Word file.
CREATE FUNCTION public.client_offer_options_ok(p_options JSONB) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(p_options) IS DISTINCT FROM 'array' THEN false ELSE
    jsonb_array_length(p_options) <= 12 AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_options) o
      WHERE NOT coalesce(CASE WHEN jsonb_typeof(o) = 'object' AND jsonb_typeof(o->'passages') = 'array' THEN
        o - 'value' - 'passages' = '{}'::jsonb
        AND jsonb_typeof(o->'value') = 'string' AND btrim(o->>'value') <> '' AND char_length(o->>'value') <= 4000
        AND jsonb_array_length(o->'passages') BETWEEN 1 AND 40
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(o->'passages') p
          WHERE NOT coalesce(CASE WHEN jsonb_typeof(p) = 'object' THEN
            p - 'quote' - 'page' = '{}'::jsonb
            AND jsonb_typeof(p->'quote') = 'string' AND btrim(p->>'quote') <> '' AND char_length(p->>'quote') <= 4000
            AND (p->'page' = 'null'::jsonb OR (jsonb_typeof(p->'page') = 'number' AND (p->>'page') ~ '^[1-9][0-9]{0,3}$'))
          END, false))
      END, false))
  END
$$;

CREATE TABLE public.client_offer_fields (
  file_id   UUID        NOT NULL REFERENCES public.client_offer_files(id) ON DELETE CASCADE,
  field     TEXT        NOT NULL,
  -- What AI read: none (not in the file), one, or several the client has to choose from.
  options   JSONB       NOT NULL DEFAULT '[]'::jsonb,
  -- The option a person picked, from 0; only when there are several.
  picked    INTEGER,
  -- What counts now. For `dates`: first and last day as 'YYYY-MM-DD/YYYY-MM-DD', '--MM-DD' without a year.
  value     TEXT,
  -- A person corrected or typed the value.
  typed_at  TIMESTAMPTZ,
  typed_by  UUID,
  -- A person checked the value. Only ticked fields can be published.
  ticked_at TIMESTAMPTZ,
  ticked_by UUID,
  -- Goes up with every change of this field; a change names the one the person saw.
  rev       INTEGER     NOT NULL DEFAULT 0,

  PRIMARY KEY (file_id, field),
  CONSTRAINT client_offer_fields_field CHECK (field IN (
    'dates', 'fishing_days', 'anglers', 'guides', 'area', 'plan', 'fish_method', 'lodging', 'getting_there', 'included', 'not_included')),
  CONSTRAINT client_offer_fields_options CHECK (public.client_offer_options_ok(options)),
  CONSTRAINT client_offer_fields_picked CHECK (picked IS NULL OR (jsonb_array_length(options) > 1 AND picked >= 0 AND picked < jsonb_array_length(options))),
  CONSTRAINT client_offer_fields_value CHECK (value IS NULL OR (btrim(value) <> '' AND char_length(value) <= 4000)),
  CONSTRAINT client_offer_fields_dates CHECK (field <> 'dates' OR value IS NULL
    OR value ~ '^([0-9]{4}|-)-[0-9]{2}-[0-9]{2}/([0-9]{4}|-)-[0-9]{2}-[0-9]{2}$'),
  -- A value is the only option, the picked one, or typed: several options and no choice is no value.
  CONSTRAINT client_offer_fields_origin CHECK (value IS NULL OR typed_at IS NOT NULL OR picked IS NOT NULL OR jsonb_array_length(options) = 1),
  CONSTRAINT client_offer_fields_typed CHECK ((typed_at IS NULL) = (typed_by IS NULL) AND (typed_at IS NULL OR value IS NOT NULL)),
  CONSTRAINT client_offer_fields_ticked CHECK ((ticked_at IS NULL) = (ticked_by IS NULL) AND (ticked_at IS NULL OR value IS NOT NULL))
);

COMMENT ON TABLE public.client_offer_fields IS
  'The fields of one version of a client''s offer file (FA-A.36): what AI read with its passages, what a person picked, typed and ticked. Written by the client_offer_* functions only. Service role only; the guide sees client_offer_publications, never this.';

-- ────────────────────────────────────────────────────────
-- 4. What the guide may see
-- ────────────────────────────────────────────────────────
CREATE TABLE public.client_offer_publications (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id   UUID        NOT NULL REFERENCES public.inquiries(id) ON DELETE CASCADE,
  file_id      UUID        NOT NULL REFERENCES public.client_offer_files(id) ON DELETE CASCADE,
  -- [{ field, value }] of the ticked fields at that moment, in the order they are shown.
  fields       JSONB       NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_by UUID        NOT NULL,
  -- Published again, or the offer was removed. NULL: this is the guide's version.
  ended_at     TIMESTAMPTZ,
  ended_by     UUID,

  CONSTRAINT client_offer_publications_fields CHECK (jsonb_typeof(fields) = 'array' AND jsonb_array_length(fields) > 0),
  CONSTRAINT client_offer_publications_ended CHECK ((ended_at IS NULL) = (ended_by IS NULL))
);

CREATE UNIQUE INDEX client_offer_publications_one_current ON public.client_offer_publications (inquiry_id) WHERE ended_at IS NULL;

CREATE INDEX client_offer_publications_file ON public.client_offer_publications (file_id);

COMMENT ON TABLE public.client_offer_publications IS
  'The versions of a client''s offer published for the guide (FA-A.36): a copy of the ticked fields. The current one has no ended_at, and counts only while inquiries.has_custom_offer is on. Read through publishedOfferForInquiry() only. Written by client_offer_publish and client_offer_file_withdraw. Service role only.';

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['client_offer_readings', 'client_offer_fields', 'client_offer_publications'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
      'service_role full access on ' || t, t);
  END LOOP;
END $$;

-- ────────────────────────────────────────────────────────
-- 5. The writes, each with its event in one transaction
-- ────────────────────────────────────────────────────────

-- Locks the inquiry; the file must be its current one and the marker on, otherwise FA409.
CREATE FUNCTION public.lock_client_offer_file(p_inquiry_id UUID, p_actor UUID, p_file_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT public.lock_client_offer(p_inquiry_id, p_actor) THEN
    RAISE EXCEPTION 'the offer marker was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  PERFORM 1 FROM public.client_offer_files WHERE id = p_file_id AND inquiry_id = p_inquiry_id AND retired_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the offer file was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
END $$;

-- A person's change of one field: the lock, then the field as that person saw it (p_rev), or FA409.
CREATE FUNCTION public.lock_client_offer_field(p_inquiry_id UUID, p_actor UUID, p_file_id UUID, p_field TEXT, p_rev INTEGER)
RETURNS public.client_offer_fields
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_field public.client_offer_fields;
BEGIN
  PERFORM public.lock_client_offer_file(p_inquiry_id, p_actor, p_file_id);
  SELECT * INTO v_field FROM public.client_offer_fields WHERE file_id = p_file_id AND field = p_field AND rev = p_rev FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this field was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.client_offer_readings SET rev = rev + 1 WHERE file_id = p_file_id;
  RETURN v_field;
END $$;

-- Reading starts: after an upload, or again after it failed. Being read now, or read already: FA409.
-- A run that said nothing for 3 minutes is given up (the site stops after 2).
CREATE FUNCTION public.client_offer_read_start(p_inquiry_id UUID, p_actor UUID, p_file_id UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_reading public.client_offer_readings;
  v_attempt UUID := gen_random_uuid();
BEGIN
  PERFORM public.lock_client_offer_file(p_inquiry_id, p_actor, p_file_id);
  SELECT * INTO v_reading FROM public.client_offer_readings WHERE file_id = p_file_id;
  IF v_reading.state IN ('done', 'no_text') THEN
    RAISE EXCEPTION 'the file has already been read' USING ERRCODE = 'FA409';
  END IF;
  IF v_reading.state = 'reading' AND v_reading.started_at > now() - interval '3 minutes' THEN
    RAISE EXCEPTION 'the file is already being read' USING ERRCODE = 'FA409';
  END IF;

  INSERT INTO public.client_offer_readings (file_id, state, attempt, started_by)
  VALUES (p_file_id, 'reading', v_attempt, p_actor)
  ON CONFLICT (file_id) DO UPDATE
    SET state = 'reading', attempt = v_attempt, started_at = now(), started_by = p_actor, finished_at = NULL,
        model = NULL, input_tokens = NULL, output_tokens = NULL;
  INSERT INTO public.client_offer_fields (file_id, field)
  SELECT p_file_id, f FROM unnest(ARRAY[
    'dates', 'fishing_days', 'anglers', 'guides', 'area', 'plan', 'fish_method', 'lodging', 'getting_there', 'included', 'not_included']) f
  ON CONFLICT DO NOTHING;
  PERFORM public.care_event(p_inquiry_id, 'offer.read_started', p_actor, jsonb_build_object('file_id', p_file_id));
  RETURN v_attempt;
END $$;

-- The values of a reading, without regard to order, letter case and spaces: did the file say the same?
CREATE FUNCTION public.client_offer_read_values(p_options JSONB) RETURNS TEXT[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(array_agg(v ORDER BY v), '{}')
  FROM (SELECT lower(regexp_replace(btrim(o->>'value'), '\s+', ' ', 'g')) AS v FROM jsonb_array_elements(p_options) o) read
$$;

-- Reading ends. p_fields: { <field>: [options] }, only with 'done'; a field left out was not in the file.
-- What a person picked, typed or ticked on this version stays. On a field nobody touched, the person's
-- part of the replaced version is kept when that version was read and says the same. Not the current
-- file any more, or not the run that is on: FA409. The event is AI's; no person is named.
CREATE FUNCTION public.client_offer_read_finish(
  p_inquiry_id UUID, p_file_id UUID, p_attempt UUID, p_state TEXT, p_fields JSONB DEFAULT '{}'::jsonb,
  p_model TEXT DEFAULT NULL, p_input_tokens INTEGER DEFAULT NULL, p_output_tokens INTEGER DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_replaces UUID;
  v_now      public.client_offer_fields;
  v_old      public.client_offer_fields;
  v_options  JSONB;
  v_pick     INTEGER;
BEGIN
  IF p_state IS NULL OR p_state NOT IN ('done', 'failed', 'no_text') OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object'
     OR (p_state <> 'done' AND p_fields <> '{}'::jsonb) THEN
    RAISE EXCEPTION 'not a result of a reading' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  SELECT f.replaces_file_id INTO v_replaces FROM public.client_offer_files f
   WHERE f.id = p_file_id AND f.inquiry_id = p_inquiry_id AND f.retired_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the offer file was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.client_offer_readings
     SET state = p_state, finished_at = now(), model = p_model, input_tokens = p_input_tokens, output_tokens = p_output_tokens, rev = rev + 1
   WHERE file_id = p_file_id AND attempt = p_attempt AND state = 'reading';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the file is read by another run' USING ERRCODE = 'FA409';
  END IF;

  IF p_state = 'done' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_fields) k
               WHERE k NOT IN (SELECT field FROM public.client_offer_fields WHERE file_id = p_file_id)) THEN
      RAISE EXCEPTION 'not a field of an offer' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM public.client_offer_readings WHERE file_id = v_replaces AND state = 'done';
    IF NOT FOUND THEN
      v_replaces := NULL;  -- nothing was read there, so nothing can read the same
    END IF;

    FOR v_now IN SELECT * FROM public.client_offer_fields WHERE file_id = p_file_id FOR UPDATE LOOP
      v_options := coalesce(p_fields->v_now.field, '[]'::jsonb);
      IF NOT public.client_offer_options_ok(v_options) THEN
        RAISE EXCEPTION 'not a reading of a field' USING ERRCODE = '22023';
      END IF;
      v_now.options := v_options;
      IF v_now.typed_at IS NULL AND v_now.picked IS NULL AND v_now.ticked_at IS NULL THEN
        v_now.value := CASE WHEN jsonb_array_length(v_options) = 1 THEN v_options->0->>'value' END;
        SELECT * INTO v_old FROM public.client_offer_fields WHERE file_id = v_replaces AND field = v_now.field;
        IF FOUND AND public.client_offer_read_values(v_old.options) = public.client_offer_read_values(v_options) THEN
          IF v_old.picked IS NOT NULL THEN
            SELECT i - 1 INTO v_pick FROM jsonb_array_elements(v_options) WITH ORDINALITY AS o(option, i)
             WHERE public.client_offer_read_values(jsonb_build_array(option)) = public.client_offer_read_values(jsonb_build_array(v_old.options->v_old.picked))
             ORDER BY i LIMIT 1;
            v_now.picked := v_pick;
            v_now.value := v_options->v_pick->>'value';
          END IF;
          IF v_old.typed_at IS NOT NULL THEN
            v_now.value := v_old.value;
            v_now.typed_at := v_old.typed_at;
            v_now.typed_by := v_old.typed_by;
          END IF;
          v_now.ticked_at := v_old.ticked_at;
          v_now.ticked_by := v_old.ticked_by;
        END IF;
      END IF;
      UPDATE public.client_offer_fields
         SET options = v_now.options, picked = v_now.picked, value = v_now.value, typed_at = v_now.typed_at, typed_by = v_now.typed_by,
             ticked_at = v_now.ticked_at, ticked_by = v_now.ticked_by, rev = rev + 1
       WHERE file_id = p_file_id AND field = v_now.field;
    END LOOP;
  END IF;

  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, payload)
  VALUES (p_inquiry_id, 'offer.file_read', 'agent', 'app', 'app', jsonb_build_object(
    'file_id', p_file_id, 'state', p_state,
    'fields_read', (SELECT count(*) FROM jsonb_each(p_fields) e WHERE jsonb_array_length(e.value) > 0)));
END $$;

-- A person corrects a value or types one. Several options and none picked: 55000. A tick stays (tj,
-- 2026-12-24) and is never set here.
CREATE FUNCTION public.client_offer_field_type(
  p_inquiry_id UUID, p_actor UUID, p_file_id UUID, p_field TEXT, p_rev INTEGER, p_value TEXT
) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_field public.client_offer_fields := public.lock_client_offer_field(p_inquiry_id, p_actor, p_file_id, p_field, p_rev);
BEGIN
  IF p_value IS NULL OR btrim(p_value) = '' THEN
    RAISE EXCEPTION 'the field needs a value' USING ERRCODE = '22023';
  END IF;
  IF v_field.value IS NULL AND jsonb_array_length(v_field.options) > 1 THEN
    RAISE EXCEPTION 'pick one of the options first' USING ERRCODE = '55000';
  END IF;
  UPDATE public.client_offer_fields SET value = btrim(p_value), typed_at = now(), typed_by = p_actor, rev = rev + 1
   WHERE file_id = p_file_id AND field = p_field;
  PERFORM public.care_event(p_inquiry_id, 'offer.field_typed', p_actor, jsonb_build_object('file_id', p_file_id, 'field', p_field));
END $$;

-- A person picks one of the options in the file, from 0. A tick stays and is never set here.
CREATE FUNCTION public.client_offer_field_pick(
  p_inquiry_id UUID, p_actor UUID, p_file_id UUID, p_field TEXT, p_rev INTEGER, p_option INTEGER
) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_field public.client_offer_fields := public.lock_client_offer_field(p_inquiry_id, p_actor, p_file_id, p_field, p_rev);
BEGIN
  IF p_option IS NULL OR p_option < 0 OR jsonb_array_length(v_field.options) < 2 OR p_option >= jsonb_array_length(v_field.options) THEN
    RAISE EXCEPTION 'this is not one of the options in the file' USING ERRCODE = '22023';
  END IF;
  UPDATE public.client_offer_fields
     SET picked = p_option, value = v_field.options->p_option->>'value', typed_at = NULL, typed_by = NULL, rev = rev + 1
   WHERE file_id = p_file_id AND field = p_field;
  PERFORM public.care_event(p_inquiry_id, 'offer.field_picked', p_actor, jsonb_build_object('file_id', p_file_id, 'field', p_field));
END $$;

-- A person checked the value, or takes that back. No value, an option not picked included: 55000.
CREATE FUNCTION public.client_offer_field_tick(
  p_inquiry_id UUID, p_actor UUID, p_file_id UUID, p_field TEXT, p_rev INTEGER, p_on BOOLEAN
) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_field public.client_offer_fields := public.lock_client_offer_field(p_inquiry_id, p_actor, p_file_id, p_field, p_rev);
BEGIN
  IF p_on IS NULL THEN
    RAISE EXCEPTION 'the tick is either on or off' USING ERRCODE = '22023';
  END IF;
  IF p_on AND v_field.value IS NULL THEN
    RAISE EXCEPTION 'this field has no value to confirm' USING ERRCODE = '55000';
  END IF;
  IF p_on = (v_field.ticked_at IS NOT NULL) THEN
    RAISE EXCEPTION 'this field was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.client_offer_fields
     SET ticked_at = CASE WHEN p_on THEN now() END, ticked_by = CASE WHEN p_on THEN p_actor END, rev = rev + 1
   WHERE file_id = p_file_id AND field = p_field;
  PERFORM public.care_event(p_inquiry_id, 'offer.field_ticked', p_actor, jsonb_build_object('file_id', p_file_id, 'field', p_field, 'value', p_on));
END $$;

-- "Confirm": the ticked fields of this version, and nothing else, become the guide's version. It takes no
-- fields from the caller. p_rev: the fields as the person saw them. None ticked: 55000.
CREATE FUNCTION public.client_offer_publish(p_inquiry_id UUID, p_actor UUID, p_file_id UUID, p_rev INTEGER) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_fields JSONB;
  v_new    UUID;
BEGIN
  PERFORM public.lock_client_offer_file(p_inquiry_id, p_actor, p_file_id);
  PERFORM 1 FROM public.client_offer_readings WHERE file_id = p_file_id AND rev = p_rev FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the fields were changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('field', f.field, 'value', f.value) ORDER BY array_position(ARRAY[
    'dates', 'fishing_days', 'anglers', 'guides', 'area', 'plan', 'fish_method', 'lodging', 'getting_there', 'included', 'not_included'], f.field))
    INTO v_fields FROM public.client_offer_fields f WHERE f.file_id = p_file_id AND f.ticked_at IS NOT NULL;
  IF v_fields IS NULL THEN
    RAISE EXCEPTION 'tick at least one field first' USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM public.client_offer_publications
   WHERE inquiry_id = p_inquiry_id AND ended_at IS NULL AND file_id = p_file_id AND fields = v_fields;
  IF FOUND THEN
    RAISE EXCEPTION 'the guide already has this version' USING ERRCODE = 'FA409';
  END IF;

  UPDATE public.client_offer_publications SET ended_at = now(), ended_by = p_actor WHERE inquiry_id = p_inquiry_id AND ended_at IS NULL;
  INSERT INTO public.client_offer_publications (inquiry_id, file_id, fields, published_by)
  VALUES (p_inquiry_id, p_file_id, v_fields, p_actor) RETURNING id INTO v_new;
  PERFORM public.care_event(p_inquiry_id, 'offer.published', p_actor, jsonb_build_object(
    'file_id', p_file_id, 'publication_id', v_new, 'fields', (SELECT jsonb_agg(f->'field') FROM jsonb_array_elements(v_fields) f)));
  RETURN v_new;
END $$;

-- ────────────────────────────────────────────────────────
-- 6. FA-A.35's functions, with the new parts
-- ────────────────────────────────────────────────────────

-- As in 20261223200000, and the new version remembers which one it replaced. The publication stays: the
-- guide keeps the version they have until the next "Confirm".
CREATE OR REPLACE FUNCTION public.client_offer_file_add(
  p_inquiry_id UUID, p_actor UUID, p_path TEXT, p_name TEXT, p_mime_type TEXT, p_size_bytes BIGINT,
  p_expected_file_id UUID DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_marked  BOOLEAN := public.lock_client_offer(p_inquiry_id, p_actor);
  v_current UUID;
  v_new     UUID;
BEGIN
  IF NOT v_marked THEN
    RAISE EXCEPTION 'the offer marker was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  SELECT f.id INTO v_current FROM public.client_offer_files f WHERE f.inquiry_id = p_inquiry_id AND f.retired_at IS NULL;
  IF v_current IS DISTINCT FROM p_expected_file_id THEN
    RAISE EXCEPTION 'the offer file was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;

  UPDATE public.client_offer_files SET retired_at = now(), retired_by = p_actor WHERE id = v_current;
  INSERT INTO public.client_offer_files (inquiry_id, path, name, mime_type, size_bytes, uploaded_by, replaces_file_id)
  VALUES (p_inquiry_id, p_path, p_name, p_mime_type, p_size_bytes, p_actor, v_current)
  RETURNING id INTO v_new;

  IF v_current IS NULL THEN
    PERFORM public.care_event(p_inquiry_id, 'offer.file_added', p_actor, jsonb_build_object('file_id', v_new));
  ELSE
    PERFORM public.care_event(p_inquiry_id, 'offer.file_replaced', p_actor,
      jsonb_build_object('file_id', v_new, 'previous_file_id', v_current));
  END IF;
  RETURN v_new;
END $$;

-- As in 20261223200000, and the guide's version ends with it, also when it came from an earlier file.
-- One event; it names the publication that ended, when there was one.
CREATE OR REPLACE FUNCTION public.client_offer_file_withdraw(p_inquiry_id UUID, p_actor UUID, p_file_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_publication UUID;
BEGIN
  PERFORM public.lock_client_offer(p_inquiry_id, p_actor);
  UPDATE public.client_offer_files SET retired_at = now(), retired_by = p_actor
   WHERE id = p_file_id AND inquiry_id = p_inquiry_id AND retired_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the offer file was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.client_offer_publications SET ended_at = now(), ended_by = p_actor
   WHERE inquiry_id = p_inquiry_id AND ended_at IS NULL RETURNING id INTO v_publication;
  PERFORM public.care_event(p_inquiry_id, 'offer.file_removed', p_actor,
    jsonb_strip_nulls(jsonb_build_object('file_id', p_file_id, 'publication_id', v_publication)));
END $$;

-- EXECUTE for the service role only (default privileges grant it to everyone).
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('client_offer_options_ok', 'client_offer_read_values', 'lock_client_offer_file', 'lock_client_offer_field',
        'client_offer_read_start', 'client_offer_read_finish', 'client_offer_field_type', 'client_offer_field_pick',
        'client_offer_field_tick', 'client_offer_publish', 'client_offer_file_add', 'client_offer_file_withdraw')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
