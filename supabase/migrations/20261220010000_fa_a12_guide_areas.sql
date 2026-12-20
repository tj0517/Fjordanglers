-- FA-A.12 — the areas where a guide works, and price-list entries pinned to one of them.
--
-- Why: a guide's price can depend on where the day is ("Lake Taupō" costs more than "Tongariro").
-- FA draws the area on a map and names it; the name is what the inquiry agent will later use as the
-- name of the region. guide_price_entries.area_id has existed since FA-A.10 without a target.
--
-- What:
--   1. guide_areas — name and shape (one or more polygons) of an area of one guide. A drawn area is in
--      force at once: no proposals here. Deleting one only marks it (deleted_at), so price entries in
--      the history still know which area they were for; its name is free again.
--   2. guide_price_entries.area_id gets its foreign key, together with guide_id: an entry cannot point
--      at another guide's area. A trigger adds what a foreign key cannot say: a waiting or confirmed
--      entry is never pinned to a deleted area, whichever function writes it.
--   3. guide_area_create, _rename, _reshape, _delete. Delete also settles the prices pinned to the area,
--      in the same transaction and under the price-list lock of guide_price_entry_save.
--   4. guide_price_entry_propose refuses a deleted or foreign area before its "already known" answer.
--
-- Additive: deployed code does not read the new table, and no entry has an area yet (read on production
-- 2026-12-20: 0 entries). Same pattern as FA-A.10: audit_log rows in the same transaction, the person
-- required, SECURITY INVOKER, search_path '', RLS without policies, EXECUTE for service_role only.

-- ────────────────────────────────────────────────────────
-- 1. Areas
-- ────────────────────────────────────────────────────────
CREATE TABLE public.guide_areas (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  guide_id   UUID        NOT NULL REFERENCES public.guides(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL,
  shape      public.geometry(MultiPolygon, 4326) NOT NULL,
  version    INTEGER     NOT NULL DEFAULT 1,
  created_by UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_by UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  -- The target of the foreign key below: an area together with its guide.
  CONSTRAINT guide_areas_guide_id_id_key UNIQUE (guide_id, id),
  CONSTRAINT guide_areas_name_shape
    CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 100),
  CONSTRAINT guide_areas_shape_not_empty
    CHECK (NOT public.ST_IsEmpty(shape)),
  CONSTRAINT guide_areas_shape_valid
    CHECK (public.ST_IsValid(shape)),
  CONSTRAINT guide_areas_shape_in_world
    CHECK (public.ST_XMin(shape::public.box3d) >= -180 AND public.ST_XMax(shape::public.box3d) <= 180
       AND public.ST_YMin(shape::public.box3d) >= -90  AND public.ST_YMax(shape::public.box3d) <= 90),
  CONSTRAINT guide_areas_shape_size
    CHECK (public.ST_NPoints(shape) <= 2000)
);

CREATE UNIQUE INDEX guide_areas_one_name
  ON public.guide_areas (guide_id, lower(btrim(name))) WHERE deleted_at IS NULL;

ALTER TABLE public.guide_areas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_areas FROM anon, authenticated;

COMMENT ON TABLE public.guide_areas IS
  'Areas where a guide works (FA-A.12), drawn on a map by FA staff. Price-list entries can be pinned to one. Deleted areas stay with deleted_at set, so old entries keep their area. Server-only: RLS on, no policy; written by the guide_area_* functions.';
COMMENT ON COLUMN public.guide_areas.name IS
  'Name of the region as the inquiry agent will use it. Unique among the guide''s current areas, ignoring case.';
COMMENT ON COLUMN public.guide_areas.shape IS
  'One or more separate polygons under one name, WGS 84.';
COMMENT ON COLUMN public.guide_areas.version IS
  'Goes up with every change. A change names the version the person was looking at and is refused if it is no longer the current one.';

-- ────────────────────────────────────────────────────────
-- 2. Price-list entries point at an area of the same guide, and a current entry at one that exists
-- ────────────────────────────────────────────────────────

-- MATCH SIMPLE: an entry without an area is not checked. NO ACTION: an area with history is marked as
-- deleted, never removed; removing the guide removes both.
ALTER TABLE public.guide_price_entries
  ADD CONSTRAINT guide_price_entries_area_fkey
  FOREIGN KEY (guide_id, area_id) REFERENCES public.guide_areas (guide_id, id) ON DELETE NO ACTION;

CREATE INDEX guide_price_entries_area_idx
  ON public.guide_price_entries (area_id) WHERE area_id IS NOT NULL;

COMMENT ON COLUMN public.guide_price_entries.area_id IS
  'Area of the same guide the entry is for; NULL = all areas. An entry in the history may point at a deleted area, a waiting or confirmed one never does.';

