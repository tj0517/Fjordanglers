-- FA-A.10 — guide facts: one value per row with a state and a source, and the guide's price list.
--
-- Why: what FA knows about a guide is spread over `guides` columns, WhatsApp and memory, and nothing
-- says which of it a person has checked. Here every value is `proposed`, `confirmed` by a person or
-- `rejected`, with where it came from. Additive only: no existing table or column is touched, and no
-- deployed code reads these tables yet.
--
-- What:
--   1. guide_field_values — one row per proposed / decided value of one field of one guide. The list
--      of fields, their types and allowed values live in code (packages/db/src/shared/guides/fields.ts),
--      so the database checks only the key's shape.
--   2. guide_price_entries + guide_price_entry_prices — the price list ("Cennik"): an entry and its price for
--      each number of anglers. Integer minor units (×100 for every currency, the repo's convention)
--      plus an ISO currency. area_id has no foreign key until FA-A.12 creates the areas.
--   3. Eight functions, the only intended way to write: each changes the rows and writes their
--      `audit_log` rows in one transaction, so a value cannot change without a record of who did it.
--
-- A row is never edited after it was written, apart from its state: a correction is a new confirmed
-- row pointing at the old one (corrects_id), and the value it replaces becomes `superseded`.
--
-- Access: RLS on, no policy, and every privilege of anon / authenticated revoked (the baseline's
-- default privileges grant them ALL on a new table). Only the service role, through @fa/db behind
-- requireAdmin(). Functions are SECURITY INVOKER, search_path '', EXECUTE for service_role only.

-- ────────────────────────────────────────────────────────
-- 1. Field values
-- ────────────────────────────────────────────────────────
CREATE TABLE public.guide_field_values (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  guide_id      UUID        NOT NULL REFERENCES public.guides(id) ON DELETE CASCADE,
  field_key     TEXT        NOT NULL CHECK (field_key ~ '^[a-z][a-z0-9_]*$'),
  value         JSONB       NOT NULL CHECK (jsonb_typeof(value) <> 'null'),
  state         TEXT        NOT NULL CHECK (state IN ('proposed', 'confirmed', 'superseded', 'rejected')),
  source_kind   TEXT        NOT NULL CHECK (source_kind IN ('old_column', 'conversation', 'person')),
  source_ref    TEXT,
  source_quote  TEXT,
  corrects_id   UUID        REFERENCES public.guide_field_values(id) ON DELETE SET NULL,
  created_by    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at    TIMESTAMPTZ,
  superseded_at TIMESTAMPTZ,
  CONSTRAINT guide_field_values_source_named
    CHECK (source_kind = 'person' OR btrim(coalesce(source_ref, '')) <> ''),
  CONSTRAINT guide_field_values_decided_shape
    CHECK ((state = 'proposed') = (decided_at IS NULL)),
  CONSTRAINT guide_field_values_superseded_shape
    CHECK ((state = 'superseded') = (superseded_at IS NOT NULL))
);

CREATE UNIQUE INDEX guide_field_values_one_confirmed
  ON public.guide_field_values (guide_id, field_key) WHERE state = 'confirmed';
CREATE INDEX guide_field_values_guide_field_idx
  ON public.guide_field_values (guide_id, field_key);
CREATE INDEX guide_field_values_corrects_idx
  ON public.guide_field_values (corrects_id) WHERE corrects_id IS NOT NULL;

ALTER TABLE public.guide_field_values ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_field_values FROM anon, authenticated;

COMMENT ON TABLE public.guide_field_values IS
  'Facts about a guide (FA-A.10): one row per value of one field, with its state and source. At most one confirmed value per guide and field; replaced ones stay as superseded. Field list: packages/db/src/shared/guides/fields.ts. Server-only: RLS on, no policy; written by the guide_field_* functions.';
COMMENT ON COLUMN public.guide_field_values.source_ref IS
  'Where the value came from: the column for old_column (guides.city), the message for conversation. Required unless a person typed it.';
COMMENT ON COLUMN public.guide_field_values.corrects_id IS
  'The proposed or confirmed row a person replaced with this value.';
COMMENT ON COLUMN public.guide_field_values.decided_by IS
  'Who confirmed or rejected the value. Kept when the value is later superseded; NULL only if that account was deleted (audit_log keeps the id).';

-- ────────────────────────────────────────────────────────
-- 2. Price list
-- ────────────────────────────────────────────────────────
CREATE TABLE public.guide_price_entries (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  guide_id      UUID        NOT NULL REFERENCES public.guides(id) ON DELETE CASCADE,
  name          TEXT        NOT NULL CHECK (btrim(name) <> ''),
  area_id       UUID,
  currency      CHAR(3)     NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  valid_from    DATE,
  valid_to      DATE,
  state         TEXT        NOT NULL CHECK (state IN ('proposed', 'confirmed', 'superseded', 'rejected')),
  source_kind   TEXT        NOT NULL CHECK (source_kind IN ('old_column', 'conversation', 'person')),
  source_ref    TEXT,
  source_quote  TEXT,
  corrects_id   UUID        REFERENCES public.guide_price_entries(id) ON DELETE SET NULL,
  created_by    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at    TIMESTAMPTZ,
  superseded_at TIMESTAMPTZ,
  CONSTRAINT guide_price_entries_valid_range
    CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT guide_price_entries_source_named
    CHECK (source_kind = 'person' OR btrim(coalesce(source_ref, '')) <> ''),
  CONSTRAINT guide_price_entries_decided_shape
    CHECK ((state = 'proposed') = (decided_at IS NULL)),
  CONSTRAINT guide_price_entries_superseded_shape
    CHECK ((state = 'superseded') = (superseded_at IS NOT NULL))
);

CREATE INDEX guide_price_entries_guide_idx ON public.guide_price_entries (guide_id);
CREATE INDEX guide_price_entries_corrects_idx
  ON public.guide_price_entries (corrects_id) WHERE corrects_id IS NOT NULL;

ALTER TABLE public.guide_price_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_price_entries FROM anon, authenticated;

COMMENT ON TABLE public.guide_price_entries IS
  'Price list ("Cennik") of a guide (FA-A.10): one entry, e.g. "Full day", with its prices in guide_price_entry_prices. Same states and sources as guide_field_values. Server-only: RLS on, no policy; written by the guide_price_entry_* functions.';
COMMENT ON COLUMN public.guide_price_entries.area_id IS
  'Area the entry is for; NULL = everywhere. No foreign key yet: FA-A.12 creates the areas and adds it.';

CREATE TABLE public.guide_price_entry_prices (
  entry_id    UUID    NOT NULL REFERENCES public.guide_price_entries(id) ON DELETE CASCADE,
  anglers     INTEGER NOT NULL CHECK (anglers >= 1),
  price_cents BIGINT  NOT NULL CHECK (price_cents > 0),
  PRIMARY KEY (entry_id, anglers)
);

ALTER TABLE public.guide_price_entry_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_price_entry_prices FROM anon, authenticated;

COMMENT ON TABLE public.guide_price_entry_prices IS
  'Price of a price-list entry for one number of anglers (the whole group, not per person), in integer minor units of the entry''s currency. FA deducts 10% from it and adds 20% to it (packages/db/src/shared/guides/price.ts). Server-only: RLS on, no policy.';

-- ────────────────────────────────────────────────────────
-- 3. Field values: propose, confirm, correct, reject
-- ────────────────────────────────────────────────────────

-- NULL = nothing written, the value is already known: waiting or confirmed; or turned down / replaced
-- before and this is the same source again. An old column counts as turned down whatever the
-- source was, so running the seed again never brings a decided value back.
CREATE FUNCTION public.guide_field_propose(
  p_guide_id UUID, p_field_key TEXT, p_value JSONB, p_source_kind TEXT,
  p_source_ref TEXT DEFAULT NULL, p_source_quote TEXT DEFAULT NULL, p_actor UUID DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_field_values;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':' || p_field_key, 0));

  IF EXISTS (
    SELECT 1 FROM public.guide_field_values v
    WHERE v.guide_id = p_guide_id AND v.field_key = p_field_key AND v.value = p_value
      AND (v.state IN ('proposed', 'confirmed')
           OR p_source_kind = 'old_column'
           OR (v.source_kind = p_source_kind AND v.source_ref = p_source_ref))
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.guide_field_values
    (guide_id, field_key, value, state, source_kind, source_ref, source_quote, created_by)
  VALUES (p_guide_id, p_field_key, p_value, 'proposed', p_source_kind, p_source_ref, p_source_quote, p_actor)
  RETURNING * INTO v_row;

  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('guide_field_values', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

-- Moves one value to a new state and records it. Internal step of the functions below.
CREATE FUNCTION public.guide_field_set_state(p_id UUID, p_state TEXT, p_actor UUID)
RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.guide_field_values;
  v_new public.guide_field_values;
BEGIN
  SELECT * INTO STRICT v_old FROM public.guide_field_values WHERE id = p_id FOR UPDATE;
  UPDATE public.guide_field_values SET
    state         = p_state,
    decided_by    = CASE WHEN p_state = 'superseded' THEN decided_by ELSE p_actor END,
    decided_at    = CASE WHEN p_state = 'superseded' THEN decided_at ELSE now() END,
    superseded_at = CASE WHEN p_state = 'superseded' THEN now() END
  WHERE id = p_id
  RETURNING * INTO v_new;

  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES ('guide_field_values', 'UPDATE', p_id, to_jsonb(v_old), to_jsonb(v_new), p_actor);
END $$;

-- The row a person is deciding about, with its field locked against a second decision.
CREATE FUNCTION public.guide_field_lock(p_id UUID, p_actor UUID, p_states TEXT[])
RETURNS public.guide_field_values
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_field_values;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_row FROM public.guide_field_values WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'guide field value % does not exist', p_id USING ERRCODE = 'P0002';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_row.guide_id::text || ':' || v_row.field_key, 0));
  SELECT * INTO v_row FROM public.guide_field_values WHERE id = p_id FOR UPDATE;
  IF v_row.state IS NULL OR v_row.state <> ALL (p_states) THEN
    RAISE EXCEPTION 'guide field value % is already %', p_id, coalesce(v_row.state, 'deleted') USING ERRCODE = '55000';
  END IF;
  RETURN v_row;
