-- FA-7.01 — pages built from sections: landing_pages + landing_sections
--
-- Why: the ad/SEO pages under a hub (/iceland/day-trips, /iceland/salmon-day, …) are a list of
-- sections whose every text, photo, price and order is data, editable in the admin panel (O-07 →
-- (b), tj 2026-12-06). The code keeps only layout, styles, forms and routing (PAGES.md
-- "Edytowalność").
--
-- What: one row per URL /<hub_slug>/<slug> in landing_pages; its sections in landing_sections,
-- ordered by `position`. A section's `type` names a component in the code registry
-- (src/components/landing/section-registry.tsx); its fields and `items` are validated there with
-- zod on read, and a section the registry cannot render is skipped, not fatal. This migration
-- creates the tables only; the photo bucket is a separate migration.
--
-- Visibility: `visible = false` on a page makes it a 404 for the world, so a page can be merged
-- and deployed before its content is filled; admins see it on the preview route. A hidden
-- section is left out of its page.
--
-- RLS: the browser keys (anon, authenticated) read only visible pages and only the visible
-- sections of visible pages. There is no write policy and the write privileges are revoked:
-- writes go through the service role after requireAdmin() (FA-7.02) — the destination_hubs
-- pattern (FA-1.85).

-- ────────────────────────────────────────────────────────
-- 1. landing_pages
-- ────────────────────────────────────────────────────────
CREATE TABLE public.landing_pages (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),  -- audit_log.record_id is a uuid
  -- The hub the page sits under: the first URL segment. A page under a hub that does not exist
  -- would be unreachable; ON UPDATE CASCADE follows a hub rename, RESTRICT keeps a hub with pages.
  hub_slug          TEXT        NOT NULL
                                REFERENCES public.destination_hubs (slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  slug              TEXT        NOT NULL,
  meta_title        TEXT        NOT NULL,
  meta_description  TEXT        NOT NULL,
  h1                TEXT        NOT NULL,
  hero_description  TEXT,
  hero_gallery      JSONB       NOT NULL DEFAULT '[]',
  cta_label         TEXT,
  cta_href          TEXT,
  visible           BOOLEAN     NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT landing_pages_hub_slug_key UNIQUE (hub_slug, slug),
  -- The slug is the second URL segment: lower-case words joined by single hyphens.
  CONSTRAINT landing_pages_slug_format
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 60),
  CONSTRAINT landing_pages_meta_title_length
    CHECK (btrim(meta_title) <> '' AND char_length(meta_title) <= 60),
  CONSTRAINT landing_pages_meta_description_length
    CHECK (btrim(meta_description) <> '' AND char_length(meta_description) <= 160),
  CONSTRAINT landing_pages_h1_length
    CHECK (btrim(h1) <> '' AND char_length(h1) <= 120),
  CONSTRAINT landing_pages_hero_description_length
    CHECK (hero_description IS NULL OR (btrim(hero_description) <> '' AND char_length(hero_description) <= 1500)),
  -- Element shape ({path, alt, focus}) is checked by zod on read (src/lib/landing/photo.ts).
  CONSTRAINT landing_pages_hero_gallery_shape
    CHECK (jsonb_typeof(hero_gallery) = 'array' AND jsonb_array_length(hero_gallery) <= 12),
  -- The CTA is all-or-nothing. `IS NOT NULL` is load-bearing: a NULL operand makes the CHECK NULL,
  -- which passes. The link is a site path or an https URL — never javascript: or data:.
  CONSTRAINT landing_pages_cta_complete CHECK (
    (cta_label IS NULL AND cta_href IS NULL)
    OR (cta_label IS NOT NULL AND btrim(cta_label) <> '' AND char_length(cta_label) <= 40
        AND cta_href IS NOT NULL AND char_length(cta_href) <= 300
        AND (cta_href ~ '^/[^/]' OR cta_href = '/' OR cta_href ~ '^#[A-Za-z0-9_-]+$' OR cta_href ~ '^https://'))
  )
);

COMMENT ON TABLE public.landing_pages IS
  'Ad/SEO pages built from sections (FA-7.01): one row per URL /<hub_slug>/<slug>, sections in landing_sections. visible = false → 404 for the public, admins preview it. Public reads of visible rows only (RLS); writes only through the service role after requireAdmin().';
COMMENT ON COLUMN public.landing_pages.hub_slug IS
  'First URL segment; a destination_hubs.slug.';
COMMENT ON COLUMN public.landing_pages.slug IS
  'Second URL segment: /<hub_slug>/<slug>. Unique per hub.';
COMMENT ON COLUMN public.landing_pages.meta_title IS
  'The <title> before the " | FjordAnglers" suffix; at most 60 characters.';
COMMENT ON COLUMN public.landing_pages.meta_description IS
  'Meta description and Open Graph description; at most 160 characters.';
COMMENT ON COLUMN public.landing_pages.hero_gallery IS
  'JSON array of photos {"path","alt","focus"} in display order, at most 12. path = object path in the "landing" bucket; focus = CSS object-position ("50% 50%").';
COMMENT ON COLUMN public.landing_pages.cta_label IS
  'Hero call to action, with cta_href; both or neither.';
COMMENT ON COLUMN public.landing_pages.cta_href IS
  'A site path (/…), an in-page anchor (#…) or an https URL.';
COMMENT ON COLUMN public.landing_pages.visible IS
  'false (default) = 404 for the public and absent from the sitemap; admins see it on /<hub>/<page>/preview.';
COMMENT ON COLUMN public.landing_pages.updated_at IS
  'Set by trigger on every UPDATE; the sitemap lastModified.';

