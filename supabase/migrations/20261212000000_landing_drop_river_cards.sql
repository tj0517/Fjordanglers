-- Design pass 7 (tj 2026-12-08): the river_cards section type is gone. The rivers of a landing page
-- are the water map's cards now (FA-7.05: map_water_pages → the map and slider under "Your guide"),
-- the same as on /iceland/day-trips. The renderer and the schema were deleted with this migration,
-- so a river_cards row left behind would only be skipped with an error in the log: remove them.
-- Data only — no schema change. The only such row is FA-7.06's on /iceland/salmon-day.
DELETE FROM public.landing_sections WHERE type = 'river_cards';
