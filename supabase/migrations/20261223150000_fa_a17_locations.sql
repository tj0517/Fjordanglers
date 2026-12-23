-- FA-A.17 — locations: countries and places with facts a person has confirmed, and who guides there.
--
-- Why: what FA knows about where it sends clients (when, what fish, licence, pitfalls) had no place of
-- its own, and "first choice for a location" was free text on the guide. A location's values work as
-- a guide's (FA-A.10, FA-A.11, FA-A.15), in tables of their own: the guide tables hold live data and
-- are not touched (tj, 2026-12-23).
--
-- What:
--   1. locations — a country, or a place under a country. Hidden, never deleted.
--   2. location_field_values — one row per value of one field, with state and source. The fields and
--      their types live in code (packages/db/src/shared/locations/fields.ts).
--   3. location_guides — who guides there, in order: rank 1 is the first choice, the rest are backups.
--   4. location_fact_runs — runs of the AI that proposes values from conversations with guides.
--   5. The functions, the only intended way to write: each writes its audit_log rows in the same
--      transaction, and none writes about a hidden location.
--
-- Additive: no existing table, column, policy or function changes, and no deployed code reads these.
-- Undo = drop the functions and the four tables; nothing else refers to them.
--
-- Access: RLS on, no policy on purpose, every privilege of anon / authenticated revoked. Only the
-- service role, through @fa/db behind requireStaff(). Functions are SECURITY INVOKER, search_path '',
-- EXECUTE for service_role only.

-- ────────────────────────────────────────────────────────
-- 1. Countries and places
-- ────────────────────────────────────────────────────────
CREATE TABLE public.locations (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        TEXT        NOT NULL CHECK (kind IN ('country', 'place')),
  parent_id   UUID,
  -- Always 'country': with it the foreign key below lets a place stand under a country only.
  parent_kind TEXT        GENERATED ALWAYS AS (CASE WHEN parent_id IS NOT NULL THEN 'country' END) STORED,
  name        TEXT        NOT NULL,
  created_by  UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  hidden_by   UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  hidden_at   TIMESTAMPTZ,

  CONSTRAINT locations_id_kind_unique UNIQUE (id, kind),
  CONSTRAINT locations_parent_is_country FOREIGN KEY (parent_id, parent_kind) REFERENCES public.locations (id, kind),
  CONSTRAINT locations_place_has_country CHECK ((kind = 'place') = (parent_id IS NOT NULL)),
  CONSTRAINT locations_name_shape CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 100 AND name !~ '[[:cntrl:]]'),
  -- packages/db/src/shared/countries.ts; locations-schema.test.ts asserts this list still matches.
  CONSTRAINT locations_country_check CHECK (kind <> 'country' OR name IN (
    'Norway', 'Sweden', 'Finland', 'Iceland', 'Denmark', 'Argentina', 'Chile', 'New Zealand')),
  CONSTRAINT locations_hidden_shape CHECK (hidden_by IS NULL OR hidden_at IS NOT NULL)
);

CREATE UNIQUE INDEX locations_one_country
  ON public.locations (name) WHERE kind = 'country' AND hidden_at IS NULL;
CREATE UNIQUE INDEX locations_one_place
  ON public.locations (parent_id, lower(name)) WHERE kind = 'place' AND hidden_at IS NULL;

ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.locations FROM anon, authenticated;

COMMENT ON TABLE public.locations IS
  'Where FA sends clients (FA-A.17): a country, or a place under a country. Not the site''s countries / regions / waters. Hidden instead of deleted, so its history stays. Server-only: RLS on, no policy; written by location_create / location_hide.';
COMMENT ON COLUMN public.locations.name IS
  'A country is one of COUNTRIES; a place has a name of its own, unique among the visible places of its country, ignoring case.';

