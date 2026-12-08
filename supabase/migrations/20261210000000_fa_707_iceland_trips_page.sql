-- FA-7.07 — the starting content of /iceland/trips: one hidden page and its sections, from the mockup
-- docs/design/iceland-2026-12/mockups/iceland-trips.html, in its order (PAGES.md §1).
--
-- Data only (the section types are code: suggestion, cta_band, blog_cards). The page is created hidden
-- (visible = false: 404 for the public, the admin preview shows it); tj switches it on in /admin/pages
-- after filling the empty fields and swapping the PLACEHOLDER-* photos.
--
--   - Hero (tj decision 4): the existing hero with one photo (the mockup's background photo); no hero
--     button — the mockup's hero has none. SEO title and description are not in the mockup: drafted
--     from its H1 and hero text, for tj to set in the panel.
--   - A placeholder of the mockup ([PRICE], [PHOTO: TRYGGVI], [BASE], [SPECIES], [REVIEW …], [EXCERPT],
--     [DATE]…) is an empty field, never text; a line with a hole in it is left out (tj D3): FAQ "Do I
--     need to disinfect my own gear?" (its answer ends in [HOW]).
--   - Trip cards point at the pages by link, with no offer (tj P4); prices "from" are integer cents +
--     currency: Day trips keeps the mockup's $1,000 / 2 anglers in USD, as the day-trips page does;
--     the empty amounts (Salmon day, Multi-day) are EUR (tj 2026-12-08).
--   - "Independent local guides": prod guides by id, only those that exist (FA-7.04 pattern) —
--     Brynjar, Ján, Andri; Tryggvi from the mockup is not a guide in the database and is left out.
--     First names, photo and base are read at render. No surname is written.
--   - "From the journal": the one published post of the mockup's three ("Fly Fishing in Iceland: The
--     Complete Guide"), by id, only if it exists and is published; the other two are not posts yet.
--   - "Get my suggestion" files an inquiry with no offer (O-58, tj decisions 1–3); the CTA band's
--     "Suggest a trip" points at it (#suggest). Copy as in the mockup, incl. "within 24 hours" and
--     "Tell us three things" — panel content for tj (SLA 48 h; the form has more questions).
--   - Photo paths are objects in the `landing` bucket under iceland/trips/, put there by
--     scripts/upload-landing-photos.mjs — on prod tj runs it.
--
-- Idempotent: fixed ids, ON CONFLICT DO NOTHING. Reaches prod only through deploy-db.yml migrate-prod,
-- after the PR is merged. The merged code works without these rows (the page is a 404).


INSERT INTO public.landing_pages (id, hub_slug, slug, meta_title, meta_description, h1, hero_description,
                                 hero_gallery, cta_label, cta_href, cta2_label, cta2_href, visible)
VALUES (
  'f7070000-7070-4707-8707-000000000000', 'iceland', 'trips',
  $t$Fly Fishing in Iceland with Local Guides$t$,
  $t$Brown trout, Arctic char and Atlantic salmon, with independent guides who fish these waters every week.$t$,
  $t$Fly fishing in Iceland with local guides$t$,
  $t$Brown trout, Arctic char and Atlantic salmon, with independent guides who fish these waters every week. Start with how much time you have.$t$,
  $j$[{"path": "iceland/trips/photo-canyon-river-iceland.jpg", "alt": "A river in a canyon in Iceland", "focus": "50% 50%"}]$j$::jsonb,
  NULL, NULL, NULL, NULL,
  false
)
ON CONFLICT DO NOTHING;

-- Sections only when the page row above is this migration's (a page already at that address, with
-- another id, is left alone and gets no sections from here).
INSERT INTO public.landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, subtitle, body, items)
SELECT s.id::uuid, p.id, s.type, s.position, true, s.background, s.eyebrow, s.heading, s.subtitle, s.body, s.items
FROM public.landing_pages p
CROSS JOIN (VALUES
  -- 00 trip_cards
  ('f7070000-7070-4707-8707-000000000001', 'trip_cards', 0, 'cream',
   $t$Choose your trip$t$, $t$How much time do you have?$t$, NULL,
   NULL,
   $j$[{"title": "Day Trips from Reykjavík", "text": "Hotel pickup, a full day on lakes and rivers near the city, back for dinner. For a free day on your trip, families and beginners.", "photo": {"path": "iceland/trips/PLACEHOLDER-lake-waterfall.jpg", "alt": "A lake below a waterfall", "focus": "50% 50%"}, "tags": ["Apr - Oct", "Reykjavík"], "species": "Brown trout, Arctic char", "meta": "1 day · hotel pickup", "price_from_cents": 100000, "currency": "USD", "price_unit": "/ 2 anglers", "offer_id": null, "link_href": "/iceland/day-trips", "cta_label": "View trip"}, {"title": "Premium Salmon Day", "text": "Atlantic salmon on rivers like Ytri Rangá, with a local guide who holds the rods. For experienced anglers after salmon.", "photo": {"path": "iceland/trips/photo-canyon-river-iceland.jpg", "alt": "A salmon river in a canyon in South Iceland", "focus": "50% 50%"}, "tags": ["Late Jun - Sep", "South Iceland"], "species": "Atlantic salmon", "meta": "1 day · top salmon rivers", "price_from_cents": null, "currency": "EUR", "price_unit": "/ rod", "offer_id": null, "link_href": "/iceland/salmon-day", "cta_label": "View trip"}, {"title": "Multi-Day Trips", "text": "One guide plans the water, the licences and where you stay, around your dates. For a trip built around fishing.", "photo": {"path": "iceland/trips/PLACEHOLDER-not-iceland-finland-lake.jpg", "alt": "A lake at dusk", "focus": "50% 50%"}, "tags": ["Apr - Oct", "All Iceland"], "species": "Brown trout, Arctic char, salmon", "meta": "3–7 days · one guide", "price_from_cents": null, "currency": "EUR", "price_unit": "/ person", "offer_id": null, "link_href": "/iceland/multi-day", "cta_label": "View trip"}]$j$::jsonb),
  -- 01 suggestion
  ('f7070000-7070-4707-8707-000000000002', 'suggestion', 1, 'grain',
   $t$Not sure which trip?$t$, $t$Let a local guide pick the trip for you$t$, $t$Answer four quick questions about your days, the fish and your dates. We pass them to a guide who fishes Iceland every week, and you get back one suggestion that fits: the water, the guide and what it costs.$t$,
   NULL,
   $j$[{"button_label": "Get my suggestion", "button_note": "4 questions · about a minute", "benefits": [{"icon": "clock", "title": "A suggestion within 24 hours", "text": "One trip that fits, not a list to sort through."}, {"icon": "list", "title": "Guide, water and price", "text": "You see who takes you out, where, and what it costs."}, {"icon": "check", "title": "Free, no obligation", "text": "Nothing to pay until a guide confirms your date."}]}]$j$::jsonb),
  -- 02 where_when
  ('f7070000-7070-4707-8707-000000000003', 'where_when', 2, 'cream',
   $t$When to come$t$, $t$When are you coming?$t$, $t$Pick a month and see what is fishing well.$t$,
   NULL,
   $j$[{"info": [], "months": [{"month": 4, "note": null, "link_label": null, "link_href": null}, {"month": 5, "note": null, "link_label": null, "link_href": null}, {"month": 6, "note": null, "link_label": null, "link_href": null}, {"month": 7, "note": "long light days, the busiest month. Book early.", "link_label": "See trips in July →", "link_href": null}, {"month": 8, "note": null, "link_label": null, "link_href": null}, {"month": 9, "note": null, "link_label": null, "link_href": null}, {"month": 10, "note": null, "link_label": null, "link_href": null}], "initial_month": 7, "species": [{"name": "Atlantic salmon", "photo": {"path": "iceland/trips/fish-salmon-net.jpg", "alt": "Atlantic salmon", "focus": "50% 50%"}, "best_months": [7], "good_months": [6, 8, 9], "notes": [{"month": 7, "text": "Peak runs on the big rivers."}]}, {"name": "Arctic char", "photo": {"path": "iceland/trips/fish-arctic-char.jpg", "alt": "Arctic char", "focus": "50% 50%"}, "best_months": [7], "good_months": [4, 5, 6], "notes": [{"month": 7, "text": "Lakes near Reykjavík."}]}, {"name": "Brown trout", "photo": {"path": "iceland/trips/fish-brown-trout.jpg", "alt": "Brown trout", "focus": "50% 50%"}, "best_months": [], "good_months": [4, 5, 6, 7, 8, 9, 10], "notes": [{"month": 7, "text": "Lakes and spring creeks."}]}, {"name": "Sea trout", "photo": {"path": "iceland/trips/fish-sea-trout.jpg", "alt": "Sea trout", "focus": "50% 50%"}, "best_months": [], "good_months": [7, 8, 9, 10], "notes": [{"month": 7, "text": "First fish in the rivers."}]}]}]$j$::jsonb),
  -- 03 guide_portraits
  ('f7070000-7070-4707-8707-000000000004', 'guide_portraits', 3, 'grain',
   $t$Who takes you out$t$, $t$Independent local guides$t$, $t$You talk to the guide who takes you out.$t$,
   NULL,
   COALESCE((
    SELECT jsonb_agg(jsonb_build_object('guide_id', g.id) ORDER BY v.ord)
    FROM (VALUES
      (1, '0d9721e8-b825-41c5-a502-e1dac5f8224c'::uuid),
      (2, '0ccf4edb-1481-4b52-adc7-e7cd44ada447'::uuid),
      (3, 'fb355428-49c7-46ca-85b3-df5dca4ba2c0'::uuid)
    ) AS v(ord, id)
    JOIN public.guides g ON g.id = v.id
  ), '[]'::jsonb)),
  -- 04 testimonial
  ('f7070000-7070-4707-8707-000000000005', 'testimonial', 4, 'cream',
   $t$Reviews$t$, $t$What anglers said$t$, NULL,
   NULL,
   $j$[]$j$::jsonb),
  -- 05 step_cards
  ('f7070000-7070-4707-8707-000000000006', 'step_cards', 5, 'cream',
   $t$How it works$t$, $t$From inquiry to the water$t$, NULL,
   NULL,
   $j$[{"title": "Tell us your dates", "text": "And how many of you are fishing.", "label": "Today"}, {"title": "We check with a guide", "text": "An offer with your guide's name, the water and the price.", "label": "Within 24 h"}, {"title": "Deposit once confirmed", "text": "Only after your guide confirms the date. The rest goes to the guide.", "label": "After confirmation"}]$j$::jsonb),
  -- 06 faq
  ('f7070000-7070-4707-8707-000000000007', 'faq', 6, 'grain',
   $t$Good to know$t$, $t$Questions about fishing in Iceland$t$, $t$The ones anglers ask us most.$t$,
   NULL,
   $j$[{"question": "Is the price per person or per group?", "answer": "Day trips are priced per group, longer trips per person. Every offer shows the total before you pay."}, {"question": "Why does fishing in Iceland cost more than at home?", "answer": "Licences are sold per rod per day and make up a large part of the price."}, {"question": "When is the season?", "answer": "From 1 April to about 20 October. Salmon from about 20 June."}, {"question": "Can I fish without a guide?", "answer": "On some waters, with licences your guide sorts out. Ask us."}]$j$::jsonb),
  -- 07 cta_band
  ('f7070000-7070-4707-8707-000000000008', 'cta_band', 7, 'salmon_band',
   NULL, $t$Still not sure which trip fits?$t$, $t$Tell us three things and we'll suggest one.$t$,
   NULL,
   $j$[{"label": "Suggest a trip", "href": "#suggest"}]$j$::jsonb),
  -- 08 blog_cards
  ('f7070000-7070-4707-8707-000000000009', 'blog_cards', 8, 'cream',
   $t$Read before you go$t$, $t$From the journal$t$, NULL,
   NULL,
   COALESCE((
    SELECT jsonb_agg(jsonb_build_object('post_id', b.id))
    FROM public.blog_posts b
    WHERE b.id = 'b7265af7-2663-48f5-a93f-080bfa8a6d70' AND b.status = 'published'
  ), '[]'::jsonb))
) AS s(id, type, position, background, eyebrow, heading, subtitle, body, items)
WHERE p.id = 'f7070000-7070-4707-8707-000000000000'
ON CONFLICT (id) DO NOTHING;
