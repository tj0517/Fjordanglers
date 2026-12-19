-- FA-A.30 — where in its country a page belongs: the second level of the Pages tree in the new panel
-- (country → location → pages).
--
-- Why: the panel groups a country's pages by place ("Torres del Paine"). Nothing stores that today.
--
-- What:
--   1. landing_pages.location — free text, NULL = no location, never blank. No length limit: the
--      backfill keeps an offer's region word for word (tj, 2026-12-19), and regions have none.
--   2. Backfill: an offer's page gets the region of its offer, outer spaces trimmed. Pages with no
--      offer, and offers with an empty region, stay NULL.
--
-- The backfill must not look like an edit: the sitemap publishes `updated_at`, so the updated_at
-- trigger is off for that one UPDATE. It is one DO block, so a failure leaves the trigger on.
--
-- No index: the panel reads every page at once (38 rows on 2026-12-19).
-- Additive only. To undo: ALTER TABLE public.landing_pages DROP COLUMN location.

ALTER TABLE public.landing_pages
  ADD COLUMN location TEXT
  CONSTRAINT landing_pages_location_not_blank CHECK (btrim(location, E' \t\r\n') <> '');

COMMENT ON COLUMN public.landing_pages.location IS
  'Place within the country, for grouping pages in the panel. NULL = no location. First filled from the offer''s region, then edited by hand; not shown on the site.';

DO $do$
BEGIN
  ALTER TABLE public.landing_pages DISABLE TRIGGER landing_pages_set_updated_at;

  UPDATE public.landing_pages p
  SET location = nullif(btrim(e.region, E' \t\r\n'), '')
  FROM public.experience_pages e
  WHERE e.id = p.experience_id;

  ALTER TABLE public.landing_pages ENABLE TRIGGER landing_pages_set_updated_at;
END
$do$;
