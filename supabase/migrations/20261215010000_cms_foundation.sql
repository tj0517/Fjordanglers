-- FA-7.11 — CMS foundation for the parallel lanes (data model approved by tj, 2026-12-15).
--
-- Why: experience pages (FA-7.13), country hubs (FA-7.14) and sections shared between some pages
-- (FA-7.12) are built at the same time by three lanes. None of them may change the schema, so the
-- whole model lands here, in one additive migration: no column or table is dropped, no row lost.
--
-- What:
--   1. landing_pages.kind — `page` (/<hub>/<slug>, today's Iceland pages), `hub` (/<hub>, at most
--      one per hub), `experience` (/experiences/<offer slug>, at most one per offer). The slug is
--      required only for `page`; an experience page takes its address from its offer, so it keeps
--      no copy that could drift. hub_slug stays required for every kind: for an experience page it
--      is the hub of the offer, set when the page is created (tj 2A).
--   2. landing_shared_sections — one section's content used on several pages. A landing_sections
--      row either holds its own content or points at a shared section, never both; position,
--      visibility and background stay its own. The type sits in both tables and the two-column
--      key (shared_section_id, type) keeps them equal, so every read that filters sections by type
--      in SQL keeps working. A shared section in use cannot be deleted.
--   3. landing_sections_resolved — the view every read of sections goes through: a referencing row
--      comes back with the shared content in it, as if it were its own (tj 5A). security_invoker,
--      so the caller's RLS applies to both tables.
--   4. hub_season_calendars — several named calendars per hub, at most one default (tj 4A: a new
--      row is the default unless it says otherwise, so today's insert, which sends neither a name
--      nor a flag, stays valid). A page may choose one of its own hub's calendars (tj 3A); deleting
--      the calendar clears only the choice and the page falls back to the hub's default.
--   5. inquiries.page_version also allows 3 = a CMS page (FA-7.13).
--
-- RLS: browser keys read a shared section only while a visible section of a visible page uses it;
-- calendars stay publicly readable (tj 6). No write policy anywhere; write privileges revoked, writes
-- go through the service role after requireAdmin() — the landing_pages pattern (20261127000000).
-- No SECURITY DEFINER function.

-- ────────────────────────────────────────────────────────
-- 1. Season calendars: several per hub, one default
-- ────────────────────────────────────────────────────────
ALTER TABLE public.hub_season_calendars
  ADD COLUMN name       TEXT    NOT NULL DEFAULT 'Default',
  ADD COLUMN is_default BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.hub_season_calendars
  ADD CONSTRAINT hub_season_calendars_name_length
    CHECK (btrim(name) <> '' AND char_length(name) <= 60),
  -- Target of the page's (season_calendar_id, hub_slug) key: a page picks a calendar of its own hub.
  ADD CONSTRAINT hub_season_calendars_id_hub_slug_key UNIQUE (id, hub_slug);

-- Loosened: one calendar per hub → one *default* calendar per hub.
ALTER TABLE public.hub_season_calendars DROP CONSTRAINT hub_season_calendars_hub_slug_key;
CREATE UNIQUE INDEX hub_season_calendars_one_default_per_hub
  ON public.hub_season_calendars (hub_slug) WHERE is_default;
CREATE INDEX hub_season_calendars_hub_slug_idx ON public.hub_season_calendars (hub_slug);

COMMENT ON TABLE public.hub_season_calendars IS
  'Season calendars of a hub (tj 2026-12-13; several per hub since FA-7.11): the months and species tiles a where_when section and the forms draw. A page draws the calendar it chose (landing_pages.season_calendar_id), else its hub''s default. Public read (RLS); writes only through the service role after requireAdmin().';
COMMENT ON COLUMN public.hub_season_calendars.name IS
  'The calendar''s name in the panel (e.g. "Bariloche"); not shown to the public.';
COMMENT ON COLUMN public.hub_season_calendars.is_default IS
  'The hub''s default calendar, drawn by every page of the hub that chose none. At most one per hub; a new row is the default unless the insert says false.';

