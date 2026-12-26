-- FA-7.25 — a section that uses a shared section may keep its own list.
--
-- Why: "Who takes you out" and "Good to know" have the same words on every page, but each page names
-- its own guides and asks its own questions. Until now a row held either its own content or a
-- reference, so those two sections were copied by hand and drifted apart.
--
-- What changes:
--   1. landing_sections_shared_has_no_content: a reference still holds no text, photos or form
--      texts; a `guide_portraits` or `faq` reference may hold its own `items`.
--   2. landing_sections_resolved: a reference draws its own items first, then the shared section's.
--      For every other type a reference has no items (the CHECK), so nothing changes there.
--   3. The seven shared sections every page of the pattern uses exist in every database, under the
--      ids production already has. Existing rows are left exactly as they are.
--
-- Additive: code from before this migration reads the view as it did.

ALTER TABLE public.landing_sections DROP CONSTRAINT landing_sections_shared_has_no_content;
ALTER TABLE public.landing_sections
  ADD CONSTRAINT landing_sections_shared_has_no_content CHECK (
    shared_section_id IS NULL
    OR (eyebrow IS NULL AND heading IS NULL AND subtitle IS NULL AND body IS NULL
        AND photos = '[]'::jsonb AND form_texts = '{}'::jsonb
        AND (items = '[]'::jsonb OR type IN ('guide_portraits', 'faq')))
  );

COMMENT ON COLUMN public.landing_sections.shared_section_id IS
  'The shared section (landing_shared_sections) whose content this row draws (FA-7.11); its own text columns are then empty. A guide_portraits or faq row may keep its own items: they are drawn before the shared ones (FA-7.25). NULL = the row holds its own content. Read through landing_sections_resolved.';

CREATE OR REPLACE VIEW public.landing_sections_resolved
  WITH (security_invoker = true) AS
SELECT
  s.id,
  s.page_id,
  s.type,
  s.position,
  s.visible,
  s.background,
  s.shared_section_id,
  CASE WHEN s.shared_section_id IS NULL THEN s.eyebrow  ELSE sh.eyebrow  END AS eyebrow,
  CASE WHEN s.shared_section_id IS NULL THEN s.heading  ELSE sh.heading  END AS heading,
  CASE WHEN s.shared_section_id IS NULL THEN s.subtitle ELSE sh.subtitle END AS subtitle,
  CASE WHEN s.shared_section_id IS NULL THEN s.body     ELSE sh.body     END AS body,
  CASE WHEN s.shared_section_id IS NULL THEN s.photos     ELSE COALESCE(sh.photos, '[]'::jsonb)     END AS photos,
  CASE WHEN s.shared_section_id IS NULL THEN s.items      ELSE s.items || COALESCE(sh.items, '[]'::jsonb) END AS items,
  CASE WHEN s.shared_section_id IS NULL THEN s.form_texts ELSE COALESCE(sh.form_texts, '{}'::jsonb) END AS form_texts,
  s.created_at,
  GREATEST(s.updated_at, sh.updated_at) AS updated_at
FROM public.landing_sections s
LEFT JOIN public.landing_shared_sections sh ON sh.id = s.shared_section_id;