END $$;

CREATE FUNCTION public.guide_field_confirm(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_field_values := public.guide_field_lock(p_id, p_actor, ARRAY['proposed']);
BEGIN
  PERFORM public.guide_field_set_state(v.id, 'superseded', p_actor)
  FROM public.guide_field_values v
  WHERE v.guide_id = v_row.guide_id AND v.field_key = v_row.field_key AND v.state = 'confirmed';
  PERFORM public.guide_field_set_state(p_id, 'confirmed', p_actor);
  RETURN p_id;
END $$;

-- Confirm with another value. Returns the confirmed row: a new one, or p_id when the value is the same.
CREATE FUNCTION public.guide_field_correct(p_id UUID, p_value JSONB, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_field_values := public.guide_field_lock(p_id, p_actor, ARRAY['proposed', 'confirmed']);
  v_new public.guide_field_values;
BEGIN
  IF v_row.value = p_value THEN
    IF v_row.state = 'proposed' THEN RETURN public.guide_field_confirm(p_id, p_actor); END IF;
    RETURN p_id;
  END IF;

  IF v_row.state = 'proposed' THEN
    PERFORM public.guide_field_set_state(p_id, 'rejected', p_actor);
  END IF;
  PERFORM public.guide_field_set_state(v.id, 'superseded', p_actor)
  FROM public.guide_field_values v
  WHERE v.guide_id = v_row.guide_id AND v.field_key = v_row.field_key AND v.state = 'confirmed';

  INSERT INTO public.guide_field_values
    (guide_id, field_key, value, state, source_kind, corrects_id, created_by, decided_by, decided_at)
  VALUES (v_row.guide_id, v_row.field_key, p_value, 'confirmed', 'person', p_id, p_actor, p_actor, now())
  RETURNING * INTO v_new;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('guide_field_values', 'INSERT', v_new.id, to_jsonb(v_new), p_actor);
  RETURN v_new.id;
END $$;

CREATE FUNCTION public.guide_field_reject(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.guide_field_lock(p_id, p_actor, ARRAY['proposed']);
  PERFORM public.guide_field_set_state(p_id, 'rejected', p_actor);
  RETURN p_id;
END $$;

-- ────────────────────────────────────────────────────────
-- 4. Price list: propose, confirm, correct, reject
-- ────────────────────────────────────────────────────────

-- {"2": 110000, "3": 120000} — number of anglers → minor units; also how an entry's prices look in audit_log.
CREATE FUNCTION public.guide_price_entry_prices_json(p_entry_id UUID) RETURNS JSONB
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_object_agg(p.anglers::text, p.price_cents)
  FROM public.guide_price_entry_prices p WHERE p.entry_id = p_entry_id
$$;

-- Writes an entry with its prices and the audit row. Internal step of propose and correct.
CREATE FUNCTION public.guide_price_entry_insert(p_entry public.guide_price_entries, p_prices JSONB, p_actor UUID)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF jsonb_typeof(p_prices) IS DISTINCT FROM 'object' OR p_prices = '{}'::jsonb THEN
    RAISE EXCEPTION 'a price-list entry needs a price for at least one number of anglers' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.guide_price_entries SELECT (p_entry).*;
  INSERT INTO public.guide_price_entry_prices (entry_id, anglers, price_cents)
  SELECT p_entry.id, k::integer, v::bigint FROM jsonb_each_text(p_prices) AS t(k, v);
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('guide_price_entries', 'INSERT', p_entry.id,
          to_jsonb(p_entry) || jsonb_build_object('prices', public.guide_price_entry_prices_json(p_entry.id)), p_actor);
  RETURN p_entry.id;
END $$;

-- NULL = already known, by the same rule as guide_field_propose. "Same" = every part of the entry equal.
CREATE FUNCTION public.guide_price_entry_propose(
  p_guide_id UUID, p_name TEXT, p_currency TEXT, p_prices JSONB, p_source_kind TEXT,
  p_source_ref TEXT DEFAULT NULL, p_source_quote TEXT DEFAULT NULL,
  p_area_id UUID DEFAULT NULL, p_valid_from DATE DEFAULT NULL, p_valid_to DATE DEFAULT NULL,
  p_actor UUID DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_price_entries;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':price-list', 0));

  IF EXISTS (
    SELECT 1 FROM public.guide_price_entries e
    WHERE e.guide_id = p_guide_id AND e.name = p_name AND e.currency = p_currency
      AND e.area_id    IS NOT DISTINCT FROM p_area_id
      AND e.valid_from IS NOT DISTINCT FROM p_valid_from
      AND e.valid_to   IS NOT DISTINCT FROM p_valid_to
      AND public.guide_price_entry_prices_json(e.id) = p_prices
      AND (e.state IN ('proposed', 'confirmed')
           OR p_source_kind = 'old_column'
           OR (e.source_kind = p_source_kind AND e.source_ref = p_source_ref))
  ) THEN
    RETURN NULL;
  END IF;

  v_row.id := gen_random_uuid();
  v_row.guide_id := p_guide_id;
  v_row.name := p_name;
  v_row.area_id := p_area_id;
  v_row.currency := p_currency;
  v_row.valid_from := p_valid_from;
  v_row.valid_to := p_valid_to;
  v_row.state := 'proposed';
  v_row.source_kind := p_source_kind;
  v_row.source_ref := p_source_ref;
  v_row.source_quote := p_source_quote;
  v_row.created_by := p_actor;
  v_row.created_at := now();
  RETURN public.guide_price_entry_insert(v_row, p_prices, p_actor);
END $$;

CREATE FUNCTION public.guide_price_entry_set_state(p_id UUID, p_state TEXT, p_actor UUID)
RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.guide_price_entries;
  v_new public.guide_price_entries;
BEGIN
  SELECT * INTO STRICT v_old FROM public.guide_price_entries WHERE id = p_id FOR UPDATE;
  UPDATE public.guide_price_entries SET
    state         = p_state,
    decided_by    = CASE WHEN p_state = 'superseded' THEN decided_by ELSE p_actor END,
    decided_at    = CASE WHEN p_state = 'superseded' THEN decided_at ELSE now() END,
    superseded_at = CASE WHEN p_state = 'superseded' THEN now() END
  WHERE id = p_id
  RETURNING * INTO v_new;

  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES ('guide_price_entries', 'UPDATE', p_id, to_jsonb(v_old), to_jsonb(v_new), p_actor);
END $$;

CREATE FUNCTION public.guide_price_entry_lock(p_id UUID, p_actor UUID, p_states TEXT[])
RETURNS public.guide_price_entries
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_price_entries;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_row FROM public.guide_price_entries WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'price-list entry % does not exist', p_id USING ERRCODE = 'P0002';
  END IF;
  IF v_row.state <> ALL (p_states) THEN
    RAISE EXCEPTION 'price-list entry % is already %', p_id, v_row.state USING ERRCODE = '55000';
  END IF;
  RETURN v_row;
END $$;

CREATE FUNCTION public.guide_price_entry_confirm(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.guide_price_entry_lock(p_id, p_actor, ARRAY['proposed']);
  PERFORM public.guide_price_entry_set_state(p_id, 'confirmed', p_actor);
  RETURN p_id;
END $$;

-- Confirm with other content: the whole entry as it should be, prices included (adding a number of
-- anglers is a correction too). The old entry becomes superseded, or rejected if it was a proposal.
CREATE FUNCTION public.guide_price_entry_correct(
  p_id UUID, p_name TEXT, p_currency TEXT, p_prices JSONB, p_actor UUID,
  p_area_id UUID DEFAULT NULL, p_valid_from DATE DEFAULT NULL, p_valid_to DATE DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.guide_price_entries := public.guide_price_entry_lock(p_id, p_actor, ARRAY['proposed', 'confirmed']);
  v_new public.guide_price_entries;
BEGIN
  IF v_old.name = p_name AND v_old.currency = p_currency
     AND v_old.area_id    IS NOT DISTINCT FROM p_area_id
     AND v_old.valid_from IS NOT DISTINCT FROM p_valid_from
     AND v_old.valid_to   IS NOT DISTINCT FROM p_valid_to
     AND public.guide_price_entry_prices_json(p_id) = p_prices THEN
    IF v_old.state = 'proposed' THEN RETURN public.guide_price_entry_confirm(p_id, p_actor); END IF;
    RETURN p_id;
  END IF;

  PERFORM public.guide_price_entry_set_state(
    p_id, CASE WHEN v_old.state = 'proposed' THEN 'rejected' ELSE 'superseded' END, p_actor);

  v_new.id := gen_random_uuid();
  v_new.guide_id := v_old.guide_id;
  v_new.name := p_name;
  v_new.area_id := p_area_id;
  v_new.currency := p_currency;
  v_new.valid_from := p_valid_from;
  v_new.valid_to := p_valid_to;
  v_new.state := 'confirmed';
  v_new.source_kind := 'person';
  v_new.corrects_id := p_id;
  v_new.created_by := p_actor;
  v_new.created_at := now();
  v_new.decided_by := p_actor;
  v_new.decided_at := now();
  RETURN public.guide_price_entry_insert(v_new, p_prices, p_actor);
END $$;

CREATE FUNCTION public.guide_price_entry_reject(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.guide_price_entry_lock(p_id, p_actor, ARRAY['proposed']);
  PERFORM public.guide_price_entry_set_state(p_id, 'rejected', p_actor);
  RETURN p_id;
END $$;

-- ────────────────────────────────────────────────────────
-- 5. EXECUTE for the service role only (default privileges grant it to everyone)
-- ────────────────────────────────────────────────────────
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        'guide_field_propose', 'guide_field_set_state', 'guide_field_lock', 'guide_field_confirm',
        'guide_field_correct', 'guide_field_reject',
        'guide_price_entry_prices_json', 'guide_price_entry_insert', 'guide_price_entry_propose',
        'guide_price_entry_set_state', 'guide_price_entry_lock', 'guide_price_entry_confirm',
        'guide_price_entry_correct', 'guide_price_entry_reject')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