-- ────────────────────────────────────────────────────────
-- 2. landing_pages: kind, offer, calendar choice
-- ────────────────────────────────────────────────────────
ALTER TABLE public.landing_pages
  ADD COLUMN kind               TEXT NOT NULL DEFAULT 'page',
  -- Offers are archived, never deleted; RESTRICT keeps an offer that has a CMS page.
  ADD COLUMN experience_id      UUID REFERENCES public.experience_pages (id) ON DELETE RESTRICT,
  ADD COLUMN season_calendar_id UUID;

-- Loosened: the slug is required only for kind = 'page' (landing_pages_kind_shape).
ALTER TABLE public.landing_pages ALTER COLUMN slug DROP NOT NULL;

ALTER TABLE public.landing_pages
  ADD CONSTRAINT landing_pages_kind_valid
    CHECK (kind IN ('page', 'hub', 'experience')),
  -- `IS NOT NULL` is load-bearing: a NULL operand would make the CHECK NULL, which passes.
  ADD CONSTRAINT landing_pages_kind_shape CHECK (
       (kind = 'page'       AND slug IS NOT NULL AND experience_id IS NULL)
    OR (kind = 'hub'        AND slug IS NULL     AND experience_id IS NULL)
    OR (kind = 'experience' AND slug IS NULL     AND experience_id IS NOT NULL)
  ),
  -- At most one CMS page per offer.
  ADD CONSTRAINT landing_pages_experience_id_key UNIQUE (experience_id),
  -- A calendar of the page's own hub. Deleting it clears only the choice (the page falls back to
  -- the hub's default), never hub_slug; a hub rename cascades through both keys.
  ADD CONSTRAINT landing_pages_season_calendar_fkey
    FOREIGN KEY (season_calendar_id, hub_slug)
    REFERENCES public.hub_season_calendars (id, hub_slug)
    ON UPDATE CASCADE ON DELETE SET NULL (season_calendar_id);

-- At most one hub page per hub (tj 1A).
CREATE UNIQUE INDEX landing_pages_one_hub_page_per_hub
  ON public.landing_pages (hub_slug) WHERE kind = 'hub';
CREATE INDEX landing_pages_season_calendar_id_idx
  ON public.landing_pages (season_calendar_id) WHERE season_calendar_id IS NOT NULL;

COMMENT ON TABLE public.landing_pages IS
  'Pages built from sections (FA-7.01, kinds since FA-7.11): kind page = /<hub_slug>/<slug>, hub = /<hub_slug>, experience = /experiences/<slug of experience_id>. Sections in landing_sections. visible = false → not public, admins preview it. Public reads of visible rows only (RLS); writes only through the service role after requireAdmin().';
COMMENT ON COLUMN public.landing_pages.kind IS
  'page | hub | experience (FA-7.11). Decides the public address and the photo folder (src/lib/landing/page.ts).';
COMMENT ON COLUMN public.landing_pages.hub_slug IS
  'The hub the page belongs to; a destination_hubs.slug. kind page: first URL segment; hub: the whole address; experience: the hub of the offer.';
COMMENT ON COLUMN public.landing_pages.slug IS
  'kind page only: second URL segment, /<hub_slug>/<slug>, unique per hub. NULL for hub and experience pages.';
COMMENT ON COLUMN public.landing_pages.experience_id IS
  'kind experience only: the offer (experience_pages) the page draws; at most one page per offer. For an experience page visible = true means the public sees this page instead of the old one.';
COMMENT ON COLUMN public.landing_pages.season_calendar_id IS
  'The season calendar the page draws, one of its hub''s; NULL = the hub''s default.';

