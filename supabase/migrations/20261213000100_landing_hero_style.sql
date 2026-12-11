-- Design pass 2 (tj 2026-12-09, batch 7): the hero of a page built from sections is a page-level
-- choice. 'gallery' = the trip pages' hero (title, text, buttons over the 1 + 4 photo gallery, the
-- back button); 'full_bleed' = the country hub's / home page's hero (the first hero photo across the
-- page as the background, H1, description and buttons on it, no breadcrumb) — for overview pages
-- like /iceland/trips (the FA-7.07 deferred row "Full-bleed hero for pages built from sections").
--
-- Additive: one NOT NULL column with a default, so every existing page keeps the gallery.
-- Backfill: only iceland/trips gets the full-bleed hero.

ALTER TABLE public.landing_pages
  ADD COLUMN hero_style TEXT NOT NULL DEFAULT 'gallery';

ALTER TABLE public.landing_pages
  ADD CONSTRAINT landing_pages_hero_style_check CHECK (hero_style IN ('gallery', 'full_bleed'));

COMMENT ON COLUMN public.landing_pages.hero_style IS
  'The hero: gallery (title over the 1 + 4 photo gallery, trip pages) or full_bleed (the first hero photo as a full-width background with H1, description and buttons on it, as on the country hubs).';

UPDATE public.landing_pages SET hero_style = 'full_bleed'
 WHERE hub_slug = 'iceland' AND slug = 'trips';
