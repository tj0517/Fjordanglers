-- Design pass 2 (tj 2026-12-13): /iceland/day-trips hides its "What you fish for" cards
-- (species_cards, position 4) — the species are on the page already, in the hub's season calendar
-- under "Where it is, and when" (where_when).
--
-- Data only, one row: the section is hidden, not deleted, and the type stays. Its forms keep
-- offering the species: with no visible species_cards of its own, a page's forms take the names of
-- the hub's season calendar (formSpecies, src/lib/supabase/landing-queries.ts), which came first in
-- the same PR. Fails, and changes nothing, unless exactly one such row exists.

DO $$
DECLARE
  n INTEGER;
BEGIN
  UPDATE public.landing_sections s
     SET visible = false
    FROM public.landing_pages p
   WHERE p.id = s.page_id
     AND p.hub_slug = 'iceland'
     AND p.slug = 'day-trips'
     AND s.type = 'species_cards';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN
    RAISE EXCEPTION 'iceland/day-trips has % species_cards sections, expected 1', n;
  END IF;
END $$;