CREATE OR REPLACE TRIGGER landing_pages_set_updated_at
  BEFORE UPDATE ON public.landing_pages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ────────────────────────────────────────────────────────
-- 2. landing_sections
-- ────────────────────────────────────────────────────────
CREATE TABLE public.landing_sections (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id     UUID        NOT NULL REFERENCES public.landing_pages (id) ON DELETE CASCADE,
  type        TEXT        NOT NULL,
  position    INTEGER     NOT NULL,
  visible     BOOLEAN     NOT NULL DEFAULT true,
  background  TEXT        NOT NULL DEFAULT 'cream',
  eyebrow     TEXT,
  heading     TEXT,
  subtitle    TEXT,
  body        TEXT,
  photos      JSONB       NOT NULL DEFAULT '[]',
  items       JSONB       NOT NULL DEFAULT '[]',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- One section per slot. DEFERRABLE so a reorder (FA-7.02) can swap positions in one transaction.
  CONSTRAINT landing_sections_page_position_key UNIQUE (page_id, position) DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT landing_sections_position_range
    CHECK (position >= 0 AND position < 1000),
  -- A key into the code registry (snake_case). Not a closed list here: a type the code does not
  -- know is skipped on render, so adding a type needs no migration.
  CONSTRAINT landing_sections_type_format
    CHECK (type ~ '^[a-z0-9]+(_[a-z0-9]+)*$' AND char_length(type) <= 40),
  -- The section background is a choice from a list, never free CSS (PAGES.md, STYLE.md §4):
  -- cream (plain), grain (the blurred-photo block), salmon_band (the small orange CTA strip).
  CONSTRAINT landing_sections_background_valid
    CHECK (background IN ('cream', 'grain', 'salmon_band')),
  CONSTRAINT landing_sections_eyebrow_length
    CHECK (eyebrow IS NULL OR (btrim(eyebrow) <> '' AND char_length(eyebrow) <= 60)),
  CONSTRAINT landing_sections_heading_length
    CHECK (heading IS NULL OR (btrim(heading) <> '' AND char_length(heading) <= 160)),
  CONSTRAINT landing_sections_subtitle_length
    CHECK (subtitle IS NULL OR (btrim(subtitle) <> '' AND char_length(subtitle) <= 400)),
  CONSTRAINT landing_sections_body_length
    CHECK (body IS NULL OR (btrim(body) <> '' AND char_length(body) <= 10000)),
  -- Element shapes are checked by zod on read: photos in src/lib/landing/photo.ts, items by the
  -- section type's schema in the registry.
  CONSTRAINT landing_sections_photos_shape
    CHECK (jsonb_typeof(photos) = 'array' AND jsonb_array_length(photos) <= 24),
  CONSTRAINT landing_sections_items_shape
    CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) <= 50)
);

COMMENT ON TABLE public.landing_sections IS
  'Sections of a landing_pages row (FA-7.01), in position order. type = a component in the code registry; unknown type or data failing its schema → skipped on render. Public reads of visible sections of visible pages only (RLS); writes only through the service role after requireAdmin().';
COMMENT ON COLUMN public.landing_sections.type IS
  'Registry key (snake_case), e.g. rich_text. Validated in code, not here.';
COMMENT ON COLUMN public.landing_sections.position IS
  'Display order within the page, ascending; unique per page (deferrable for reorders).';
COMMENT ON COLUMN public.landing_sections.background IS
  'cream | grain | salmon_band — STYLE.md §4.';
COMMENT ON COLUMN public.landing_sections.heading IS
  'The section H2. NULL = no heading rendered.';
COMMENT ON COLUMN public.landing_sections.body IS
  'Markdown (no raw HTML), rendered without dangerouslySetInnerHTML. NULL = no body.';
COMMENT ON COLUMN public.landing_sections.photos IS
  'JSON array of photos {"path","alt","focus"}, at most 24.';
COMMENT ON COLUMN public.landing_sections.items IS
  'JSON array of the section''s elements (cards, steps, rows…), at most 50; shape set by the type''s zod schema.';

CREATE INDEX landing_sections_page_id_idx ON public.landing_sections (page_id);

CREATE OR REPLACE TRIGGER landing_sections_set_updated_at
  BEFORE UPDATE ON public.landing_sections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ────────────────────────────────────────────────────────
-- 3. RLS — the browser keys read what the public may see, and nothing else
-- ────────────────────────────────────────────────────────
ALTER TABLE public.landing_pages    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.landing_sections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public reads visible landing pages" ON public.landing_pages
  FOR SELECT TO anon, authenticated
  USING (visible);

-- The subquery on landing_pages runs under the caller's own RLS, so it sees visible pages only;
-- `p.visible` is repeated so the policy does not depend on that.
CREATE POLICY "Public reads visible sections of visible pages" ON public.landing_sections
  FOR SELECT TO anon, authenticated
  USING (
    visible
    AND EXISTS (SELECT 1 FROM public.landing_pages p WHERE p.id = landing_sections.page_id AND p.visible)
  );

-- The baseline's ALTER DEFAULT PRIVILEGES grants anon and authenticated ALL on every new `public`
-- table. With RLS on and no write policy they could not write anyway; the REVOKE keeps the write
-- path closed even if someone adds a policy by mistake. service_role bypasses RLS; the GRANT is
-- what lets it read and write.
REVOKE ALL    ON TABLE public.landing_pages, public.landing_sections FROM anon, authenticated;
GRANT  SELECT ON TABLE public.landing_pages, public.landing_sections TO   anon, authenticated;
GRANT  ALL    ON TABLE public.landing_pages, public.landing_sections TO   service_role;