-- FOR SHARE holds the area until the caller commits, so nobody deletes it in between.
CREATE FUNCTION public.guide_area_require_current(p_guide_id UUID, p_area_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.guide_areas a
  WHERE a.id = p_area_id AND a.guide_id = p_guide_id AND a.deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'guide % has no area %', p_guide_id, p_area_id USING ERRCODE = 'P0002';
  END IF;
END $$;

CREATE FUNCTION public.guide_price_entry_check_area() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.guide_area_require_current(NEW.guide_id, NEW.area_id);
  RETURN NEW;
END $$;

CREATE TRIGGER guide_price_entries_current_area
  BEFORE INSERT OR UPDATE OF guide_id, area_id, state ON public.guide_price_entries
  FOR EACH ROW WHEN (NEW.area_id IS NOT NULL AND NEW.state IN ('proposed', 'confirmed'))
  EXECUTE FUNCTION public.guide_price_entry_check_area();

-- As in FA-A.10, plus the first check: without it a deleted area could get the answer "already known".
CREATE OR REPLACE FUNCTION public.guide_price_entry_propose(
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
  IF p_area_id IS NOT NULL THEN
    PERFORM public.guide_area_require_current(p_guide_id, p_area_id);
  END IF;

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

-- ────────────────────────────────────────────────────────
-- 3. Create, rename, reshape, delete
-- ────────────────────────────────────────────────────────

-- p_shape: a GeoJSON MultiPolygon. Any other type is refused by the column's type.
CREATE FUNCTION public.guide_area_create(p_guide_id UUID, p_name TEXT, p_shape JSONB, p_actor UUID)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_areas;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.guide_areas (guide_id, name, shape, created_by, updated_by)
  VALUES (p_guide_id, btrim(p_name), public.ST_GeomFromGeoJSON(p_shape), p_actor, p_actor)
  RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('guide_areas', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

-- The area a person is changing, locked: theirs to change only if it is still as they saw it.
CREATE FUNCTION public.guide_area_lock(p_guide_id UUID, p_id UUID, p_version INTEGER, p_actor UUID)
RETURNS public.guide_areas
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_areas;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_row FROM public.guide_areas a
  WHERE a.id = p_id AND a.guide_id = p_guide_id AND a.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'guide % has no area %', p_guide_id, p_id USING ERRCODE = 'P0002';
  END IF;
  IF v_row.version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION 'area % was changed meanwhile', p_id USING ERRCODE = '55000';
  END IF;
  RETURN v_row;
END $$;

-- Writes the changed area and its audit row. Internal step of the three functions below.
CREATE FUNCTION public.guide_area_write(p_old public.guide_areas, p_new public.guide_areas, p_actor UUID)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_areas;
BEGIN
  UPDATE public.guide_areas SET
    name       = p_new.name,
    shape      = p_new.shape,
    deleted_by = p_new.deleted_by,
    deleted_at = p_new.deleted_at,
    version    = p_old.version + 1,
    updated_by = p_actor,
    updated_at = now()
  WHERE id = p_old.id
  RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES ('guide_areas', 'UPDATE', v_row.id, to_jsonb(p_old), to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

CREATE FUNCTION public.guide_area_rename(p_guide_id UUID, p_id UUID, p_version INTEGER, p_name TEXT, p_actor UUID)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.guide_areas := public.guide_area_lock(p_guide_id, p_id, p_version, p_actor);
  v_new public.guide_areas := v_old;
BEGIN
  v_new.name := btrim(p_name);
  RETURN public.guide_area_write(v_old, v_new, p_actor);
END $$;

CREATE FUNCTION public.guide_area_reshape(p_guide_id UUID, p_id UUID, p_version INTEGER, p_shape JSONB, p_actor UUID)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.guide_areas := public.guide_area_lock(p_guide_id, p_id, p_version, p_actor);
  v_new public.guide_areas := v_old;
BEGIN
  v_new.shape := public.ST_GeomFromGeoJSON(p_shape);
  RETURN public.guide_area_write(v_old, v_new, p_actor);
END $$;

-- p_pinned: the waiting and confirmed entries pinned to the area that the person was shown.
-- p_choice, one for all of them: 'all_areas' = they stay valid, without an area; 'history' = confirmed
-- ones become superseded, waiting ones rejected. Raises 55006 if entries are pinned and there is no
-- choice, 55000 if they are not the ones the person saw.
--
-- A moved confirmed entry is a new row (corrects_id), as with every correction: the old one keeps its area.
-- A waiting one keeps its row, source included, and only loses the area.
--
-- With 'all_areas' a moved entry can clash with one already valid for all areas. p_replace: confirmed
-- entries, moved or already there, that go to history. p_redate: those that stay, with new dates:
-- [{"id", "valid_from", "valid_to"}]. Raises 23P01 if two entries would still clash. Every refusal
-- leaves the area and its entries as they were.
CREATE FUNCTION public.guide_area_delete(
  p_guide_id UUID, p_id UUID, p_version INTEGER, p_actor UUID,
  p_pinned UUID[] DEFAULT '{}', p_choice TEXT DEFAULT NULL,
  p_replace UUID[] DEFAULT '{}', p_redate JSONB DEFAULT '[]'
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old    public.guide_areas;
  v_new    public.guide_areas;
  v_pinned UUID[];
  v_before public.guide_price_entries;
  v_entry  public.guide_price_entries;
  v_answer RECORD;
BEGIN
  IF p_choice IS NOT NULL AND p_choice NOT IN ('all_areas', 'history') THEN
    RAISE EXCEPTION 'unknown choice %', p_choice USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':price-list', 0));
  v_old := public.guide_area_lock(p_guide_id, p_id, p_version, p_actor);

  SELECT coalesce(array_agg(e.id ORDER BY e.id), '{}') INTO v_pinned
  FROM public.guide_price_entries e
  WHERE e.guide_id = p_guide_id AND e.area_id = p_id AND e.state IN ('proposed', 'confirmed');
  IF v_pinned <> '{}' AND p_choice IS NULL THEN
    RAISE EXCEPTION 'prices are pinned to area %: say what happens to them', p_id USING ERRCODE = '55006';
  END IF;
  IF v_pinned <> (SELECT coalesce(array_agg(DISTINCT s.id ORDER BY s.id), '{}') FROM unnest(p_pinned) AS s(id)) THEN
    RAISE EXCEPTION 'the prices pinned to area % changed meanwhile', p_id USING ERRCODE = '55000';
  END IF;

  SET CONSTRAINTS public.guide_price_entries_no_clash DEFERRED;

  -- The answer to a clash, entry by entry.
  FOR v_answer IN
    SELECT r.id, false AS keep, NULL::date AS valid_from, NULL::date AS valid_to FROM unnest(p_replace) AS r(id)
    UNION ALL
    SELECT d.id, true, d.valid_from, d.valid_to
    FROM jsonb_to_recordset(p_redate) AS d(id UUID, valid_from DATE, valid_to DATE)
  LOOP
    IF p_choice IS DISTINCT FROM 'all_areas' THEN
      RAISE EXCEPTION 'only prices that move to all areas can clash' USING ERRCODE = '22023';
    END IF;
    v_entry := public.guide_price_entry_lock(v_answer.id, p_actor, ARRAY['confirmed']);
    IF v_entry.guide_id <> p_guide_id OR (v_entry.area_id IS NOT NULL AND v_entry.area_id <> p_id) THEN
      RAISE EXCEPTION 'price-list entry % is not part of this clash', v_answer.id USING ERRCODE = 'P0002';
    END IF;
    IF v_answer.keep THEN
      PERFORM public.guide_price_entry_correct(
        v_entry.id, v_entry.name, v_entry.currency, public.guide_price_entry_prices_json(v_entry.id), p_actor,
        NULL, v_answer.valid_from, v_answer.valid_to);
    ELSE
      PERFORM public.guide_price_entry_set_state(v_entry.id, 'superseded', p_actor);
    END IF;
  END LOOP;

  -- Every other entry of the area follows the choice.
  FOR v_entry IN
    SELECT * FROM public.guide_price_entries e
    WHERE e.guide_id = p_guide_id AND e.area_id = p_id AND e.state IN ('proposed', 'confirmed')
    ORDER BY e.created_at, e.id FOR UPDATE
  LOOP
    IF p_choice = 'history' THEN
      PERFORM public.guide_price_entry_set_state(
        v_entry.id, CASE WHEN v_entry.state = 'proposed' THEN 'rejected' ELSE 'superseded' END, p_actor);
    ELSIF v_entry.state = 'confirmed' THEN
      PERFORM public.guide_price_entry_correct(
        v_entry.id, v_entry.name, v_entry.currency, public.guide_price_entry_prices_json(v_entry.id), p_actor,
        NULL, v_entry.valid_from, v_entry.valid_to);
    ELSE
      v_before := v_entry;
      UPDATE public.guide_price_entries SET area_id = NULL WHERE id = v_entry.id RETURNING * INTO v_entry;
      INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
      VALUES ('guide_price_entries', 'UPDATE', v_entry.id, to_jsonb(v_before), to_jsonb(v_entry), p_actor);
    END IF;
  END LOOP;

  SET CONSTRAINTS public.guide_price_entries_no_clash IMMEDIATE;

  v_new := v_old;
  v_new.deleted_by := p_actor;
  v_new.deleted_at := now();
  RETURN public.guide_area_write(v_old, v_new, p_actor);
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
      AND p.proname IN (
        'guide_area_require_current', 'guide_price_entry_check_area', 'guide_area_create', 'guide_area_lock',
        'guide_area_write', 'guide_area_rename', 'guide_area_reshape', 'guide_area_delete')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
