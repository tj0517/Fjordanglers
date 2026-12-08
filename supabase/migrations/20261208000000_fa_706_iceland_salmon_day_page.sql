-- FA-7.06 — the starting content of /iceland/salmon-day: one hidden page and its sections, from the
-- mockup docs/design/iceland-2026-12/mockups/iceland-salmon-day.html, in its order.
--
-- Data only, no schema change. The page is created hidden (visible = false: 404 for the public, the
-- admin preview shows it); tj switches it on in /admin/pages after filling the empty fields and
-- swapping the PLACEHOLDER-* photos (O-59). The same rules as FA-7.04's day-trips migration:
--
--   - A placeholder of the mockup ([PRICE], [ROD LIMIT], [WEEKS], [GUIDE NAME]…) is an empty field,
--     never text; a line tagged [CONFIRM] or with a hole in it is left out (tj D3). The PR lists each.
--   - The salmon-day guide is not known yet ([GUIDE NAME]): the "Your guide" section has no guide, so
--     it is not drawn until tj picks one in the panel. Never a surname.
--   - Offer pointers (inquiry form) are empty (tj P4): set in the panel, which checks that the offer
--     exists and is active. With none set the public page draws no form (D2).
--   - The season grid is the mockup's (salmon Jun–Sep, best Jul–Aug; sea trout Jul–Oct, best
--     Aug–Sep) in where_when's shape (tj 2026-12-08). No weeks: the mockup has none; tj enters them
--     with the guide, each with its own "from" price. The page never shows availability.
--   - Every empty amount is EUR (tj 2026-12-08); the one filled amount (the day-trips card,
--     "from $1,000") is the mockup's.
--   - Photo paths are objects in the `landing` bucket under the page's folder (iceland/salmon-day/),
--     put there by scripts/upload-landing-photos.mjs — on prod tj runs it.
--
-- Idempotent: fixed ids, ON CONFLICT DO NOTHING. Reaches prod only through deploy-db.yml migrate-prod,
-- after the PR is merged (tj P3). The merged code works without these rows (the page is a 404).


INSERT INTO public.landing_pages (id, hub_slug, slug, meta_title, meta_description, h1, hero_description,
                                 hero_gallery, cta_label, cta_href, visible)
