-- FA-7.04 — the starting content of /iceland/day-trips: one hidden page and its sections, from the
-- mockup docs/design/iceland-2026-12/mockups/iceland-day-trips.html, in its order.
--
-- Data only, no schema change. The page is created hidden (visible = false: 404 for the public, the
-- admin preview shows it); tj switches it on in /admin/pages after filling the empty fields and
-- swapping the PLACEHOLDER-* photos (O-59).
--
--   - A placeholder of the mockup ([PRICE], [TIME]…) is an empty field, never text; a line tagged
--     [CONFIRM] or with a hole in it is left out (tj D3, 2026-12-06). The PR lists each one.
--   - Offer pointers (trip cards, inquiry form) are empty (tj P4): they are set in the panel, which
--     checks that the offer exists and is active. With none set the public page draws no form (D2).
--   - Guides are pointed at by id and only when that guide exists here: on an empty database (a
--     fresh local stack before the seed) the list is empty and the section is not drawn. First
--     name, photo and base are read from each guide's profile when the page renders.
--   - Photo paths are objects in the `landing` bucket under the page's folder (iceland/day-trips/),
--     put there by scripts/upload-landing-photos.mjs — on prod tj runs it (FA-7.04 STOP).
--   - Prices are integer cents + currency (USD from the mockup; editable in the panel).
--
-- Idempotent: fixed ids, ON CONFLICT DO NOTHING. Reaches prod only through deploy-db.yml migrate-prod,
-- after the PR is merged (tj P3). The merged code works without these rows (the page is a 404).


INSERT INTO public.landing_pages (id, hub_slug, slug, meta_title, meta_description, h1, hero_description,
                                 hero_gallery, cta_label, cta_href, visible)
VALUES (
  'f7040000-7040-4704-8704-000000000000', 'iceland', 'day-trips',
  $t$Guided Fishing Day Trips from Reykjavík$t$,
  $t$A full day on Iceland's rivers and lakes with an independent local guide.$t$,
  $t$Guided Fishing Day Trips from Reykjavík$t$,
  $t$A full day on Iceland's rivers and lakes with an independent local guide. Hotel pickup in Reykjavík, gear and licence sorted, brown trout and Arctic char about an hour from the city, salmon and sea trout in season.$t$,
  $j$[{"path": "iceland/day-trips/PLACEHOLDER-lake-waterfall.jpg", "alt": "Lake fishing near Reykjavík", "focus": "50% 50%"}, {"path": "iceland/day-trips/photo-canyon-river-iceland.jpg", "alt": "River in South Iceland", "focus": "50% 50%"}, {"path": "iceland/day-trips/PLACEHOLDER-not-iceland-forest-river.jpg", "alt": "Angler on an Icelandic river", "focus": "50% 50%"}, {"path": "iceland/day-trips/PLACEHOLDER-not-iceland-finland-lake.jpg", "alt": "Icelandic landscape", "focus": "50% 50%"}, {"path": "iceland/day-trips/PLACEHOLDER-not-iceland-norway-fjord.jpg", "alt": "Icelandic water", "focus": "50% 50%"}]$j$::jsonb,
  'Check availability', '#zapytanie',
  false
)
ON CONFLICT DO NOTHING;

