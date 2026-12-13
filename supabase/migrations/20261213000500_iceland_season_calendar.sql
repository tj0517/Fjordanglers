-- Design pass 2 (tj 2026-12-13): Iceland's season calendar moves to hub_season_calendars.
--
-- The starting data is the calendar of /iceland/trips — the fullest one (a note for every month,
-- the ratings Krzychu last edited). /iceland/day-trips and /iceland/multi-day switch to it: their
-- own copies (one note in July, older ratings) are dropped. Every where_when section of the hub
-- keeps its heading, its info cards and its `initial_month`; only `months` and `species` leave it.
-- /iceland/salmon-day has no where_when (its salmon_weeks grid is its own) and is not touched.
--
-- Data only. Fails, and changes nothing, unless /iceland/trips has exactly one where_when section.

DO $$
DECLARE
  n INTEGER;
BEGIN
  SELECT count(*) INTO n
    FROM public.landing_sections s
    JOIN public.landing_pages p ON p.id = s.page_id
   WHERE p.hub_slug = 'iceland' AND p.slug = 'trips' AND s.type = 'where_when';
  IF n <> 1 THEN
    RAISE EXCEPTION 'iceland/trips has % where_when sections, expected 1', n;
  END IF;
END $$;

INSERT INTO public.hub_season_calendars (hub_slug, months, species)
SELECT 'iceland',
       COALESCE(s.items -> 0 -> 'months', '[]'::jsonb),
       COALESCE(s.items -> 0 -> 'species', '[]'::jsonb)
  FROM public.landing_sections s
  JOIN public.landing_pages p ON p.id = s.page_id
 WHERE p.hub_slug = 'iceland' AND p.slug = 'trips' AND s.type = 'where_when';

-- The copies go: what stays in each section is its own (info cards, initial_month).
UPDATE public.landing_sections s
   SET items = jsonb_build_array((s.items -> 0) - 'months' - 'species')
  FROM public.landing_pages p
 WHERE p.id = s.page_id
   AND p.hub_slug = 'iceland'
   AND s.type = 'where_when'
   AND jsonb_array_length(s.items) > 0;
