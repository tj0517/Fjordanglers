-- FA-A.11 — what the Guides screen needs on top of FA-A.10: withdraw, a value typed by a person, and
-- one answer when two confirmed prices say the same thing.
--
-- Why: a confirmed value could be corrected but not taken back, a value for an empty field needed two
-- calls (propose, confirm), and nothing stopped two confirmed "Full day" prices valid on the same day.
-- tj, 2026-12-19: on a clash the person chooses at once, replace the old one or keep both with dates
-- that do not overlap.
--
-- What:
--   1. guide_price_entries_no_clash — at most one confirmed entry per guide, name (ignoring case and
--      outer spaces), area (none = none) and day. A constraint, so it also holds for FA-A.10's
--      functions and for two people at once. btree_gist is what lets it compare ids and texts.
--   2. guide_field_add, guide_field_withdraw, guide_price_entry_withdraw.
--   3. guide_price_entry_save — add, confirm or correct an entry, and in the same transaction replace
--      or re-date the confirmed entries it clashes with.
--
-- A withdrawn row becomes `superseded` with no successor: out of the current data, kept as history,
-- and known to guide_field_propose, so the old-column seed does not bring it back. Who withdrew it is
-- in audit_log (decided_by stays the person who confirmed it).
--
-- Additive only. Same pattern as FA-A.10: audit_log rows in the same transaction, the person required,
-- SECURITY INVOKER, search_path '', EXECUTE for service_role only.

-- ────────────────────────────────────────────────────────
-- 1. No two confirmed prices for the same thing on the same day
-- ────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

