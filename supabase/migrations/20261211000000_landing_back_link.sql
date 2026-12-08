-- Design pass of the Iceland pages (tj 2026-12-08, pass 4 pkt 7) — the hero's back button
-- ("← Iceland") of a page built from sections points where /admin/pages says, not at a path the
-- code builds from the hub (it pointed at the old /iceland hub).
--
-- Additive: one nullable column with the shape rule of the CTA links (a site path or an https
-- address; no anchor — it leaves the page). NULL = no back button.
--
-- Backfill keeps what every page shows today (/<hub>), except:
--   - the Iceland day-trips, salmon-day and multi-day pages → /iceland/trips (the new Iceland page,
--     FA-7.07);
--   - iceland/trips itself → NULL: it is where /iceland leads now, so a button back to /iceland
--     would lead to itself.

ALTER TABLE public.landing_pages
  ADD COLUMN back_href TEXT;

ALTER TABLE public.landing_pages
  ADD CONSTRAINT landing_pages_back_href_shape CHECK (
    back_href IS NULL
    OR (char_length(back_href) <= 300 AND (back_href ~ '^/[^/]' OR back_href = '/' OR back_href ~ '^https://'))
  );

COMMENT ON COLUMN public.landing_pages.back_href IS
  'Where the hero''s back button ("← <hub>") leads: a site path or an https URL. NULL = no back button.';

UPDATE public.landing_pages SET back_href = '/' || hub_slug;

UPDATE public.landing_pages SET back_href = '/iceland/trips'
 WHERE hub_slug = 'iceland' AND slug IN ('day-trips', 'salmon-day', 'multi-day');

UPDATE public.landing_pages SET back_href = NULL
 WHERE hub_slug = 'iceland' AND slug = 'trips';