-- ────────────────────────────────────────────────────────
-- 2. Field values
-- ────────────────────────────────────────────────────────
CREATE TABLE public.location_field_values (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id   UUID        NOT NULL REFERENCES public.locations(id),
  field_key     TEXT        NOT NULL CHECK (field_key ~ '^[a-z][a-z0-9_]*$'),
  value         JSONB       NOT NULL CHECK (jsonb_typeof(value) <> 'null'),
  state         TEXT        NOT NULL CHECK (state IN ('proposed', 'confirmed', 'superseded', 'rejected')),
  source_kind   TEXT        NOT NULL CHECK (source_kind IN ('conversation', 'person')),
  source_ref    TEXT,
  source_quote  TEXT,
  corrects_id   UUID        REFERENCES public.location_field_values(id) ON DELETE SET NULL,
  created_by    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at    TIMESTAMPTZ,
  superseded_at TIMESTAMPTZ,
  CONSTRAINT location_field_values_source_named
    CHECK (source_kind = 'person' OR (btrim(coalesce(source_ref, '')) <> '' AND btrim(coalesce(source_quote, '')) <> '')),
  CONSTRAINT location_field_values_decided_shape
    CHECK ((state = 'proposed') = (decided_at IS NULL)),
  CONSTRAINT location_field_values_superseded_shape
    CHECK ((state = 'superseded') = (superseded_at IS NOT NULL))
);

CREATE UNIQUE INDEX location_field_values_one_confirmed
  ON public.location_field_values (location_id, field_key) WHERE state = 'confirmed';
CREATE INDEX location_field_values_location_field_idx
  ON public.location_field_values (location_id, field_key);
CREATE INDEX location_field_values_corrects_idx
  ON public.location_field_values (corrects_id) WHERE corrects_id IS NOT NULL;

ALTER TABLE public.location_field_values ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.location_field_values FROM anon, authenticated;

COMMENT ON TABLE public.location_field_values IS
  'Facts about a location (FA-A.17), with the states and sources of guide_field_values. At most one confirmed value per location and field. What a place takes from its country is worked out when read, never stored. Field list: packages/db/src/shared/locations/fields.ts. Server-only: RLS on, no policy; written by the location_field_* functions.';
COMMENT ON COLUMN public.location_field_values.source_ref IS
  'For conversation: the archive message the quote stands in. Empty when a person typed the value.';

-- ────────────────────────────────────────────────────────
-- 3. Guides of a location, in order
-- ────────────────────────────────────────────────────────
CREATE TABLE public.location_guides (
  location_id UUID        NOT NULL REFERENCES public.locations(id),
  guide_id    UUID        NOT NULL REFERENCES public.guides(id) ON DELETE CASCADE,
  rank        INTEGER     NOT NULL CHECK (rank >= 1),
  set_by      UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  set_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (location_id, guide_id),
  -- Rank 1 is the first choice, so this is also "one first choice per location".
  CONSTRAINT location_guides_one_per_rank UNIQUE (location_id, rank)
);

CREATE INDEX location_guides_guide_idx ON public.location_guides (guide_id);

ALTER TABLE public.location_guides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.location_guides FROM anon, authenticated;

COMMENT ON TABLE public.location_guides IS
  'Who guides at a location (FA-A.17): rank 1 = first choice, 2 and more = backups in order. The only place where this is set. Server-only: RLS on, no policy; written by location_guides_set.';