INSERT INTO public.landing_shared_sections (id, name, type, eyebrow, heading, subtitle, body, items)
SELECT r.id, r.name, r.type, r.eyebrow, r.heading, r.subtitle, r.body, r.items
FROM jsonb_populate_recordset(NULL::public.landing_shared_sections, $fa725$[
    {"id": "66ca8947-2d2d-46d2-90a5-d88dd2c4459e", "name": "Get my suggestion", "type": "suggestion", "eyebrow": "Not sure which trip?", "heading": "Let a local guide pick the trip for you", "subtitle": "Tell us how many days, which fish and when. We pass it to a local guide and send you one suggestion that fits.", "items": [{"benefits": [{"icon": "clock", "text": "Then one trip, chosen by the guide.", "title": "A reply within 24 hours"}, {"icon": "list", "text": "All in one suggestion.", "title": "Guide, area and price"}, {"icon": "check", "text": "No obligation.", "title": "Free to ask"}], "button_note": "3 questions · about a minute", "button_label": "Get my suggestion"}]},
    {"id": "72c0eef1-0559-4d95-ba28-705f4b4507a3", "name": "How booking works v2", "type": "step_cards", "eyebrow": "Booking", "heading": "How booking works", "items": [{"text": "Dates, group size, target fish and experience.", "label": "Today", "title": "Tell us the basics"}, {"text": "A quick call or message to get the plan right.", "label": "Within 24 h", "title": "Contact"}, {"text": "The guide, the waters and the price of the guided days.", "label": "A few days", "title": "Your guide's plan"}, {"text": "This is our booking fee. You pay the rest to your guide.", "label": "After confirmation", "title": "Deposit once confirmed"}]},
    {"id": "b16e1ca8-af1f-4c58-80b4-8145663397d9", "name": "Guides", "type": "guide_portraits", "eyebrow": "Who takes you out", "heading": "Independent local guides", "subtitle": "You talk to the guide who takes you out.", "body": "Each trip is the guide's own offer. Your agreement is with the guide, who is responsible for what it includes. FjordAnglers books it on their behalf as an intermediary.", "items": []},
    {"id": "9ee01f3a-f9b3-4958-84e8-f468b7666b0c", "name": "FAQ", "type": "faq", "eyebrow": "Good to know", "heading": "Questions about your fishing trip", "subtitle": "The ones anglers ask us most.", "items": [{"answer": "Your guide. Each trip is the guide's own offer, and the guide is responsible for what it includes. FjordAnglers acts as an intermediary and books the trip on the guide's behalf. Your offer shows exactly what is included.", "question": "Who is responsible for the trip?"}]},
    {"id": "2a802178-d1f2-468b-9320-13d107693f26", "name": "One guide, start to finish", "type": "icon_cards", "eyebrow": "Why a local guide", "heading": "One guide, start to finish", "items": [{"icon": "person", "text": "You talk before the trip and fish together.", "title": "The same guide every day"}, {"icon": "water", "text": "For your dates and the fish you want.", "title": "Water picked for you"}, {"icon": "calendar", "text": "Guided days that fit your trip.", "title": "Built around you"}]},
    {"id": "451b6d6f-d88c-42c2-9869-2162572bd8ef", "name": "Accommodation", "type": "photo_split", "eyebrow": "Where you stay", "heading": "Accommodation is separate. Your guide can recommend where to stay.", "body": "Accommodation is booked and paid directly with the host. It is not part of the FjordAnglers offer.", "items": [{"photo": {"alt": "A private house by a river in South Iceland", "path": "shared/451b6d6f-d88c-42c2-9869-2162572bd8ef/78a8a17e-2bc0-40fa-bf68-353404668d9b.jpg", "focus": "50% 50%"}, "points": [{"text": "Private and self-catering. Good for groups.", "title": "A house by the water"}, {"text": "Often with breakfast. Good for couples.", "title": "A cabin or guesthouse"}, {"text": "Your guide plans the day around it.", "title": "Or keep your own base"}], "card_meta": null, "card_rows": [{"label": "Kitchen, Wi-Fi, washing", "value": "Typical", "approx": false, "currency": "EUR", "amount_cents": null}, {"label": "Water you fish", "value": "Often close by", "approx": false, "currency": "EUR", "amount_cents": null}], "note_text": "Your guide can recommend places.", "card_badge": "Example", "card_title": "A house for four", "note_title": "Booked and paid directly with the host"}]},
    {"id": "921d3dfd-23e1-4bf3-8f75-2d4c797d6033", "name": "Still not sure which trip fits?", "type": "cta_band", "heading": "Still not sure which trip fits?", "subtitle": "Tell us three things and we'll suggest one.", "items": [{"href": "#suggest", "label": "Get my suggestion"}]}
  ]$fa725$::jsonb) AS r
ON CONFLICT (id) DO NOTHING;