-- ────────────────────────────────────────────────────────
-- 3. Shared sections
-- ────────────────────────────────────────────────────────
CREATE TABLE public.landing_shared_sections (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),  -- audit_log.record_id is a uuid
  name        TEXT        NOT NULL,
  type        TEXT        NOT NULL,
  eyebrow     TEXT,
  heading     TEXT,
  subtitle    TEXT,
  body        TEXT,
  photos      JSONB       NOT NULL DEFAULT '[]',
  items       JSONB       NOT NULL DEFAULT '[]',
  form_texts  JSONB       NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Target of landing_sections (shared_section_id, type): a reference carries the shared type.
  CONSTRAINT landing_shared_sections_id_type_key UNIQUE (id, type),
  CONSTRAINT landing_shared_sections_name_length
    CHECK (btrim(name) <> '' AND char_length(name) <= 80),
  -- The same content rules as landing_sections (20261127000000, 20261213000300).
  CONSTRAINT landing_shared_sections_type_format
    CHECK (type ~ '^[a-z0-9]+(_[a-z0-9]+)*$' AND char_length(type) <= 40),
  CONSTRAINT landing_shared_sections_eyebrow_length
    CHECK (eyebrow IS NULL OR (btrim(eyebrow) <> '' AND char_length(eyebrow) <= 60)),
  CONSTRAINT landing_shared_sections_heading_length
    CHECK (heading IS NULL OR (btrim(heading) <> '' AND char_length(heading) <= 160)),
  CONSTRAINT landing_shared_sections_subtitle_length
    CHECK (subtitle IS NULL OR (btrim(subtitle) <> '' AND char_length(subtitle) <= 400)),
  CONSTRAINT landing_shared_sections_body_length
    CHECK (body IS NULL OR (btrim(body) <> '' AND char_length(body) <= 10000)),
  CONSTRAINT landing_shared_sections_photos_shape
    CHECK (jsonb_typeof(photos) = 'array' AND jsonb_array_length(photos) <= 24),
  CONSTRAINT landing_shared_sections_items_shape
    CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) <= 50),
  CONSTRAINT landing_shared_sections_form_texts_shape
    CHECK (jsonb_typeof(form_texts) = 'object' AND pg_column_size(form_texts) <= 8192)
);

COMMENT ON TABLE public.landing_shared_sections IS
  'Section content used on several pages (FA-7.11): a landing_sections row points at it instead of holding content of its own. Edited once, drawn on every page that uses it. Which types may be shared is decided in code. Public reads only while a visible section of a visible page uses it (RLS); writes only through the service role after requireAdmin().';
COMMENT ON COLUMN public.landing_shared_sections.name IS
  'The section''s name in the panel ("How booking works"); not shown to the public.';
COMMENT ON COLUMN public.landing_shared_sections.type IS
  'Registry key, as landing_sections.type; every row that uses the section carries the same type (key landing_sections_shared_section_fkey).';
COMMENT ON COLUMN public.landing_shared_sections.photos IS
  'JSON array of photos {"path","alt","focus"}, at most 24; files under shared/<id>/ in the "landing" bucket.';

CREATE OR REPLACE TRIGGER landing_shared_sections_set_updated_at
  BEFORE UPDATE ON public.landing_shared_sections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.landing_sections
  ADD COLUMN shared_section_id UUID;

ALTER TABLE public.landing_sections
  -- RESTRICT: a shared section in use cannot be deleted. ON UPDATE CASCADE: the rows follow a type
  -- change of the shared section.
  ADD CONSTRAINT landing_sections_shared_section_fkey
    FOREIGN KEY (shared_section_id, type)
    REFERENCES public.landing_shared_sections (id, type)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  -- Own content or a reference, never both.
  ADD CONSTRAINT landing_sections_shared_has_no_content CHECK (
    shared_section_id IS NULL
    OR (eyebrow IS NULL AND heading IS NULL AND subtitle IS NULL AND body IS NULL
        AND photos = '[]'::jsonb AND items = '[]'::jsonb AND form_texts = '{}'::jsonb)
  );

CREATE INDEX landing_sections_shared_section_id_idx
  ON public.landing_sections (shared_section_id) WHERE shared_section_id IS NOT NULL;