-- ────────────────────────────────────────────────────────
-- 4. Runs of the AI
-- ────────────────────────────────────────────────────────
CREATE TABLE public.location_fact_runs (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id       UUID        NOT NULL REFERENCES public.locations(id),
  started_by        UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at       TIMESTAMPTZ,
  status            TEXT        NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  model             TEXT,
  -- Messages of guides that name the location, and how many of them (the newest) the model read.
  messages_found    INTEGER     NOT NULL DEFAULT 0 CHECK (messages_found >= 0),
  messages_read     INTEGER     NOT NULL DEFAULT 0 CHECK (messages_read >= 0),
  proposals_written INTEGER     NOT NULL DEFAULT 0 CHECK (proposals_written >= 0),
  proposals_dropped INTEGER     NOT NULL DEFAULT 0 CHECK (proposals_dropped >= 0),
  input_tokens      BIGINT      NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens     BIGINT      NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  -- Millionths of the currency unit, as in guide_fact_runs.
  cost_micros       BIGINT      NOT NULL DEFAULT 0 CHECK (cost_micros >= 0),
  cost_currency     CHAR(3)     NOT NULL DEFAULT 'USD' CHECK (cost_currency ~ '^[A-Z]{3}$'),
  -- What went wrong, never a message's text.
  failure           TEXT,
  CONSTRAINT location_fact_runs_finished_shape CHECK ((status = 'running') = (finished_at IS NULL)),
  CONSTRAINT location_fact_runs_failure_shape  CHECK ((status = 'failed') = (failure IS NOT NULL)),
  CONSTRAINT location_fact_runs_read_of_found  CHECK (messages_read <= messages_found)
);

CREATE INDEX location_fact_runs_location_idx ON public.location_fact_runs (location_id, started_at DESC);

ALTER TABLE public.location_fact_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.location_fact_runs FROM anon, authenticated;

COMMENT ON TABLE public.location_fact_runs IS
  'Runs of the AI that proposes a location''s values from conversations with guides (FA-A.17): when, by whom, outcome, counts, tokens and cost (integer millionths of cost_currency). Server-only: RLS on, no policy; written by location_fact_run_start / location_fact_run_finish.';

-- ────────────────────────────────────────────────────────
-- 5. Functions: locations and their guides
-- ────────────────────────────────────────────────────────

