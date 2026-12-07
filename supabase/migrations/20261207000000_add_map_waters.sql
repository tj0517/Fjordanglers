-- FA-7.05 — the waters on the water map (tj D2, 2026-12-07), and Storage listing closed to the public.
--
-- 1. map_waters — one row per water FA shows on a map, picked in /admin from the OSM catalog
--    (data/map/iceland-catalog.json, read only by admin server actions — tj D1). Adding a water copies
--    the catalog's geometry here, so a page never reads the catalog. One colour for every water is
--    the map's, not data (tj, 2026-12-07): there is no colour column.
--    Not the expeditions table `public.waters` — unrelated.
-- 2. map_water_pages — which page shows which water, in which order. A water on two pages (West Rangá
--    on day-trips and salmon-day) is one row in map_waters: its description, photos and guides are
--    edited once.
-- 3. RLS: the browser keys read only waters attached to a visible page; writes only through the
--    service role after requireAdmin() (the landing_pages pattern, 20261127000000).
-- 4. Storage: the five "public read" SELECT policies on storage.objects are dropped (tj, 2026-12-07,
--    option b). They let anyone holding the public key list every object name in guide-photos,
--    offer-photos and videos. Public buckets serve files by URL without a SELECT policy (the landing
--    bucket works that way, 20261127010000), so no image or video stops loading. The original
--    definitions are kept below, so the drop can be undone by recreating them.

-- ────────────────────────────────────────────────────────
-- 1. map_waters
-- ────────────────────────────────────────────────────────
CREATE TABLE public.map_waters (
  id          UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
  osm_ref     TEXT             NOT NULL,
  osm_name    TEXT             NOT NULL,
  name        TEXT             NOT NULL,
  kind        TEXT             NOT NULL,
  marker_lng  DOUBLE PRECISION NOT NULL,
  marker_lat  DOUBLE PRECISION NOT NULL,
  geometry    JSONB            NOT NULL,
  description TEXT,
  photos      JSONB            NOT NULL DEFAULT '[]',
  guide_ids   UUID[]           NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ      NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ      NOT NULL DEFAULT now(),

  -- One row per OSM water: the catalog key, "way/<id>" or "relation/<id>".
  CONSTRAINT map_waters_osm_ref_key    UNIQUE (osm_ref),
  CONSTRAINT map_waters_osm_ref_format CHECK (osm_ref ~ '^(way|relation)/[1-9][0-9]{0,15}$'),
  CONSTRAINT map_waters_osm_name_length CHECK (btrim(osm_name) <> '' AND char_length(osm_name) <= 200),
  CONSTRAINT map_waters_name_length    CHECK (btrim(name) <> '' AND char_length(name) <= 80),
  CONSTRAINT map_waters_kind_valid     CHECK (kind IN ('lake', 'river', 'stream')),
  CONSTRAINT map_waters_marker_range   CHECK (marker_lng BETWEEN -180 AND 180 AND marker_lat BETWEEN -90 AND 90),
  -- A GeoJSON GeometryCollection of at most one MultiPolygon (areas) and one MultiLineString (lines),
  -- as the catalog writes it; the shape inside is checked by zod on read. The largest water in the
  -- Iceland catalog (Hvítá) is ~82 kB.
  CONSTRAINT map_waters_geometry_shape CHECK (
    jsonb_typeof(geometry) = 'object'
    AND geometry->>'type' = 'GeometryCollection'
    AND jsonb_typeof(geometry->'geometries') = 'array'
    AND jsonb_array_length(geometry->'geometries') BETWEEN 1 AND 2
    AND pg_column_size(geometry) <= 262144
  ),
  CONSTRAINT map_waters_description_length
    CHECK (description IS NULL OR (btrim(description) <> '' AND char_length(description) <= 600)),
  -- Photos as everywhere on landing pages: {"path","alt","focus"} in the `landing` bucket (zod on read).
  CONSTRAINT map_waters_photos_shape   CHECK (jsonb_typeof(photos) = 'array' AND jsonb_array_length(photos) <= 12),
  -- The guides who fish this water. Ids only; a guide that is not active or is hidden is not drawn.
  -- No FK (arrays cannot have one): a guide that no longer exists is skipped the same way.
  CONSTRAINT map_waters_guides_count   CHECK (cardinality(guide_ids) <= 12)
);

COMMENT ON TABLE public.map_waters IS
  'Waters drawn on the water map (FA-7.05), picked in /admin from the OSM catalog; geometry copied from it. Shown on the pages in map_water_pages. Public reads only waters on a visible page (RLS); writes only through the service role after requireAdmin(). Not the expeditions table public.waters.';