VALUES (
  'f7060000-7060-4706-8706-000000000000', 'iceland', 'salmon-day',
  $t$A Day on Iceland's Best Salmon Rivers$t$,
  $t$One guided day for Atlantic salmon on rivers like Ytri Rangá, with a local guide who holds the rods.$t$,
  $t$A Day on Iceland's Best Salmon Rivers$t$,
  $t$One guided day for Atlantic salmon on rivers like Ytri Rangá, with a local guide who holds the rods. Pickup in Reykjavík, licence included, from late June to September.$t$,
  $j$[{"path": "iceland/salmon-day/fish-salmon-net.jpg", "alt": "Atlantic salmon in the net", "focus": "50% 50%"}, {"path": "iceland/salmon-day/fish-sea-trout.jpg", "alt": "Sea trout", "focus": "50% 50%"}, {"path": "iceland/salmon-day/fish-big-brown-trout.jpg", "alt": "Big brown trout", "focus": "50% 50%"}, {"path": "iceland/salmon-day/photo-holaa-river.jpg", "alt": "Icelandic river", "focus": "50% 50%"}, {"path": "iceland/salmon-day/guide-brynjar.jpg", "alt": "Salmon caught with a guide", "focus": "50% 50%"}]$j$::jsonb,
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
  ('f7060000-7060-4706-8706-000000000001', 'offer_summary', 0, 'cream',
   NULL, NULL, NULL,
   NULL,
   $j$[{"facts": ["South Iceland", "1 day", "Atlantic salmon", "Late June – September", "Licence included"], "promises": ["Inquiry is free and non-binding", "Deposit only after your guide confirms the date", "We answer within 24 h"], "price_label": "From, lowest week", "price_from_cents": null, "currency": "EUR", "price_unit": "/ rod / day", "cta_note": "Price depends on the week · licence included", "footnote": "The best weeks go early. No payment until your guide confirms."}]$j$::jsonb),
  -- 01 river_cards
  ('f7060000-7060-4706-8706-000000000002', 'river_cards', 1, 'cream',
   $t$The water$t$, $t$Rivers and where they are$t$, $t$Each river has a fixed number of rods per day, so the beat is never crowded. Your guide picks the river and beat for your dates.$t$,
   NULL,
   $j$[{"name": "Ytri Rangá", "photo": {"path": "iceland/salmon-day/photo-canyon-river-iceland.jpg", "alt": "Ytri Rangá", "focus": "50% 50%"}, "rods": null, "best_weeks": null, "text": "One of Iceland's most productive salmon rivers, about 1.5 hours from Reykjavík."}, {"name": "Eystri Rangá", "photo": {"path": "iceland/salmon-day/PLACEHOLDER-not-iceland-forest-river.jpg", "alt": "Eystri Rangá", "focus": "50% 50%"}, "rods": null, "best_weeks": null, "text": "The East Rangá, near Hvolsvöllur."}]$j$::jsonb),
  -- 02 salmon_weeks
  ('f7060000-7060-4706-8706-000000000003', 'salmon_weeks', 2, 'cream',
   $t$When to come$t$, $t$The salmon season$t$, $t$Prices depend on the week. The best weeks go early, so send us a date window rather than a single day.$t$,
   NULL,
   $j$[{"species": [{"name": "Atlantic salmon", "best_months": [7, 8], "good_months": [6, 9]}, {"name": "Sea trout", "best_months": [8, 9], "good_months": [7, 10]}], "weeks": []}]$j$::jsonb),
  -- 03 fact_grid
  ('f7060000-7060-4706-8706-000000000004', 'fact_grid', 3, 'cream',
   $t$The essentials$t$, $t$At a glance$t$, NULL,
   NULL,
   $j$[{"label": "Pickup", "value": "Your hotel in Reykjavík"}, {"label": "Fishing hours", "value": "08–13 and 16–22, by river rules"}, {"label": "Rods", "value": "1–2 per guide"}, {"label": "Technique", "value": "Fly, often double-handed"}, {"label": "Guide speaks", "value": "English"}, {"label": "Level", "value": "Some fly casting experience"}]$j$::jsonb),
  -- 04 guide_portraits — no guide yet ([GUIDE NAME]); tj picks one in the panel
  ('f7060000-7060-4706-8706-000000000005', 'guide_portraits', 4, 'cream',
   $t$Who takes you out$t$, $t$Your guide$t$, $t$A local guide with rods on these rivers. The offer is his, and we book it on his behalf.$t$,
   $t$Your trip agreement is with the guide named in your offer; FjordAnglers books it on their behalf.$t$,
   $j$[]$j$::jsonb),
  -- 05 timeline
  ('f7060000-7060-4706-8706-000000000006', 'timeline', 5, 'cream',
   $t$On the water$t$, $t$The day$t$, NULL,
   NULL,
   $j$[{"time": "Morning", "title": "Pickup in Reykjavík", "text": "About 1.5 hours to the river. Breakfast on the way."}, {"time": "08:00–13:00", "title": "Morning session", "text": "The guide moves you through the beat pool by pool."}, {"time": "13:00–16:00", "title": "Break", "text": "River rules close the water mid-day. Lunch and rest."}, {"time": "16:00–22:00", "title": "Evening session", "text": "Often the best fishing of the day, in long summer light."}, {"time": "Late", "title": "Back in Reykjavík", "text": "Drop-off at your hotel."}]$j$::jsonb),
  -- 06 checklist
  ('f7060000-7060-4706-8706-000000000007', 'checklist', 6, 'cream',
   $t$Packing$t$, $t$What to bring$t$, NULL,
   NULL,
   $j$["Warm layers and a waterproof jacket", "Polarised sunglasses", "Your own double-handed rod, if you have one", "Gear used abroad must be disinfected"]$j$::jsonb),
  -- 07 included
  ('f7060000-7060-4706-8706-000000000008', 'included', 7, 'cream',
   $t$What's covered$t$, $t$Included / Not included$t$, NULL,
   NULL,
   $j$[{"kind": "included", "text": "Rod licence on the beat"}, {"kind": "included", "text": "A full day with your guide"}, {"kind": "included", "text": "Pickup and drop-off in Reykjavík"}, {"kind": "not_included", "text": "Gear rental"}, {"kind": "not_included", "text": "Lunch"}, {"kind": "not_included", "text": "Tips"}]$j$::jsonb),
  -- 08 price_list — every amount empty (EUR)
  ('f7060000-7060-4706-8706-000000000009', 'price_list', 8, 'cream',
   $t$Money$t$, $t$Price$t$, $t$Salmon licences are sold per rod per day, and their price depends on the week. The figure below is the lowest of the season; your offer shows the exact total for your dates.$t$,
   NULL,
   $j$[{"label": "Rod licence, 1 day", "from_prefix": true, "amount_cents": null, "amount_to_cents": null, "currency": "EUR"}, {"label": "Guide, 1 day", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "EUR"}, {"label": "Deposit when your guide confirms", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "EUR"}, {"label": "From, 1 angler, 1 day", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "currency": "EUR"}]$j$::jsonb),
  -- 09 step_cards
  ('f7060000-7060-4706-8706-000000000010', 'step_cards', 9, 'cream',
   $t$Booking$t$, $t$How booking works$t$, NULL,
   NULL,
   $j$[{"title": "Send a date window", "text": "A few possible days works better than one.", "label": null}, {"title": "We check with the guide", "text": "Within 24 h you get an offer with the river, the date and the total.", "label": null}, {"title": "Deposit once confirmed", "text": "By card, online. Refund rules are in the offer.", "label": null}, {"title": "Your guide gets in touch", "text": "Before the trip, with pickup time. The rest is paid to the guide.", "label": null}]$j$::jsonb),
  -- 10 testimonial
  ('f7060000-7060-4706-8706-000000000011', 'testimonial', 10, 'cream',
   $t$Reviews$t$, $t$What anglers said$t$, NULL,
   NULL,
   $j$[]$j$::jsonb),
  -- 11 faq
  ('f7060000-7060-4706-8706-000000000012', 'faq', 11, 'grain',
   $t$Good to know$t$, $t$Questions salmon anglers ask$t$, $t$Before you book a day on a salmon river.$t$,
   NULL,
   $j$[{"question": "How many salmon can I expect?", "answer": "Wild fishing, no guarantees. It depends on the week and the water level."}, {"question": "Can I keep a fish?", "answer": "It depends on the river: most salmon fishing in Iceland is catch and release, some beats allow a fish."}, {"question": "Do I need a double-handed rod?", "answer": "Often yes on bigger rivers. Your guide can bring one, or tell you what to pack."}, {"question": "Why does the price change by week?", "answer": "Licences are priced by the river owners per rod per day, highest in peak weeks."}, {"question": "Can I stay by the river for a few days?", "answer": "Yes, see multi-day trips: lodge stays on salmon rivers."}]$j$::jsonb),
  -- 12 inquiry_form — offer empty (P4)
  ('f7060000-7060-4706-8706-000000000013', 'inquiry_form', 12, 'grain',
   $t$Next step$t$, $t$Check your dates$t$, $t$Free, no obligation. We reply within 24 h.$t$,
   NULL,
   $j$[{"label": "Premium salmon day", "offer_id": null}]$j$::jsonb),
  -- 13 trip_cards
  ('f7060000-7060-4706-8706-000000000014', 'trip_cards', 13, 'cream',
   $t$More in Iceland$t$, $t$More than one day?$t$, NULL,
   NULL,
   $j$[{"title": "Multi-day trips", "text": "Several days with one local guide, on salmon and trout rivers, with a lodge or your own base.", "photo": {"path": "iceland/salmon-day/photo-holaa-river.jpg", "alt": "Multi-day trips", "focus": "50% 50%"}, "tags": ["3–7 days", "Apr – Oct"], "species": "Salmon, trout, char", "meta": "Plan by your guide", "price_from_cents": null, "currency": "EUR", "price_unit": null, "offer_id": null, "link_href": null, "cta_label": "See multi-day trips"}, {"title": "Day trips from Reykjavík", "text": "Trout and char on lakes and spring creeks near Reykjavík. Hotel pickup.", "photo": {"path": "iceland/salmon-day/fish-arctic-char.jpg", "alt": "Day trips from Reykjavík", "focus": "50% 50%"}, "tags": ["Most popular", "Apr – Oct"], "species": "Brown trout, Arctic char", "meta": "1 day", "price_from_cents": 100000, "currency": "USD", "price_unit": "/ 2 anglers", "offer_id": null, "link_href": null, "cta_label": "See day trips"}]$j$::jsonb)
) AS s(id, type, position, background, eyebrow, heading, subtitle, body, items)
WHERE p.id = 'f7060000-7060-4706-8706-000000000000'
-- (id), not a bare DO NOTHING: (page_id, position) is DEFERRABLE and cannot be an arbiter.
ON CONFLICT (id) DO NOTHING;