CREATE FUNCTION public.location_require_actor(p_actor UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
END $$;

-- FOR SHARE holds the location until the caller commits, so nobody hides it in between.
CREATE FUNCTION public.location_require_visible(p_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.locations l WHERE l.id = p_id AND l.hidden_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'there is no visible location %', p_id USING ERRCODE = 'P0002';
  END IF;
END $$;

-- p_parent_id NULL = a country, otherwise a place under that country.
CREATE FUNCTION public.location_create(p_name TEXT, p_actor UUID, p_parent_id UUID DEFAULT NULL) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.locations;
BEGIN
  PERFORM public.location_require_actor(p_actor);
  IF p_parent_id IS NOT NULL THEN
    PERFORM public.location_require_visible(p_parent_id);
  END IF;
  INSERT INTO public.locations (kind, parent_id, name, created_by)
  VALUES (CASE WHEN p_parent_id IS NULL THEN 'country' ELSE 'place' END, p_parent_id, p_name, p_actor)
  RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('locations', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

-- p_places: the visible places the person was told go with it. Another set by now = 55000, nothing hidden.
CREATE FUNCTION public.location_hide(p_id UUID, p_actor UUID, p_places UUID[] DEFAULT '{}') RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.locations;
  v_new public.locations;
BEGIN
  PERFORM public.location_require_actor(p_actor);
  SELECT * INTO v_old FROM public.locations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'location % does not exist', p_id USING ERRCODE = 'P0002';
  END IF;
  IF v_old.hidden_at IS NOT NULL THEN
    RAISE EXCEPTION 'location % is already hidden', p_id USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    (SELECT l.id FROM public.locations l WHERE l.parent_id = p_id AND l.hidden_at IS NULL EXCEPT SELECT unnest(p_places))
    UNION ALL
    (SELECT unnest(p_places) EXCEPT SELECT l.id FROM public.locations l WHERE l.parent_id = p_id AND l.hidden_at IS NULL)
  ) THEN
    RAISE EXCEPTION 'the places of location % have changed', p_id USING ERRCODE = '55000';
  END IF;

  FOR v_old IN
    SELECT * FROM public.locations l
    WHERE (l.id = p_id OR l.parent_id = p_id) AND l.hidden_at IS NULL ORDER BY l.id FOR UPDATE
  LOOP
    UPDATE public.locations SET hidden_at = now(), hidden_by = p_actor WHERE id = v_old.id RETURNING * INTO v_new;
    INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
    VALUES ('locations', 'UPDATE', v_old.id, to_jsonb(v_old), to_jsonb(v_new), p_actor);
  END LOOP;
END $$;

-- The whole list as it should be: the first one is the first choice. p_expected: the list the person was
-- looking at; another one by now = 55000 and nothing changes.
CREATE FUNCTION public.location_guides_set(p_location_id UUID, p_guide_ids UUID[], p_expected UUID[], p_actor UUID)
RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old UUID[];
BEGIN
  PERFORM public.location_require_actor(p_actor);
  PERFORM pg_advisory_xact_lock(hashtextextended(p_location_id::text || ':guides', 0));
  PERFORM public.location_require_visible(p_location_id);

  SELECT coalesce(array_agg(g.guide_id ORDER BY g.rank), '{}') INTO v_old
  FROM public.location_guides g WHERE g.location_id = p_location_id;
  IF v_old <> p_expected THEN
    RAISE EXCEPTION 'the guides of location % have changed', p_location_id USING ERRCODE = '55000';
  END IF;

  DELETE FROM public.location_guides WHERE location_id = p_location_id;
  INSERT INTO public.location_guides (location_id, guide_id, rank, set_by)
  SELECT p_location_id, t.guide_id, t.rank, p_actor FROM unnest(p_guide_ids) WITH ORDINALITY AS t(guide_id, rank);

  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES ('location_guides', 'UPDATE', p_location_id,
          jsonb_build_object('location_id', p_location_id, 'guide_ids', to_jsonb(v_old)),
          jsonb_build_object('location_id', p_location_id, 'guide_ids', to_jsonb(p_guide_ids)), p_actor);
END $$;

-- ────────────────────────────────────────────────────────
-- 6. Functions: field values, as guide_field_* (FA-A.10, FA-A.11)
-- ────────────────────────────────────────────────────────

-- NULL = nothing written, the value is already known: waiting or confirmed, turned down or replaced
-- before from the same message, or read before (as any value, in any state) from the same quote.
CREATE FUNCTION public.location_field_propose(
  p_location_id UUID, p_field_key TEXT, p_value JSONB, p_source_ref TEXT, p_source_quote TEXT, p_actor UUID DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.location_field_values;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_location_id::text || ':' || p_field_key, 0));
  PERFORM public.location_require_visible(p_location_id);

  IF EXISTS (
    SELECT 1 FROM public.location_field_values v
    WHERE v.location_id = p_location_id AND v.field_key = p_field_key
      AND ((v.value = p_value AND (v.state IN ('proposed', 'confirmed') OR v.source_ref = p_source_ref))
           OR (v.source_ref = p_source_ref AND v.source_quote = p_source_quote))
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.location_field_values
    (location_id, field_key, value, state, source_kind, source_ref, source_quote, created_by)
  VALUES (p_location_id, p_field_key, p_value, 'proposed', 'conversation', p_source_ref, p_source_quote, p_actor)
  RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('location_field_values', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

-- Moves one value to a new state and records it. Internal step of the functions below.
CREATE FUNCTION public.location_field_set_state(p_id UUID, p_state TEXT, p_actor UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.location_field_values;
  v_new public.location_field_values;
BEGIN
  SELECT * INTO STRICT v_old FROM public.location_field_values WHERE id = p_id FOR UPDATE;
  UPDATE public.location_field_values SET
    state         = p_state,
    decided_by    = CASE WHEN p_state = 'superseded' THEN decided_by ELSE p_actor END,
    decided_at    = CASE WHEN p_state = 'superseded' THEN decided_at ELSE now() END,
    superseded_at = CASE WHEN p_state = 'superseded' THEN now() END
  WHERE id = p_id
  RETURNING * INTO v_new;
  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES ('location_field_values', 'UPDATE', p_id, to_jsonb(v_old), to_jsonb(v_new), p_actor);
END $$;

-- The row a person is deciding about, with its field locked against a second decision.
CREATE FUNCTION public.location_field_lock(p_id UUID, p_actor UUID, p_states TEXT[])
RETURNS public.location_field_values
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.location_field_values;
BEGIN
  PERFORM public.location_require_actor(p_actor);
  SELECT * INTO v_row FROM public.location_field_values WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'location field value % does not exist', p_id USING ERRCODE = 'P0002';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_row.location_id::text || ':' || v_row.field_key, 0));
  PERFORM public.location_require_visible(v_row.location_id);
  SELECT * INTO v_row FROM public.location_field_values WHERE id = p_id FOR UPDATE;
  IF v_row.state IS NULL OR v_row.state <> ALL (p_states) THEN
    RAISE EXCEPTION 'location field value % is already %', p_id, coalesce(v_row.state, 'deleted') USING ERRCODE = '55000';
  END IF;
  RETURN v_row;
END $$;

CREATE FUNCTION public.location_field_confirm(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.location_field_values := public.location_field_lock(p_id, p_actor, ARRAY['proposed']);
BEGIN
  PERFORM public.location_field_set_state(v.id, 'superseded', p_actor)
  FROM public.location_field_values v
  WHERE v.location_id = v_row.location_id AND v.field_key = v_row.field_key AND v.state = 'confirmed';
  PERFORM public.location_field_set_state(p_id, 'confirmed', p_actor);
  RETURN p_id;
END $$;

-- Confirm with another value. Returns the confirmed row: a new one, or p_id when the value is the same.
CREATE FUNCTION public.location_field_correct(p_id UUID, p_value JSONB, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.location_field_values := public.location_field_lock(p_id, p_actor, ARRAY['proposed', 'confirmed']);
  v_new public.location_field_values;
BEGIN
  IF v_row.value = p_value THEN
    IF v_row.state = 'proposed' THEN RETURN public.location_field_confirm(p_id, p_actor); END IF;
    RETURN p_id;
  END IF;

  IF v_row.state = 'proposed' THEN
    PERFORM public.location_field_set_state(p_id, 'rejected', p_actor);
  END IF;
  PERFORM public.location_field_set_state(v.id, 'superseded', p_actor)
  FROM public.location_field_values v
  WHERE v.location_id = v_row.location_id AND v.field_key = v_row.field_key AND v.state = 'confirmed';

  INSERT INTO public.location_field_values
    (location_id, field_key, value, state, source_kind, corrects_id, created_by, decided_by, decided_at)
  VALUES (v_row.location_id, v_row.field_key, p_value, 'confirmed', 'person', p_id, p_actor, p_actor, now())
  RETURNING * INTO v_new;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('location_field_values', 'INSERT', v_new.id, to_jsonb(v_new), p_actor);
  RETURN v_new.id;
END $$;

CREATE FUNCTION public.location_field_reject(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.location_field_lock(p_id, p_actor, ARRAY['proposed']);
  PERFORM public.location_field_set_state(p_id, 'rejected', p_actor);
  RETURN p_id;
END $$;

CREATE FUNCTION public.location_field_withdraw(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.location_field_lock(p_id, p_actor, ARRAY['confirmed']);
  PERFORM public.location_field_set_state(p_id, 'superseded', p_actor);
  RETURN p_id;
END $$;

-- A value typed by a person into a field without a confirmed one: confirmed at once. If the same value
-- is already waiting, that proposal is confirmed, so its source is kept. Other proposals keep waiting.
CREATE FUNCTION public.location_field_add(p_location_id UUID, p_field_key TEXT, p_value JSONB, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row     public.location_field_values;
  v_waiting UUID;
BEGIN
  PERFORM public.location_require_actor(p_actor);
  PERFORM pg_advisory_xact_lock(hashtextextended(p_location_id::text || ':' || p_field_key, 0));
  PERFORM public.location_require_visible(p_location_id);

  IF EXISTS (
    SELECT 1 FROM public.location_field_values v
    WHERE v.location_id = p_location_id AND v.field_key = p_field_key AND v.state = 'confirmed'
  ) THEN
    RAISE EXCEPTION 'field % of location % already has a confirmed value', p_field_key, p_location_id USING ERRCODE = '55000';
  END IF;

  SELECT v.id INTO v_waiting FROM public.location_field_values v
  WHERE v.location_id = p_location_id AND v.field_key = p_field_key AND v.state = 'proposed' AND v.value = p_value
  ORDER BY v.created_at, v.id LIMIT 1;
  IF v_waiting IS NOT NULL THEN
    RETURN public.location_field_confirm(v_waiting, p_actor);
  END IF;

  INSERT INTO public.location_field_values
    (location_id, field_key, value, state, source_kind, created_by, decided_by, decided_at)
  VALUES (p_location_id, p_field_key, p_value, 'confirmed', 'person', p_actor, p_actor, now())
  RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('location_field_values', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

-- ────────────────────────────────────────────────────────
-- 7. Functions: runs, as guide_fact_run_* (FA-A.15)
-- ────────────────────────────────────────────────────────
CREATE FUNCTION public.location_fact_run_start(p_location_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.location_fact_runs;
BEGIN
  PERFORM public.location_require_actor(p_actor);
  PERFORM public.location_require_visible(p_location_id);
  INSERT INTO public.location_fact_runs (location_id, started_by) VALUES (p_location_id, p_actor) RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('location_fact_runs', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

-- A running run ends, once: a second finish raises 55000.
CREATE FUNCTION public.location_fact_run_finish(
  p_id UUID, p_status TEXT, p_messages_found INTEGER, p_messages_read INTEGER,
  p_proposals_written INTEGER, p_proposals_dropped INTEGER,
  p_input_tokens BIGINT, p_output_tokens BIGINT, p_cost_micros BIGINT,
  p_model TEXT DEFAULT NULL, p_failure TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.location_fact_runs;
  v_new public.location_fact_runs;
BEGIN
  SELECT * INTO v_old FROM public.location_fact_runs WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'run % does not exist', p_id USING ERRCODE = 'P0002';
  END IF;
  IF v_old.status <> 'running' THEN
    RAISE EXCEPTION 'run % has already ended', p_id USING ERRCODE = '55000';
  END IF;
  UPDATE public.location_fact_runs SET
    status            = p_status,
    finished_at       = now(),
    model             = p_model,
    messages_found    = p_messages_found,
    messages_read     = p_messages_read,
    proposals_written = p_proposals_written,
    proposals_dropped = p_proposals_dropped,
    input_tokens      = p_input_tokens,
    output_tokens     = p_output_tokens,
    cost_micros       = p_cost_micros,
    failure           = p_failure
  WHERE id = p_id
  RETURNING * INTO v_new;
  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES ('location_fact_runs', 'UPDATE', p_id, to_jsonb(v_old), to_jsonb(v_new), v_old.started_by);
END $$;

-- ────────────────────────────────────────────────────────
-- 8. EXECUTE for the service role only (default privileges grant it to everyone)
-- ────────────────────────────────────────────────────────
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        'location_require_actor', 'location_require_visible', 'location_create', 'location_hide', 'location_guides_set',
        'location_field_propose', 'location_field_set_state', 'location_field_lock', 'location_field_confirm',
        'location_field_correct', 'location_field_reject', 'location_field_withdraw', 'location_field_add',
        'location_fact_run_start', 'location_fact_run_finish')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