COMMENT ON COLUMN public.map_waters.osm_ref IS 'Catalog key: way/<id> or relation/<id> in OpenStreetMap.';
COMMENT ON COLUMN public.map_waters.osm_name IS 'The name in OSM when the water was added (search, reference).';
COMMENT ON COLUMN public.map_waters.name IS 'Name shown on the map and the card (editable, e.g. West Rangá for Ytri-Rangá).';
COMMENT ON COLUMN public.map_waters.geometry IS 'GeoJSON GeometryCollection: MultiPolygon areas and/or MultiLineString lines, ~30 m simplified, © OpenStreetMap contributors (ODbL).';
COMMENT ON COLUMN public.map_waters.guide_ids IS 'guides.id of the guides who fish this water; "Your guides" reads each guide''s waters from here.';

CREATE OR REPLACE TRIGGER map_waters_set_updated_at
  BEFORE UPDATE ON public.map_waters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ────────────────────────────────────────────────────────
-- 2. map_water_pages
-- ────────────────────────────────────────────────────────
CREATE TABLE public.map_water_pages (
  page_id    UUID        NOT NULL REFERENCES public.landing_pages (id) ON DELETE CASCADE,
  water_id   UUID        NOT NULL REFERENCES public.map_waters (id) ON DELETE CASCADE,
  position   INTEGER     NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT map_water_pages_pkey PRIMARY KEY (page_id, water_id),
  -- DEFERRABLE so a reorder can swap positions in one transaction (as landing_sections).
  CONSTRAINT map_water_pages_page_position_key UNIQUE (page_id, position) DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT map_water_pages_position_range CHECK (position >= 0 AND position < 1000)
);

COMMENT ON TABLE public.map_water_pages IS
  'Which landing page shows which map water, in position order (FA-7.05). Public reads rows of visible pages only (RLS); writes only through the service role after requireAdmin().';

CREATE INDEX map_water_pages_water_id_idx ON public.map_water_pages (water_id);

-- ────────────────────────────────────────────────────────
-- 3. RLS
-- ────────────────────────────────────────────────────────
ALTER TABLE public.map_waters      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.map_water_pages ENABLE ROW LEVEL SECURITY;

-- The subqueries run under the caller's own RLS on landing_pages (visible pages only); `p.visible`
-- is repeated so the policies do not depend on that.
CREATE POLICY "Public reads waters of visible pages" ON public.map_water_pages
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.landing_pages p WHERE p.id = map_water_pages.page_id AND p.visible));

CREATE POLICY "Public reads waters shown on a visible page" ON public.map_waters
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public.map_water_pages wp
    JOIN public.landing_pages p ON p.id = wp.page_id
    WHERE wp.water_id = map_waters.id AND p.visible
  ));

-- The baseline's default privileges grant anon and authenticated ALL on new public tables; with RLS
-- and no write policy they cannot write anyway, and the REVOKE keeps it closed even if a write
-- policy is added by mistake (as landing_pages).
REVOKE ALL    ON TABLE public.map_waters, public.map_water_pages FROM anon, authenticated;
GRANT  SELECT ON TABLE public.map_waters, public.map_water_pages TO   anon, authenticated;
GRANT  ALL    ON TABLE public.map_waters, public.map_water_pages TO   service_role;

-- ────────────────────────────────────────────────────────
-- 4. Storage: no public listing of guide-photos, offer-photos, videos
-- ────────────────────────────────────────────────────────
-- Originals (baseline 20260904165037), to recreate if this has to be undone:
--   create policy "Public read guide photos"  on storage.objects as permissive for select to public using ((bucket_id = 'guide-photos'::text));
--   create policy "guide-photos public read"  on storage.objects as permissive for select to public using ((bucket_id = 'guide-photos'::text));
--   create policy "Public read videos"        on storage.objects as permissive for select to public using ((bucket_id = 'videos'::text));
--   create policy "offer photos public read"  on storage.objects as permissive for select to public using ((bucket_id = 'offer-photos'::text));
--   create policy "offer-photos public read"  on storage.objects as permissive for select to public using ((bucket_id = 'offer-photos'::text));
-- The app writes to these buckets only by upload with upsert:false from admin screens (browser client)
-- and by the service role (FA-7.05 grep, pasted in the PR).
--
-- CONSEQUENCE (checked locally, tj decision A, 2026-12-07): with the public SELECT policies gone, the
-- owner UPDATE/DELETE policies on guide-photos and offer-photos no longer work for signed-in users —
-- an overwrite (upload upsert:true or update()) fails with an RLS error, and a delete (remove()) returns
-- success but removes nothing. Uploads with upsert:false, public URLs and service-role writes are
-- unaffected. Any future overwrite or delete must go through a server action after the role check
-- (requireAdmin() / requireGuide()) with the service role. The now-inert policies are left in place
-- (docs/deferred-tasks.md, FA-7.05).
DROP POLICY IF EXISTS "Public read guide photos" ON storage.objects;
DROP POLICY IF EXISTS "guide-photos public read" ON storage.objects;
DROP POLICY IF EXISTS "Public read videos"       ON storage.objects;
DROP POLICY IF EXISTS "offer photos public read" ON storage.objects;
DROP POLICY IF EXISTS "offer-photos public read" ON storage.objects;
