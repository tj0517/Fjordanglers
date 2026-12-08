-- FA-7.08 — the starting content of /iceland/multi-day: one hidden page and its sections, from the
-- mockup docs/design/iceland-2026-12/mockups/iceland-multi-day.html, in its order.
--
-- Data only (the second-button columns are 20261209000000). The page is created hidden (visible =
-- false: 404 for the public, the admin preview shows it); tj switches it on in /admin/pages after
-- filling the empty fields and swapping the PLACEHOLDER-* photos.
--
--   - A placeholder of the mockup ([X] fishing days, [Y] nights, [GUIDE], [PRICE], [RANGE]…) is an
--     empty field, never text; a line tagged [CONFIRM] or with a hole in it is left out (tj D3):
--     FAQ "Do you arrange transfers from the airport?" ([CONFIRM PER GUIDE]), the text of step 03
--     ("…in [X] days…"), the price list's "Example breakdown" ([CLIENT PRICE WITH FEE]).
--   - Sample plans: the guide and the offer of every plan are empty (tj P4) — a plan without a guide
--     is not drawn (PAGES.md rule 1), so the public slider stays hidden until tj sets them in the
--     panel, which checks that each guide/offer exists and is active (D8). No surname is written.
--   - "Your guides": prod guides by id, only those that exist (FA-7.04 pattern); Tryggvi from the
--     mockup is not a guide in the database and is left out. First names are read at render. No
--     waters line here: since FA-7.05 it comes from the page's waters on the map (none for this page yet).
--   - The second hero button ("Book a call") is left empty (tj decision 3): not drawn until set.
--   - Photo paths are objects in the `landing` bucket under iceland/multi-day/, put there by
--     scripts/upload-landing-photos.mjs — on prod tj runs it.
--   - Prices are integer cents + currency, in EUR (tj 2026-12-08), editable in the panel.
--
-- Idempotent: fixed ids, ON CONFLICT DO NOTHING. Reaches prod only through deploy-db.yml migrate-prod,
-- after the PR is merged. The merged code works without these rows (the page is a 404).


INSERT INTO public.landing_pages (id, hub_slug, slug, meta_title, meta_description, h1, hero_description,
                                 hero_gallery, cta_label, cta_href, cta2_label, cta2_href, visible)
VALUES (
  'f7080000-7080-4708-8708-000000000000', 'iceland', 'multi-day',
  $t$Multi-day Fishing Trips in Iceland$t$,
  $t$Several days on Iceland's rivers and lakes with one local guide, who plans the water, the licences and where you stay.$t$,
  $t$Multi-day fishing trips in Iceland$t$,
  $t$Several days on Iceland's rivers and lakes with one local guide, who plans the water, the licences and where you stay around what you want to catch.$t$,
  $j$[{"path": "iceland/multi-day/photo-holaa-river.jpg", "alt": "River in South Iceland", "focus": "50% 50%"}, {"path": "iceland/multi-day/fish-big-brown-trout.jpg", "alt": "Big brown trout", "focus": "50% 50%"}, {"path": "iceland/multi-day/fish-arctic-char.jpg", "alt": "Arctic char", "focus": "50% 50%"}, {"path": "iceland/multi-day/fish-salmon-net.jpg", "alt": "Atlantic salmon in the net", "focus": "50% 50%"}, {"path": "iceland/multi-day/fish-brown-trout.jpg", "alt": "Brown trout with a guide", "focus": "50% 50%"}]$j$::jsonb,
  'Plan your trip', '#ask', NULL, NULL,
  false
)
ON CONFLICT DO NOTHING;

