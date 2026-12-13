-- Design pass 2 (tj 2026-12-09, batch 6): "Your guides" (guide_portraits) no longer draws a grain box
-- of its own — the grain is the section's background, picked in the panel. A section with a grain
-- background therefore showed grain inside grain (/iceland/trips; /iceland/multi-day on prod).
--
-- The Iceland pages whose "Your guides" had the component's own grain box on a cream section
-- (day-trips, salmon-day; multi-day on a local seed) get the grain background, so they keep their
-- dark block: heading and portraits on grain, the water map and the note under it on the page.
-- Data only; idempotent (a section already on grain is left as is). Content stays editable in /admin.

UPDATE public.landing_sections AS s
SET    background = 'grain'
FROM   public.landing_pages AS p
WHERE  p.id = s.page_id
  AND  p.hub_slug = 'iceland'
  AND  p.slug IN ('day-trips', 'salmon-day', 'multi-day')
  AND  s.type = 'guide_portraits'
  AND  s.background <> 'grain';
