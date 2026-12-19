-- FA-A.31 — a page at /<hub>/<slug> that belongs to an offer, and what deleting such a page leaves behind.
--
-- Why: offers move from /experiences/<slug> to /<hub>/<slug>. The page reads its prices from the offer,
-- its form files against the offer, and the offer's old address redirects to it while it is public.
--
-- What:
--   1. landing_pages.experience_id is allowed on kind `page` too: the offer the page is linked to. Not a
--      new column: a second foreign key to experience_pages would make every `experience_pages(slug)`
--      join of the code already in production ambiguous, and this migration goes live before the code.
--      Still at most one page of kind `experience` per offer; of kind `page` any number, but at most one
--      visible (tj, 2026-12-19).
--   2. landing_pages.first_published_at — set by the database the first time a page is visible.
--   3. landing_retired_addresses — addresses of deleted pages that had been public: the site sends them
--      to the country page. Kept by two triggers, so no caller can forget it: a deletion adds the
--      address, a page published there takes it out.
--   4. The public reads a linked page only while its offer is active.
--   5. landing_page_create / landing_page_delete — a page with its sections, waters and audit row in one
--      transaction: never a half-made page, never a deletion without a record.
--
-- Functions: SECURITY INVOKER, search_path '', EXECUTE for service_role only (the FA-A.10 pattern).
-- No row is changed except first_published_at of the pages visible now. To undo: drop the functions,
-- triggers and the table, unlink the pages of kind `page`, then restore the two constraints.

-- ────────────────────────────────────────────────────────
-- 1. The offer of a page
-- ────────────────────────────────────────────────────────
ALTER TABLE public.landing_pages
  DROP CONSTRAINT landing_pages_kind_shape,
  DROP CONSTRAINT landing_pages_experience_id_key;

ALTER TABLE public.landing_pages
  ADD CONSTRAINT landing_pages_kind_shape CHECK (
       (kind = 'page'       AND slug IS NOT NULL)
    OR (kind = 'hub'        AND slug IS NULL     AND experience_id IS NULL)
    OR (kind = 'experience' AND slug IS NULL     AND experience_id IS NOT NULL)
  );

CREATE UNIQUE INDEX landing_pages_one_experience_page_per_offer
  ON public.landing_pages (experience_id) WHERE kind = 'experience';
CREATE UNIQUE INDEX landing_pages_one_public_page_per_offer
  ON public.landing_pages (experience_id) WHERE kind = 'page' AND visible;
CREATE INDEX landing_pages_experience_id_idx
  ON public.landing_pages (experience_id) WHERE experience_id IS NOT NULL;

COMMENT ON COLUMN public.landing_pages.experience_id IS
  'The offer (experience_pages). kind experience: the offer the page draws, at most one page per offer; visible = true means the public sees this page instead of the old one. kind page: the offer the page is linked to, or NULL; at most one visible page per offer, and while it is visible /experiences/<slug> redirects to it (FA-A.31).';

-- ────────────────────────────────────────────────────────
-- 2. When a page was first public
-- ────────────────────────────────────────────────────────
ALTER TABLE public.landing_pages ADD COLUMN first_published_at TIMESTAMPTZ;
COMMENT ON COLUMN public.landing_pages.first_published_at IS
  'When the page first became visible; NULL = never public. Set by trigger. For pages visible before FA-A.31: their created_at.';

-- Not an edit: the sitemap publishes updated_at, so its trigger is off for this UPDATE (as in FA-A.30).
DO $do$
BEGIN
  ALTER TABLE public.landing_pages DISABLE TRIGGER landing_pages_set_updated_at;
  UPDATE public.landing_pages SET first_published_at = created_at WHERE visible;
  ALTER TABLE public.landing_pages ENABLE TRIGGER landing_pages_set_updated_at;
END
$do$;

-- ────────────────────────────────────────────────────────
-- 3. Addresses of deleted pages
-- ────────────────────────────────────────────────────────
CREATE TABLE public.landing_retired_addresses (
  hub_slug   TEXT        NOT NULL REFERENCES public.destination_hubs (slug) ON UPDATE CASCADE ON DELETE CASCADE,
  slug       TEXT        NOT NULL,
  retired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (hub_slug, slug)
);
COMMENT ON TABLE public.landing_retired_addresses IS
  'Addresses /<hub_slug>/<slug> of deleted pages that had once been public (FA-A.31): the site redirects them to /<hub_slug>. Written only by the triggers on landing_pages. The public reads the addresses, nothing else; who deleted a page is in audit_log.';

ALTER TABLE public.landing_retired_addresses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public reads retired addresses" ON public.landing_retired_addresses
  FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON TABLE public.landing_retired_addresses FROM anon, authenticated;
GRANT SELECT (hub_slug, slug) ON TABLE public.landing_retired_addresses TO anon, authenticated;
GRANT ALL ON TABLE public.landing_retired_addresses TO service_role;

CREATE FUNCTION public.landing_page_published() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.visible THEN
    NEW.first_published_at := coalesce(NEW.first_published_at, now());
    IF NEW.kind = 'page' THEN
      DELETE FROM public.landing_retired_addresses r WHERE r.hub_slug = NEW.hub_slug AND r.slug = NEW.slug;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER landing_pages_published
  BEFORE INSERT OR UPDATE ON public.landing_pages
  FOR EACH ROW EXECUTE FUNCTION public.landing_page_published();