-- Sections only when the page row above is this migration's (a page already at that address, with
-- another id, is left alone and gets no sections from here).
INSERT INTO public.landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, subtitle, body, items)
SELECT s.id::uuid, p.id, s.type, s.position, true, s.background, s.eyebrow, s.heading, s.subtitle, s.body, s.items
FROM public.landing_pages p
CROSS JOIN (VALUES
  -- 00 icon_cards
  ('f7080000-7080-4708-8708-000000000001', 'icon_cards', 0, 'cream',
   $t$Why a local guide$t$, $t$One guide, start to finish$t$, NULL,
   NULL,
   $j$[{"icon": "person", "title": "The same person all week", "text": "You talk to the guide before the trip and fish with them every day. No rotating staff."}, {"icon": "water", "title": "Water picked for you", "text": "Your guide holds or books the licences and chooses rivers and lakes for the dates and the fish you want."}, {"icon": "calendar", "title": "Built around you", "text": "Days on the water, rest days, sightseeing, a partner who doesn't fish: the plan fits your trip."}]$j$::jsonb),
  -- 01 sample_plans
  ('f7080000-7080-4708-8708-000000000002', 'sample_plans', 1, 'cream',
   $t$Plans our guides built$t$, $t$Trips from this season$t$, $t$Real trips, shared with permission. Pick one as a starting point; your guide shapes it around your dates.$t$,
   NULL,
   $j$[{"all_label": "All plans", "filters": [{"kind": "lodge", "label": "Lodge", "tag": "Lodge"}, {"kind": "mixed", "label": "Mixed: guided + DIY", "tag": "Mixed"}, {"kind": "salmon", "label": "Salmon", "tag": "Salmon"}], "planned_by_label": "Planned by", "plan_heading": "The plan", "days_label": "fishing days", "nights_label": "nights", "counter_label": "Option {n} of {total}", "price_prefix": "from", "price_note": "per person · an example from a real trip, your guide adapts it", "plan_cta_label": "A plan like this", "own_trip_label": "Or build your own trip →", "own_trip_href": "#ask", "plans": [{"guide_id": null, "kind": "lodge", "title": "A private trout stream and a riverside lodge", "photo": {"path": "iceland/multi-day/stay-house-exterior.jpg", "alt": "A private trout stream and a riverside lodge", "focus": "50% 50%"}, "days": null, "nights": null, "base_label": null, "lines": [{"label": "Base", "text": "self-catering lodge on Minnivallalækur, the stream just for your group"}, {"label": "Food", "text": "local chef for dinners on request"}, {"label": "Fishing", "text": "spring-fed stream for brown trout, plus a day elsewhere"}], "price_from_cents": null, "currency": "EUR", "offer_id": null, "visible": true}, {"guide_id": null, "kind": "mixed", "title": "The Highlands and the south coast in four days", "photo": {"path": "iceland/multi-day/PLACEHOLDER-not-iceland-finland-lake.jpg", "alt": "The Highlands and the south coast in four days", "focus": "50% 50%"}, "days": 4, "nights": null, "base_label": "hotels", "lines": [{"label": "Day 1–2", "text": "Norðlingafljót in the Highlands, night in Húsafell"}, {"label": "Day 3", "text": "Hólaá on the south coast"}, {"label": "Day 4", "text": "Villingavatn, big trout an hour from Reykjavík"}], "price_from_cents": null, "currency": "EUR", "offer_id": null, "visible": true}, {"guide_id": null, "kind": "salmon", "title": "A salmon week on the Rangá rivers", "photo": {"path": "iceland/multi-day/fish-salmon-net.jpg", "alt": "A salmon week on the Rangá rivers", "focus": "50% 50%"}, "days": null, "nights": null, "base_label": null, "lines": [{"label": "Water", "text": "Rangá rivers in peak salmon season"}, {"label": "Base", "text": "lodge by the river, transfers with the guide"}, {"label": "Pace", "text": "every day on the water, no sightseeing"}], "price_from_cents": null, "currency": "EUR", "offer_id": null, "visible": true}, {"guide_id": null, "kind": "mixed", "title": "Two guided days, two on your own", "photo": {"path": "iceland/multi-day/PLACEHOLDER-not-iceland-forest-river.jpg", "alt": "Two guided days, two on your own", "focus": "50% 50%"}, "days": 4, "nights": null, "base_label": "own base", "lines": [{"label": "Guided", "text": "two days in the Highlands"}, {"label": "On your own", "text": "Hólaá and Villingavatn with licences sorted"}, {"label": "Base", "text": "your own car and hotels"}], "price_from_cents": null, "currency": "EUR", "offer_id": null, "visible": true}]}]$j$::jsonb),
  -- 02 where_when
  ('f7080000-7080-4708-8708-000000000003', 'where_when', 2, 'cream',
   $t$When to come$t$, $t$When are you coming?$t$, $t$Pick a month and see what is fishing well.$t$,
   NULL,
   $j$[{"info": [], "months": [{"month": 4, "note": null, "link_label": null, "link_href": null}, {"month": 5, "note": null, "link_label": null, "link_href": null}, {"month": 6, "note": null, "link_label": null, "link_href": null}, {"month": 7, "note": "long light days, the busiest month. Book early.", "link_label": "See trips in July →", "link_href": null}, {"month": 8, "note": null, "link_label": null, "link_href": null}, {"month": 9, "note": null, "link_label": null, "link_href": null}, {"month": 10, "note": null, "link_label": null, "link_href": null}], "initial_month": 7, "species": [{"name": "Atlantic salmon", "photo": {"path": "iceland/multi-day/fish-salmon-net.jpg", "alt": "Atlantic salmon", "focus": "50% 50%"}, "best_months": [7], "good_months": [6, 8, 9], "notes": [{"month": 7, "text": "Peak runs on the big rivers."}]}, {"name": "Arctic char", "photo": {"path": "iceland/multi-day/fish-arctic-char.jpg", "alt": "Arctic char", "focus": "50% 50%"}, "best_months": [7], "good_months": [4, 5, 6], "notes": [{"month": 7, "text": "Lakes near Reykjavík."}]}, {"name": "Brown trout", "photo": {"path": "iceland/multi-day/fish-brown-trout.jpg", "alt": "Brown trout", "focus": "50% 50%"}, "best_months": [], "good_months": [4, 5, 6, 7, 8, 9, 10], "notes": [{"month": 7, "text": "Lakes and spring creeks."}]}, {"name": "Sea trout", "photo": {"path": "iceland/multi-day/fish-sea-trout.jpg", "alt": "Sea trout", "focus": "50% 50%"}, "best_months": [], "good_months": [7, 8, 9, 10], "notes": [{"month": 7, "text": "First fish in the rivers."}]}]}]$j$::jsonb),
  -- 03 photo_split
  ('f7080000-7080-4708-8708-000000000004', 'photo_split', 3, 'cream',
   $t$Where you stay$t$, $t$Your guide picks the place. You see it before you pay.$t$, NULL,
   $t$Self-catering or a local cook for dinners. A partner who doesn't fish has hot springs, waterfalls and walks a short drive away.$t$,
   $j$[{"points": [{"title": "A house by the water", "text": "Private and self-catering, often right on the river you fish. The most common choice for groups."}, {"title": "A cabin or guesthouse", "text": "Smaller and close to the day's river, with breakfast in many places. Good for couples."}, {"title": "Or keep your own base", "text": "Already booked a hotel or a campervan? Your guide plans around it and picks you up."}], "photo": {"path": "iceland/multi-day/stay-house-exterior.jpg", "alt": "A private house by a river in South Iceland", "focus": "50% 50%"}, "card_title": "A house by the river", "card_meta": "Near Laugarvatn · sleeps 4", "card_badge": "In an offer", "card_rows": [{"label": "Kitchen, Wi-Fi, washing", "value": "Included", "amount_cents": null, "currency": "EUR", "approx": false}, {"label": "River you fish", "value": "At the door", "amount_cents": null, "currency": "EUR", "approx": false}, {"label": "Extra night before", "value": null, "amount_cents": 25000, "currency": "EUR", "approx": true}], "note_title": "Price shown in your offer", "note_text": "Nothing to pay before your guide confirms"}]$j$::jsonb),
  -- 04 guide_portraits
  ('f7080000-7080-4708-8708-000000000005', 'guide_portraits', 4, 'grain',
   $t$Who takes you out$t$, $t$Your guides$t$, $t$Talk to your guide before you book.$t$,
   $t$Each trip is offered and run by the guide who plans it. Your trip agreement is with that guide; FjordAnglers books it on their behalf.$t$,
   COALESCE((
    SELECT jsonb_agg(jsonb_build_object('guide_id', g.id) ORDER BY v.ord)
    FROM (VALUES
      (1, '0d9721e8-b825-41c5-a502-e1dac5f8224c'::uuid),
      (2, '0ccf4edb-1481-4b52-adc7-e7cd44ada447'::uuid),
      (3, 'fb355428-49c7-46ca-85b3-df5dca4ba2c0'::uuid)
    ) AS v(ord, id)
    JOIN public.guides g ON g.id = v.id
  ), '[]'::jsonb)),
  -- 05 step_cards
  ('f7080000-7080-4708-8708-000000000006', 'step_cards', 5, 'cream',
   $t$Planning$t$, $t$How we plan your trip$t$, NULL,
   NULL,
   $j$[{"title": "Tell us the basics", "text": "Date window, who is coming, what you want to catch.", "label": null}, {"title": "A short call", "text": "With us or your guide, to get the plan right.", "label": null}, {"title": "Your guide's plan", "text": null, "label": null}, {"title": "Deposit once confirmed", "text": "Only after your guide confirms the dates.", "label": null}]$j$::jsonb),
  -- 06 price_list
  ('f7080000-7080-4708-8708-000000000007', 'price_list', 6, 'cream',
   $t$Money$t$, $t$What a trip costs$t$, $t$Every plan comes with a breakdown: guide, licences, accommodation, transfers.$t$,
   NULL,
   $j$[{"label": "3–4 days, trout and char, own base, per person", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "EUR"}, {"label": "3–4 days with lodge, per person", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "EUR"}, {"label": "Salmon week, lodge, per person", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "EUR"}]$j$::jsonb),
  -- 07 testimonial
  ('f7080000-7080-4708-8708-000000000008', 'testimonial', 7, 'cream',
   $t$Reviews$t$, $t$What anglers said$t$, NULL,
   NULL,
   $j$[]$j$::jsonb),
  -- 08 faq
  ('f7080000-7080-4708-8708-000000000009', 'faq', 8, 'grain',
   $t$Planning$t$, $t$Questions before a longer trip$t$, $t$From conversations with anglers planning several days.$t$,
   NULL,
   $j$[{"question": "How many fishing days, and how many nights?", "answer": "Every plan says it plainly: X days on the water, Y nights, and what is included."}, {"question": "Can my partner come who doesn't fish?", "answer": "Yes. Your guide plans around it: days together, sightseeing nearby."}, {"question": "Can we mix fishing and sightseeing?", "answer": "Yes. Many plans have rest days or half the trip on your own."}, {"question": "Can some days be without a guide?", "answer": "Yes, on waters where your guide sorts the licence for you."}, {"question": "When should we book?", "answer": "For June to August, months ahead: the best weeks and lodges go first."}]$j$::jsonb),
  -- 09 plan_form
  ('f7080000-7080-4708-8708-000000000010', 'plan_form', 9, 'grain',
   $t$Next step$t$, $t$Plan your trip$t$, $t$Tell us the basics. Your guide comes back with a plan.$t$,
   $t$Each trip is offered and run by an independent local guide. Your trip agreement is with the guide; FjordAnglers books it on their behalf.$t$,
   $j$[]$j$::jsonb)
) AS s(id, type, position, background, eyebrow, heading, subtitle, body, items)
WHERE p.id = 'f7080000-7080-4708-8708-000000000000'
ON CONFLICT (id) DO NOTHING;