-- Deferrable only for guide_price_entry_save, which moves several entries and is checked at its end.
ALTER TABLE public.guide_price_entries
  ADD CONSTRAINT guide_price_entries_no_clash EXCLUDE USING gist (
    guide_id WITH =,
    lower(btrim(name)) WITH =,
    coalesce(area_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =,
    daterange(valid_from, valid_to, '[]') WITH &&
  ) WHERE (state = 'confirmed') DEFERRABLE INITIALLY IMMEDIATE;

-- ────────────────────────────────────────────────────────
-- 2. Type in a field value, withdraw a value or an entry
-- ────────────────────────────────────────────────────────

-- A value typed by a person into a field without a confirmed one: confirmed at once. If the same value
-- is already waiting, that proposal is confirmed, so its source is kept. Other proposals keep waiting.
CREATE FUNCTION public.guide_field_add(p_guide_id UUID, p_field_key TEXT, p_value JSONB, p_actor UUID)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_field_values;
  v_waiting UUID;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':' || p_field_key, 0));

  IF EXISTS (
    SELECT 1 FROM public.guide_field_values v
    WHERE v.guide_id = p_guide_id AND v.field_key = p_field_key AND v.state = 'confirmed'
  ) THEN
    RAISE EXCEPTION 'field % of guide % already has a confirmed value', p_field_key, p_guide_id USING ERRCODE = '55000';
  END IF;

  SELECT v.id INTO v_waiting FROM public.guide_field_values v
  WHERE v.guide_id = p_guide_id AND v.field_key = p_field_key AND v.state = 'proposed' AND v.value = p_value
  ORDER BY v.created_at, v.id LIMIT 1;
  IF v_waiting IS NOT NULL THEN
    RETURN public.guide_field_confirm(v_waiting, p_actor);
  END IF;

  INSERT INTO public.guide_field_values
    (guide_id, field_key, value, state, source_kind, created_by, decided_by, decided_at)
  VALUES (p_guide_id, p_field_key, p_value, 'confirmed', 'person', p_actor, p_actor, now())
  RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('guide_field_values', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

CREATE FUNCTION public.guide_field_withdraw(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.guide_field_lock(p_id, p_actor, ARRAY['confirmed']);
  PERFORM public.guide_field_set_state(p_id, 'superseded', p_actor);
  RETURN p_id;
END $$;

CREATE FUNCTION public.guide_price_entry_withdraw(p_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.guide_price_entry_lock(p_id, p_actor, ARRAY['confirmed']);
  PERFORM public.guide_price_entry_set_state(p_id, 'superseded', p_actor);
  RETURN p_id;
END $$;

-- ────────────────────────────────────────────────────────
-- 3. Save an entry, with the answer to a clash
-- ────────────────────────────────────────────────────────

-- p_id NULL: a new entry typed by a person. p_id without p_name: confirm it as it is. Otherwise
-- correct it to the content given. p_replace: confirmed entries that go to history. p_redate:
-- confirmed entries that stay, with new dates: [{"id", "valid_from", "valid_to"}].
-- Raises 23P01 and changes nothing if two confirmed entries would still clash.
CREATE FUNCTION public.guide_price_entry_save(
  p_guide_id UUID, p_actor UUID, p_id UUID DEFAULT NULL,
  p_name TEXT DEFAULT NULL, p_currency TEXT DEFAULT NULL, p_prices JSONB DEFAULT NULL,
  p_area_id UUID DEFAULT NULL, p_valid_from DATE DEFAULT NULL, p_valid_to DATE DEFAULT NULL,
  p_replace UUID[] DEFAULT '{}', p_redate JSONB DEFAULT '[]'
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_other  RECORD;
  v_entry  public.guide_price_entries;
  v_new    public.guide_price_entries;
  v_result UUID;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':price-list', 0));
  SET CONSTRAINTS public.guide_price_entries_no_clash DEFERRED;

  FOR v_other IN
    SELECT r.id, false AS keep, NULL::date AS valid_from, NULL::date AS valid_to FROM unnest(p_replace) AS r(id)
    UNION ALL
    SELECT d.id, true, d.valid_from, d.valid_to
    FROM jsonb_to_recordset(p_redate) AS d(id UUID, valid_from DATE, valid_to DATE)
  LOOP
    v_entry := public.guide_price_entry_lock(v_other.id, p_actor, ARRAY['confirmed']);
    IF v_entry.guide_id <> p_guide_id THEN
      RAISE EXCEPTION 'price-list entry % is not of guide %', v_other.id, p_guide_id USING ERRCODE = 'P0002';
    END IF;
    IF v_other.keep THEN
      PERFORM public.guide_price_entry_correct(
        v_entry.id, v_entry.name, v_entry.currency, public.guide_price_entry_prices_json(v_entry.id), p_actor,
        v_entry.area_id, v_other.valid_from, v_other.valid_to);
    ELSE
      PERFORM public.guide_price_entry_set_state(v_entry.id, 'superseded', p_actor);
    END IF;
  END LOOP;

  IF p_id IS NULL THEN
    v_new.id := gen_random_uuid();
    v_new.guide_id := p_guide_id;
    v_new.name := p_name;
    v_new.area_id := p_area_id;
    v_new.currency := p_currency;
    v_new.valid_from := p_valid_from;
    v_new.valid_to := p_valid_to;
    v_new.state := 'confirmed';
    v_new.source_kind := 'person';
    v_new.created_by := p_actor;
    v_new.created_at := now();
    v_new.decided_by := p_actor;
    v_new.decided_at := now();
    v_result := public.guide_price_entry_insert(v_new, p_prices, p_actor);
  ELSE
    v_entry := public.guide_price_entry_lock(p_id, p_actor, ARRAY['proposed', 'confirmed']);
    IF v_entry.guide_id <> p_guide_id THEN
      RAISE EXCEPTION 'price-list entry % is not of guide %', p_id, p_guide_id USING ERRCODE = 'P0002';
    END IF;
    IF p_name IS NULL THEN
      v_result := public.guide_price_entry_confirm(p_id, p_actor);
    ELSE
      v_result := public.guide_price_entry_correct(
        p_id, p_name, p_currency, p_prices, p_actor, p_area_id, p_valid_from, p_valid_to);
    END IF;
  END IF;

  SET CONSTRAINTS public.guide_price_entries_no_clash IMMEDIATE;
  RETURN v_result;
END $$;

-- ────────────────────────────────────────────────────────
-- 4. EXECUTE for the service role only (default privileges grant it to everyone)
-- ────────────────────────────────────────────────────────
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('guide_field_add', 'guide_field_withdraw', 'guide_price_entry_withdraw', 'guide_price_entry_save')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