COMMENT ON COLUMN public.landing_sections.shared_section_id IS
  'The shared section (landing_shared_sections) whose content this row draws (FA-7.11); its own content columns are then empty. NULL = the row holds its own content. Read through landing_sections_resolved.';

-- ────────────────────────────────────────────────────────
-- 4. The resolved view — every read of sections goes through it
-- ────────────────────────────────────────────────────────
CREATE VIEW public.landing_sections_resolved
  WITH (security_invoker = true) AS
SELECT
  s.id,
  s.page_id,
  s.type,
  s.position,
  s.visible,
  s.background,
  s.shared_section_id,
  CASE WHEN s.shared_section_id IS NULL THEN s.eyebrow  ELSE sh.eyebrow  END AS eyebrow,
  CASE WHEN s.shared_section_id IS NULL THEN s.heading  ELSE sh.heading  END AS heading,
  CASE WHEN s.shared_section_id IS NULL THEN s.subtitle ELSE sh.subtitle END AS subtitle,
  CASE WHEN s.shared_section_id IS NULL THEN s.body     ELSE sh.body     END AS body,
  CASE WHEN s.shared_section_id IS NULL THEN s.photos     ELSE COALESCE(sh.photos, '[]'::jsonb)     END AS photos,
  CASE WHEN s.shared_section_id IS NULL THEN s.items      ELSE COALESCE(sh.items, '[]'::jsonb)      END AS items,
  CASE WHEN s.shared_section_id IS NULL THEN s.form_texts ELSE COALESCE(sh.form_texts, '{}'::jsonb) END AS form_texts,
  s.created_at,
  GREATEST(s.updated_at, sh.updated_at) AS updated_at
FROM public.landing_sections s
LEFT JOIN public.landing_shared_sections sh ON sh.id = s.shared_section_id;

COMMENT ON VIEW public.landing_sections_resolved IS
  'landing_sections with the content of a shared section substituted (FA-7.11): the one place every read of sections goes through. security_invoker: the caller''s RLS on both tables applies.';

-- ────────────────────────────────────────────────────────
-- 5. Inquiries from a CMS page
-- ────────────────────────────────────────────────────────
ALTER TABLE public.inquiries DROP CONSTRAINT inquiries_page_version_check;
ALTER TABLE public.inquiries
  ADD CONSTRAINT inquiries_page_version_check
  CHECK (page_version IS NULL OR page_version IN (1, 2, 3));
COMMENT ON COLUMN public.inquiries.page_version IS
  'Experience page template the angler saw when sending the inquiry: 1 = v1, 2 = v2 (FA-1.60), 3 = the CMS page (FA-7.11/7.13). NULL for rows before this column and for non-page sources.';

-- ────────────────────────────────────────────────────────
-- 6. RLS and privileges
-- ────────────────────────────────────────────────────────
ALTER TABLE public.landing_shared_sections ENABLE ROW LEVEL SECURITY;

-- The subquery runs under the caller's own RLS on landing_sections and landing_pages; the
-- visibility of both is repeated so the policy does not depend on theirs.
CREATE POLICY "Public reads shared sections used on visible pages" ON public.landing_shared_sections
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.landing_sections s
      JOIN public.landing_pages p ON p.id = s.page_id
      WHERE s.shared_section_id = landing_shared_sections.id
        AND s.visible
        AND p.visible
    )
  );

-- The baseline's default privileges grant anon and authenticated ALL on a new `public` table or
-- view; the REVOKE keeps the write path closed even if someone adds a policy by mistake.
REVOKE ALL    ON TABLE public.landing_shared_sections, public.landing_sections_resolved FROM anon, authenticated;
GRANT  SELECT ON TABLE public.landing_shared_sections, public.landing_sections_resolved TO   anon, authenticated;
GRANT  ALL    ON TABLE public.landing_shared_sections TO service_role;
GRANT  SELECT ON TABLE public.landing_sections_resolved TO service_role;
