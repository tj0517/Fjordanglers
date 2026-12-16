-- ═════════════════════════════════════════════════════════════════════════════
-- Lane C (FA-7.14) — country hubs on the CMS, local data only.
--
-- The hubs' own pages (landing_pages kind = 'hub' and their sections) are NOT here: the
-- migration 20261216030000_fa_714_hub_pages.sql builds them on every `supabase db reset` from the
-- destination_hubs rows the earlier migrations create, exactly as it does on production. This file
-- adds what makes every hub block visible locally on /norway: an active offer with species, a guide
-- on it, and a published review with consent (the angler quote's first source).
--
-- Fictional seed content: no real guide, angler or offer. No Storage files (a seed cannot upload).
-- ═════════════════════════════════════════════════════════════════════════════

INSERT INTO guides (
  id, full_name, slug, country, city, status, languages, fish_expertise, years_experience, bio,
  avatar_url, tagline
) VALUES (
  'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c701',
  'Oskar Seed', 'oskar-seed-norway', 'Norway', 'Alta', 'active',
  ARRAY['en'], ARRAY['atlantic salmon', 'sea trout'], 12,
  'Fictional seed guide (FA-7.14). Not a real person, not real content.',
  '/brand/profile-photo.png', 'Finnmark, salmon rivers'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO experience_pages (
  id, guide_id, experience_name, slug, country, region, status, price_from, currency,
  page_version, offer_mode, price_from_cents, price_to_cents, target_species,
  intro_text, season_months, min_days, max_days, max_anglers_per_guide, response_sla_hours,
  hero_image_url, gallery_image_urls, meta_title, meta_description
) VALUES (
  'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c702', 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c701',
  'Seed Salmon Days, Finnmark', 'seed-salmon-days-finnmark', 'Norway', 'Finnmark',
  'active', 1200, 'EUR',
  2, 'custom', 120000, 250000, ARRAY['Atlantic salmon', 'Sea trout'],
  'Guided salmon fishing on a Finnmark river. Fictional seed content (FA-7.14).',
  ARRAY[6, 7, 8], 2, 5, 2, 24,
  '/norway.jpg', ARRAY['/sweden.jpg'],
  'Seed Salmon Days, Finnmark', 'Fictional seed offer for the Norway hub (FA-7.14). Not real content.'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO experience_guides (experience_id, guide_id, role, status, show_on_page, sort_order)
VALUES ('c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c702', 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c701', 'primary', 'active', true, 0)
ON CONFLICT DO NOTHING;

INSERT INTO inquiries (id, angler_name, angler_email, angler_country, status, created_at, updated_at)
VALUES ('c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c703', 'Ingrid Seed', 'ingrid.seed@example.com', 'GB', 'new', now() - interval '40 days', now() - interval '40 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO reviews (id, inquiry_id, token, overall_rating, comment, submitted_at, experience_id, publish_consent, publish_consent_at)
VALUES (
  'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c704', 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c703', 'seed-review-token-fa-714', 5,
  'Two days on the river and a fish on the second evening. Fictional seed review (FA-7.14).',
  now() - interval '10 days', 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c702', true, now() - interval '10 days'
) ON CONFLICT (id) DO NOTHING;