-- Sections only when the page row above is this migration's (a page already at that address, with
-- another id, is left alone and gets no sections from here).
INSERT INTO public.landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, subtitle, body, items)
SELECT s.id::uuid, p.id, s.type, s.position, true, s.background, s.eyebrow, s.heading, s.subtitle, s.body, s.items
FROM public.landing_pages p
CROSS JOIN (VALUES
  -- 00 offer_summary
  ('f7040000-7040-4704-8704-000000000001', 'offer_summary', 0, 'cream',
   NULL, NULL, NULL,
   NULL,
   $j$[{"facts": ["South & West Iceland", "1 day", "1–3 anglers per guide", "April – October", "Gear available"], "promises": ["Inquiry is free and non-binding", "Deposit only after your guide confirms the date", "We answer within 24 h"], "price_label": "From", "price_from_cents": 100000, "currency": "USD", "price_unit": "/ 2 anglers", "cta_note": "Licence and gear included · price set by your guide", "footnote": "No payment until your guide confirms the date."}]$j$::jsonb),
  -- 01 trip_cards
  ('f7040000-7040-4704-8704-000000000002', 'trip_cards', 1, 'cream',
   $t$Pick your day$t$, $t$What kind of day?$t$, $t$Your guide picks the water; you pick what the day is about.$t$,
   NULL,
   $j$[{"title": "Classic", "text": "Lakes and spring-fed streams close to Reykjavík. Plenty of action, good for beginners and families.", "photo": {"path": "iceland/day-trips/fish-arctic-char.jpg", "alt": "Classic", "focus": "50% 50%"}, "tags": ["Most popular", "Apr - Oct"], "species": "Brown trout, Arctic char", "meta": "1 day · hotel pickup", "price_from_cents": 100000, "currency": "USD", "price_unit": "/ 2 anglers", "offer_id": null, "link_href": null, "cta_label": "Check dates"}, {"title": "Big fish", "text": "Sea trout and big brown trout on rivers like the West Rangá trout beat. Fewer fish, a real shot at a trophy.", "photo": {"path": "iceland/day-trips/fish-big-brown-trout.jpg", "alt": "Big fish", "focus": "50% 50%"}, "tags": ["Experienced", "Apr - Oct"], "species": "Brown trout, sea trout", "meta": "1 day · hotel pickup", "price_from_cents": null, "currency": "USD", "price_unit": "/ 2 anglers", "offer_id": null, "link_href": null, "cta_label": "Check dates"}, {"title": "Premium salmon", "text": "A day on Ytri Rangá and other top salmon rivers, on a beat with fixed rods. Has its own page.", "photo": {"path": "iceland/day-trips/fish-salmon-net.jpg", "alt": "Premium salmon", "focus": "50% 50%"}, "tags": ["Jun - Sep", "Ytri Rangá"], "species": "Atlantic salmon", "meta": "1 day · price by week", "price_from_cents": null, "currency": "USD", "price_unit": "/ rod", "offer_id": null, "link_href": null, "cta_label": "See salmon day"}]$j$::jsonb),
  -- 02 fact_grid
  ('f7040000-7040-4704-8704-000000000003', 'fact_grid', 2, 'cream',
   $t$The essentials$t$, $t$At a glance$t$, NULL,
   NULL,
   $j$[{"label": "Pickup", "value": "Your hotel in Reykjavík"}, {"label": "Day length", "value": null}, {"label": "Group", "value": "1–3 anglers per guide, more with a second guide"}, {"label": "Techniques", "value": "Fly fishing, spinning"}, {"label": "Guides speak", "value": "English"}, {"label": "Experience", "value": "Beginners to experts"}]$j$::jsonb),
  -- 03 rich_text
  ('f7040000-7040-4704-8704-000000000004', 'rich_text', 3, 'cream',
   $t$The trip$t$, $t$About this trip$t$, NULL,
   $t$Your guide picks you up in Reykjavík and drives you to the water that is fishing best for the month and for you: a spring-fed trout stream, a big lake with large browns and char, or a salmon and sea trout river in season. The guides know these waters and hold the licences for them, so you just show up and fish.

Days are built around you: casting help if you are new to the fly, local tactics if you have fished for years.$t$,
   $j$[]$j$::jsonb),
  -- 04 species_cards
  ('f7040000-7040-4704-8704-000000000005', 'species_cards', 4, 'cream',
   NULL, $t$What you fish for$t$, NULL,
   NULL,
   $j$[{"name": "Brown trout", "season": "Apr – Oct", "text": "The main target on day trips. Wild fish in lakes and spring-fed rivers, often bigger than anglers expect.", "photo": {"path": "iceland/day-trips/fish-brown-trout.jpg", "alt": "Brown trout", "focus": "50% 50%"}}, {"name": "Arctic char", "season": "Apr – Jul", "text": "Iceland's native fish, strong in the lakes near Reykjavík. Hardest to catch in late summer, when it spawns.", "photo": {"path": "iceland/day-trips/fish-arctic-char.jpg", "alt": "Arctic char", "focus": "50% 50%"}}, {"name": "Atlantic salmon", "season": "late Jun – Sep", "text": "From about 20 June. Salmon water costs more, because the licences do.", "photo": {"path": "iceland/day-trips/fish-salmon-net.jpg", "alt": "Atlantic salmon", "focus": "50% 50%"}}, {"name": "Sea trout", "season": "Jul – Oct", "text": "Sea-run browns. Late summer and autumn are the best time for size.", "photo": {"path": "iceland/day-trips/fish-sea-trout.jpg", "alt": "Sea trout", "focus": "50% 50%"}}]$j$::jsonb),
  -- 05 guide_portraits
  ('f7040000-7040-4704-8704-000000000006', 'guide_portraits', 5, 'cream',
   $t$Who takes you out$t$, $t$Your guides$t$, $t$Independent local guides who fish the waters around Reykjavík. We match you with the one who is free on your date, and the offer names your guide before you pay anything.$t$,
   $t$Each day is offered and run by the guide named in your offer. Your trip agreement is with that guide; FjordAnglers books it on their behalf.$t$,
   COALESCE((
    SELECT jsonb_agg(jsonb_build_object('guide_id', g.id, 'waters', v.waters) ORDER BY v.ord)
    FROM (VALUES
      (1, '0d9721e8-b825-41c5-a502-e1dac5f8224c'::uuid, $t$Þingvallavatn, Villingavatn, Sog, West Rangá, Minnivallalækur$t$),
      (2, 'fb355428-49c7-46ca-85b3-df5dca4ba2c0'::uuid, NULL),
      (3, '0ccf4edb-1481-4b52-adc7-e7cd44ada447'::uuid, NULL),
      (4, '99b63d74-d322-48dc-9b40-27fc9ee9437a'::uuid, NULL)
    ) AS v(ord, id, waters)
    JOIN public.guides g ON g.id = v.id
  ), '[]'::jsonb)),
  -- 06 timeline
  ('f7040000-7040-4704-8704-000000000007', 'timeline', 6, 'cream',
   $t$On the water$t$, $t$The day$t$, NULL,
   NULL,
   $j$[{"time": null, "title": "Pickup at your hotel", "text": "Your guide collects you in Reykjavík. Bringing your own gear? It is disinfected before you fish, as Iceland requires."}, {"time": "~1 hour", "title": "Drive to the water", "text": "The guide picks the lake or river for the month, the weather and your group."}, {"time": "All day", "title": "Fishing, with a break for lunch", "text": "Casting help for beginners, local tactics for experienced anglers. Want to stop early? Just say so."}, {"time": null, "title": "Back in Reykjavík", "text": "Drop-off at your hotel."}]$j$::jsonb),
  -- 07 checklist
  ('f7040000-7040-4704-8704-000000000008', 'checklist', 7, 'cream',
   $t$Packing$t$, $t$What to bring$t$, NULL,
   NULL,
   $j$["Warm layers, even in July", "Waterproof jacket", "Hat and gloves", "Polarised sunglasses", "Your licence is bought by the guide: nothing to sort"]$j$::jsonb),
  -- 08 included
  ('f7040000-7040-4704-8704-000000000009', 'included', 8, 'cream',
   $t$What's covered$t$, $t$Included / Not included$t$, NULL,
   NULL,
   $j$[{"kind": "included", "text": "A full day with your guide"}, {"kind": "included", "text": "Pickup and drop-off in Reykjavík"}, {"kind": "included", "text": "Gear disinfection"}, {"kind": "not_included", "text": "Lunch, on request"}, {"kind": "not_included", "text": "Tips"}]$j$::jsonb),
  -- 09 step_cards
  ('f7040000-7040-4704-8704-000000000010', 'step_cards', 9, 'cream',
   $t$Booking$t$, $t$How booking works$t$, NULL,
   NULL,
   $j$[{"title": "Send your date and group", "text": "Two minutes, free, no obligation.", "label": null}, {"title": "We find a guide who is free that day", "text": "Within 24 h you get an offer naming your guide, the water and the total price.", "label": null}, {"title": "Pay the deposit once your guide confirms", "text": "By card, online (Stripe). Non-refundable if you cancel after the guide confirms; full refund if the guide cancels or the weather is unsafe.", "label": null}, {"title": "Your guide gets in touch", "text": null, "label": null}]$j$::jsonb),
  -- 10 price_list
  ('f7040000-7040-4704-8704-000000000011', 'price_list', 10, 'cream',
   $t$Money$t$, $t$Price$t$, $t$Guides in Iceland price the day per group, not per person. Licences are sold per rod per day, which is why a guided day costs more here than at home. Two of you can share one rod and one licence to keep it down.$t$,
   NULL,
   $j$[{"label": "1 angler, 1 day", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "USD"}, {"label": "2 anglers, 1 day", "from_prefix": true, "amount_cents": null, "amount_to_cents": null, "currency": "USD"}, {"label": "3 anglers, 1 day", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "USD"}, {"label": "2 anglers sharing one rod", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "USD"}, {"label": "Deposit when your guide confirms", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "USD"}, {"label": "Typical day for two, licence and gear included", "from_prefix": false, "amount_cents": 100000, "amount_to_cents": 150000, "currency": "USD"}]$j$::jsonb),
  -- 11 testimonial
  ('f7040000-7040-4704-8704-000000000012', 'testimonial', 11, 'cream',
   $t$Reviews$t$, $t$What anglers said$t$, NULL,
   NULL,
   $j$[]$j$::jsonb),
  -- 12 where_when
  ('f7040000-7040-4704-8704-000000000013', 'where_when', 12, 'cream',
   $t$Getting there$t$, $t$Where it is, and when$t$, $t$Pick a month and see what is fishing well.$t$,
   NULL,
   $j$[{"info": [{"icon": "pin", "title": "Pickup", "text": "Hotels in Reykjavík."}, {"icon": "not_covered", "title": "Not covered on a day trip", "text": "The East, the North and the Westfjords"}, {"icon": "calendar", "title": "Season", "text": "1 April to about 20 October. No fishing in winter."}], "months": [{"month": 4, "note": null, "link_label": null, "link_href": null}, {"month": 5, "note": null, "link_label": null, "link_href": null}, {"month": 6, "note": null, "link_label": null, "link_href": null}, {"month": 7, "note": "long light days, the busiest month. Book early.", "link_label": "See trips in July →", "link_href": null}, {"month": 8, "note": null, "link_label": null, "link_href": null}, {"month": 9, "note": null, "link_label": null, "link_href": null}, {"month": 10, "note": null, "link_label": null, "link_href": null}], "initial_month": 7, "species": [{"name": "Atlantic salmon", "photo": {"path": "iceland/day-trips/fish-salmon-net.jpg", "alt": "Atlantic salmon", "focus": "50% 50%"}, "best_months": [7], "good_months": [6, 8, 9], "notes": [{"month": 7, "text": "Peak runs on the big rivers."}]}, {"name": "Arctic char", "photo": {"path": "iceland/day-trips/fish-arctic-char.jpg", "alt": "Arctic char", "focus": "50% 50%"}, "best_months": [7], "good_months": [4, 5, 6], "notes": [{"month": 7, "text": "Lakes near Reykjavík."}]}, {"name": "Brown trout", "photo": {"path": "iceland/day-trips/fish-brown-trout.jpg", "alt": "Brown trout", "focus": "50% 50%"}, "best_months": [], "good_months": [4, 5, 6, 7, 8, 9, 10], "notes": [{"month": 7, "text": "Lakes and spring creeks."}]}, {"name": "Sea trout", "photo": {"path": "iceland/day-trips/fish-sea-trout.jpg", "alt": "Sea trout", "focus": "50% 50%"}, "best_months": [], "good_months": [7, 8, 9, 10], "notes": [{"month": 7, "text": "First fish in the rivers."}]}]}]$j$::jsonb),
  -- 13 faq
  ('f7040000-7040-4704-8704-000000000014', 'faq', 13, 'grain',
   $t$Good to know$t$, $t$Questions anglers ask$t$, $t$The questions anglers asked us most before booking.$t$,
   NULL,
   $j$[{"question": "How much does a day cost: per person or per group?", "answer": "Per group. A typical day for two is $1,000–1,500 with licence and gear, depending on the water. Your offer shows the exact total before you pay."}, {"question": "Why does a guided day cost more in Iceland than at home?", "answer": "Licences are sold per rod per day, and they make up a large part of the price. To save, two of you can share one rod and one licence and take turns."}, {"question": "Is there a half-day option?", "answer": "Not really: guides and licences are booked by the day. You can fish a relaxed few hours and head back early whenever you like."}, {"question": "Can I rent gear, and do I need to disinfect my own?", "answer": "Yes, your guide can bring rods, waders, boots and flies."}, {"question": "How many fish can I expect?", "answer": "Wild fishing, so no promises."}, {"question": "I'm a beginner, or bringing kids or older parents. Is that OK?", "answer": "Yes. Guides teach casting on the day and pick easy-access water when needed."}, {"question": "I'm on a cruise. Can you work around the ship?", "answer": "Yes, if you are in Reykjavík for a full day. Tell us when you dock and sail, and the guide plans pickup around it."}]$j$::jsonb),
  -- 14 inquiry_form
  ('f7040000-7040-4704-8704-000000000015', 'inquiry_form', 14, 'grain',
   $t$Next step$t$, $t$Send your inquiry$t$, $t$Two minutes, free, no obligation. We reply within 24 h.$t$,
   NULL,
   $j$[{"label": "Classic", "offer_id": null}, {"label": "Big fish", "offer_id": null}]$j$::jsonb),
  -- 15 trip_cards
  ('f7040000-7040-4704-8704-000000000016', 'trip_cards', 15, 'cream',
   NULL, $t$Want more than one day?$t$, NULL,
   NULL,
   $j$[{"title": "Multi-day fly fishing trips in Iceland", "text": null, "photo": {"path": "iceland/day-trips/photo-canyon-river-iceland.jpg", "alt": "Multi-day fly fishing trips in Iceland", "focus": "50% 50%"}, "tags": [], "species": "Brown trout, Arctic char, salmon, sea trout", "meta": "Lodge or your own base, 2–7 days", "price_from_cents": null, "currency": "USD", "price_unit": null, "offer_id": null, "link_href": null, "cta_label": "View trip"}, {"title": "Iceland fishing guide: seasons, licences, waters", "text": "Read before you go", "photo": {"path": "iceland/day-trips/PLACEHOLDER-not-iceland-archipelago.jpg", "alt": "Iceland fishing guide: seasons, licences, waters", "focus": "50% 50%"}, "tags": ["Journal"], "species": null, "meta": null, "price_from_cents": null, "currency": "USD", "price_unit": null, "offer_id": null, "link_href": null, "cta_label": "View trip"}]$j$::jsonb)
) AS s(id, type, position, background, eyebrow, heading, subtitle, body, items)
WHERE p.id = 'f7040000-7040-4704-8704-000000000000'
-- (id), not a bare DO NOTHING: (page_id, position) is DEFERRABLE and cannot be an arbiter.
ON CONFLICT (id) DO NOTHING;