CREATE FUNCTION public.landing_page_retired() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  INSERT INTO public.landing_retired_addresses (hub_slug, slug) VALUES (OLD.hub_slug, OLD.slug)
  ON CONFLICT (hub_slug, slug) DO UPDATE SET retired_at = excluded.retired_at;
  RETURN NULL;
END $$;
CREATE TRIGGER landing_pages_retired
  AFTER DELETE ON public.landing_pages
  FOR EACH ROW WHEN (OLD.kind = 'page' AND OLD.first_published_at IS NOT NULL)
  EXECUTE FUNCTION public.landing_page_retired();

-- ────────────────────────────────────────────────────────
-- 4. A linked page is public only while its offer is active
-- ────────────────────────────────────────────────────────
-- The policies of sections, shared sections and waters look the page up under this one, so they follow.
-- Pages of kind `experience` stay as they were: their route checks the offer itself.
DROP POLICY "Public reads visible landing pages" ON public.landing_pages;
CREATE POLICY "Public reads visible landing pages" ON public.landing_pages
  FOR SELECT TO anon, authenticated
  USING (
    visible AND (
      kind <> 'page' OR experience_id IS NULL
      OR EXISTS (SELECT 1 FROM public.experience_pages e WHERE e.id = landing_pages.experience_id AND e.status = 'active')
    )
  );

-- ────────────────────────────────────────────────────────
-- 5. Create and delete in one transaction
-- ────────────────────────────────────────────────────────

-- A new page of kind `page`, always hidden. p_sections and p_waters: arrays of rows without page_id.
-- p_copied_from: the page it was copied from, for the audit row only;
-- NULL for a blank page.
CREATE FUNCTION public.landing_page_create(p_page JSONB, p_sections JSONB, p_waters JSONB, p_actor UUID, p_copied_from UUID DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_page public.landing_pages;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a new page needs the person who made it' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.landing_pages
    (kind, hub_slug, slug, experience_id, location, season_calendar_id, visible, meta_title, meta_description,
     h1, hero_description, hero_gallery, hero_style, cta_label, cta_href, cta2_label, cta2_href, back_href)
  SELECT 'page', r.hub_slug, r.slug, r.experience_id, r.location, r.season_calendar_id, false, r.meta_title, r.meta_description,
         r.h1, r.hero_description, coalesce(r.hero_gallery, '[]'), coalesce(r.hero_style, 'gallery'),
         r.cta_label, r.cta_href, r.cta2_label, r.cta2_href, r.back_href
  FROM jsonb_populate_record(NULL::public.landing_pages, p_page) r
  RETURNING * INTO v_page;

  INSERT INTO public.landing_sections
    (page_id, type, position, visible, background, shared_section_id, eyebrow, heading, subtitle, body, photos, items, form_texts)
  SELECT v_page.id, s.type, s.position, coalesce(s.visible, true), coalesce(s.background, 'cream'), s.shared_section_id,
         s.eyebrow, s.heading, s.subtitle, s.body, coalesce(s.photos, '[]'), coalesce(s.items, '[]'), coalesce(s.form_texts, '{}')
  FROM jsonb_populate_recordset(NULL::public.landing_sections, p_sections) s;

  INSERT INTO public.map_water_pages (page_id, water_id, position)
  SELECT v_page.id, w.water_id, w.position
  FROM jsonb_populate_recordset(NULL::public.map_water_pages, p_waters) w;

  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('landing_pages', 'INSERT', v_page.id,
    to_jsonb(v_page) || jsonb_build_object(
      'copied_from', p_copied_from,
      'sections', (SELECT coalesce(jsonb_agg(s.type ORDER BY s.position), '[]') FROM public.landing_sections s WHERE s.page_id = v_page.id)),
    p_actor);
  RETURN v_page.id;
END $$;

-- Deletes a hidden page of kind `page` or `experience`; its whole content goes into the audit row. Files
-- in storage stay: a copy may point at the same ones. Returns false when there is no such page.
CREATE FUNCTION public.landing_page_delete(p_id UUID, p_actor UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_page public.landing_pages;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a deletion needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_page FROM public.landing_pages p WHERE p.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_page.kind = 'hub' THEN
    RAISE EXCEPTION 'a hub page cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF v_page.visible THEN
    RAISE EXCEPTION 'a public page cannot be deleted' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, changed_by)
  VALUES ('landing_pages', 'DELETE', p_id,
    to_jsonb(v_page) || jsonb_build_object(
      'sections', (SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.position), '[]') FROM public.landing_sections s WHERE s.page_id = p_id),
      'waters',   (SELECT coalesce(jsonb_agg(w.water_id ORDER BY w.position), '[]') FROM public.map_water_pages w WHERE w.page_id = p_id)),
    p_actor);
  DELETE FROM public.landing_pages p WHERE p.id = p_id;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION
  public.landing_page_create(JSONB, JSONB, JSONB, UUID, UUID),
  public.landing_page_delete(UUID, UUID),
  public.landing_page_published(),
  public.landing_page_retired()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.landing_page_create(JSONB, JSONB, JSONB, UUID, UUID),
  public.landing_page_delete(UUID, UUID),
  public.landing_page_published(),
  public.landing_page_retired()
  TO service_role;
