-- FA-7.24: a landing page can be shown as one region card and map area on /trips
-- (instead of its offers appearing as separate trips).  Patagonia and New Zealand
-- start off; iceland/trips has been live as a region since FA-7.09 — set it on so
-- it stays without a gap between this migration and the code deploy.
ALTER TABLE landing_pages
  ADD COLUMN show_on_trips_map boolean NOT NULL DEFAULT false;

UPDATE landing_pages
  SET    show_on_trips_map = true
  WHERE  hub_slug = 'iceland'
    AND  slug     = 'trips'
    AND  kind     = 'page';
