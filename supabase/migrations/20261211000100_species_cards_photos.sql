-- Design pass of the Iceland pages (tj 2026-12-08, pass 4 pkt 2) — a species card on a page built
-- from sections ("What you fish for") holds a list of photos instead of one: the first is the card's
-- photo, a click opens them all in the site's lightbox.
--
-- Data only, no schema: `landing_sections.items` is jsonb, validated by the section type's zod
-- schema (src/lib/landing/section-types.ts, `photos` replaces `photo`). Each species_cards item's
-- `photo` moves to `photos` — [photo] when it had one, [] when it was null or absent. An item that
-- already has `photos` is left alone, so the statement can run twice.

UPDATE public.landing_sections s
   SET items = (
     SELECT jsonb_agg(
              CASE
                WHEN it ? 'photos' THEN it - 'photo'
                ELSE (it - 'photo') || jsonb_build_object(
                       'photos',
                       CASE WHEN jsonb_typeof(it -> 'photo') = 'object' THEN jsonb_build_array(it -> 'photo') ELSE '[]'::jsonb END)
              END
              ORDER BY ord)
       FROM jsonb_array_elements(s.items) WITH ORDINALITY AS e(it, ord))
 WHERE s.type = 'species_cards'
   AND jsonb_typeof(s.items) = 'array'
   AND jsonb_array_length(s.items) > 0;
