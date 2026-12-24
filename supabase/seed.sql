-- Minimal seed for FA-1.05 backfill testing.
-- Covers edge cases from the prod audit (2026-09-19):
--   external_offer_sent=true + offer_sent_at NULL  (24 prod rows like this)
--   offer_sent_at IS NOT NULL                      (1 prod row)
--   deposit_paid_at IS NOT NULL                    (0 prod rows — required by acceptance criteria)
--   status = 'lost'                                (63 prod rows)
--   messages: inbound + outbound, angler + guide counterparts
-- All UUIDs are v4 (version digit = 4, variant = 8).
-- Run the backfill migration manually after db reset to populate inquiry_events:
--   psql "$LOCAL_DB_URL" -f supabase/migrations/20261003000000_backfill_inquiry_events.sql

-- ─── Inquiries ───────────────────────────────────────────────────────────────

INSERT INTO inquiries (id, angler_name, angler_email, status, external_offer_sent, offer_sent_at, deposit_paid_at, created_at, updated_at)
VALUES
  -- external_offer_sent but no offer_sent_at: backfill must NOT emit offer.presented
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a101',
   'Alice Seed', 'alice@seed.test',
   'qualifying', true, NULL, NULL,
   '2026-06-01 10:00:00+00', '2026-06-01 10:00:00+00'),

  -- offer_sent_at present: backfill MUST emit offer.presented
  ('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a202',
   'Bob Seed', 'bob@seed.test',
   'offer_presented', false, '2026-07-15 12:00:00+00', NULL,
   '2026-07-01 10:00:00+00', '2026-07-15 12:00:00+00'),

  -- deposit_paid_at present: backfill MUST emit payment.received
  ('a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a303',
   'Carol Seed', 'carol@seed.test',
   'paid', false, '2026-07-20 12:00:00+00', '2026-07-25 14:00:00+00',
   '2026-07-10 10:00:00+00', '2026-07-25 14:00:00+00'),

  -- status='lost': backfill must NOT emit inquiry.lost (no timestamp — D-A1)
  ('a4a4a4a4-a4a4-4a4a-8a4a-a4a4a4a4a404',
   'Dave Seed', 'dave@seed.test',
   'lost', false, NULL, NULL,
   '2026-05-15 10:00:00+00', '2026-05-20 10:00:00+00'),

  -- plain inquiry for guide-counterpart message tests
  ('a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a505',
   'Eve Seed', 'eve@seed.test',
   'waiting_guide', false, NULL, NULL,
   '2026-08-01 10:00:00+00', '2026-08-01 10:00:00+00')
ON CONFLICT (id) DO NOTHING;

-- ─── Pre-existing app event (red proof: idempotency fix from tj review 19 IX) ─
-- Bob already has inquiry.created from source='app' (simulates a post-stage-1 inquiry).
-- After backfill, Bob must have exactly ONE inquiry.created, not two.

INSERT INTO inquiry_events (id, inquiry_id, type, actor_kind, channel, source, occurred_at, created_at, payload)
VALUES (
  'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c101',
  'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a202',
  'inquiry.created',
  'system',
  'app',
  'app',
  '2026-07-01 10:00:00+00',
  '2026-07-01 10:00:00+00',
  '{"source": "app"}'
) ON CONFLICT (id) DO NOTHING;

-- ─── Messages ────────────────────────────────────────────────────────────────

INSERT INTO messages (id, inquiry_id, channel, direction, counterpart, body, status, drafted_by, occurred_at, created_at)
VALUES
  -- inbound from angler (email)
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b101',
   'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a101',
   'email', 'inbound', 'angler',
   'I am interested in Iceland fishing.', 'received', NULL,
   '2026-06-01 11:00:00+00', '2026-06-01 11:00:00+00'),

  -- outbound to angler (email, drafted_by='admin')
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b202',
   'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a101',
   'email', 'outbound', 'angler',
   'Thank you for your inquiry!', 'sent', 'admin',
   '2026-06-02 09:00:00+00', '2026-06-02 09:00:00+00'),

  -- inbound from angler (whatsapp)
  ('b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b303',
   'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a505',
   'whatsapp', 'inbound', 'angler',
   'Still very interested!', 'received', NULL,
   '2026-08-02 10:00:00+00', '2026-08-02 10:00:00+00'),

  -- outbound to guide (email, drafted_by='admin') — tests guide counterpart path
  ('b4b4b4b4-b4b4-4b4b-8b4b-b4b4b4b4b404',
   'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a505',
   'email', 'outbound', 'guide',
   'Are you available for this inquiry?', 'sent', 'admin',
   '2026-08-01 12:00:00+00', '2026-08-01 12:00:00+00')
ON CONFLICT (id) DO NOTHING;

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-1.10 — coverage for /admin/weekly (all 8 numbers computable from this seed)
-- Dates are RELATIVE to now() in Europe/Warsaw ISO weeks (W0 = current week; each date is
-- `date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - N weeks + offset`), so the
-- "current + 4 previous weeks" window is never empty, whenever the seed is applied.
-- The five FA-1.05 rows above keep their fixed dates (backfill tests depend on them).
--
-- Hand-checkable totals (rates seeded below: 4.30 PLN/EUR, 0.90 EUR/USD):
--   commission to date = 300 EUR + 400 USD*0.90 = 660 EUR -> 2838.00 PLN
--   W-1: 3 inquiries (2 yes, 1 no), 1 attributed (gclid); ad spend 300.00 PLN
--   W-2: 4 inquiries (1 yes), 0 attributed; ad spend 210.00 PLN
--   W0 : 2 inquiries (1 yes, 1 unknown), 2 attributed (gclid + utm_medium=cpc); no ad spend
--   lost (90 d): price, no_guide, went_elsewhere, NULL code -> 1 each
-- Status vocabulary is the FA-1.03 one; s3 is 'paid' and s6 'completed' ON PURPOSE:
-- /admin/finances still filters status IN ('deposit_paid','completed') and misses 'paid'
-- (see docs/deferred-tasks.md, FA-1.10 rows). All UUIDs are v4.
-- ═════════════════════════════════════════════════════════════════════════════

INSERT INTO finance_settings (key, value) VALUES
  ('eur_pln_rate', '4.30'),
  ('usd_eur_rate', '0.90')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

INSERT INTO inquiries (
  id, angler_name, angler_email, status, qualified, priority, trip_country, source,
  gclid, utm, lost_reason_code,
  offer_deposit_eur, deposit_amount, deal_currency, deposit_paid_at,
  created_at, updated_at
) VALUES
  -- W0 ──────────────────────────────────────────────────────────────────────
  -- gclid attribution, qualified yes
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f101', 'Frida Weekly', 'frida@seed.test',
   'qualifying', 'yes', 'high', 'Iceland', 'web_form',
   'seed-gclid-1', NULL, NULL,
   NULL, NULL, 'EUR', NULL,
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '0 week' + interval '1 hour') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '0 week' + interval '1 hour') AT TIME ZONE 'Europe/Warsaw')),
  -- utm attribution only (no gclid), qualified unknown
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f202', 'Gunnar Weekly', 'gunnar@seed.test',
   'new', 'unknown', NULL, NULL, 'web_form',
   NULL, '{"utm_source":"google","utm_medium":"cpc","utm_campaign":"seed"}', NULL,
   NULL, NULL, 'EUR', NULL,
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '0 week' + interval '2 hours') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '0 week' + interval '2 hours') AT TIME ZONE 'Europe/Warsaw')),

  -- W-1 ─────────────────────────────────────────────────────────────────────
  -- booking, EUR, gclid, status 'paid' (finances filter misses it)
  ('f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f303', 'Helga Weekly', 'helga@seed.test',
   'paid', 'yes', 'high', 'Iceland', 'web_form',
   'seed-gclid-2', NULL, NULL,
   300, NULL, 'EUR', ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '1 week' + interval '2 days 12 hours') AT TIME ZONE 'Europe/Warsaw'),
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '1 week' + interval '1 hour') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '1 week' + interval '2 days 12 hours') AT TIME ZONE 'Europe/Warsaw')),
  -- lost with code 'price', qualified no
  ('f4f4f4f4-f4f4-4f4f-8f4f-f4f4f4f4f404', 'Ivar Weekly', 'ivar@seed.test',
   'lost', 'no', 'not_viable', 'Iceland', 'manual',
   NULL, NULL, 'price',
   NULL, NULL, 'EUR', NULL,
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '1 week' + interval '3 hours') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '1 week' + interval '1 day') AT TIME ZONE 'Europe/Warsaw')),
  -- lost with code 'no_guide', qualified yes
  ('f5f5f5f5-f5f5-4f5f-8f5f-f5f5f5f5f505', 'Jonas Weekly', 'jonas@seed.test',
   'lost', 'yes', 'medium', 'Norway', 'email',
   NULL, NULL, 'no_guide',
   NULL, NULL, 'EUR', NULL,
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '1 week' + interval '4 hours') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '1 week' + interval '2 days') AT TIME ZONE 'Europe/Warsaw')),

  -- W-2 ─────────────────────────────────────────────────────────────────────
  -- booking in USD (deposit_amount only), status 'completed' (finances filter counts it)
  ('f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f606', 'Kari Weekly', 'kari@seed.test',
   'completed', 'yes', 'high', 'New Zealand', 'web_form',
   NULL, NULL, NULL,
   NULL, 400, 'USD', ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '3 days 14 hours') AT TIME ZONE 'Europe/Warsaw'),
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '1 hour') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '3 days 14 hours') AT TIME ZONE 'Europe/Warsaw')),
  -- lost with code 'went_elsewhere'
  ('f7f7f7f7-f7f7-4f7f-8f7f-f7f7f7f7f707', 'Liv Weekly', 'liv@seed.test',
   'lost', 'no', 'not_viable', 'Spain', 'web_form',
   NULL, NULL, 'went_elsewhere',
   NULL, NULL, 'EUR', NULL,
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '2 hours') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '2 days') AT TIME ZONE 'Europe/Warsaw')),
  -- lost WITHOUT a reason code ("bez kodu")
  ('f8f8f8f8-f8f8-4f8f-8f8f-f8f8f8f8f808', 'Mats Weekly', 'mats@seed.test',
   'lost', 'unknown', NULL, NULL, 'whatsapp',
   NULL, NULL, NULL,
   NULL, NULL, 'EUR', NULL,
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '3 hours') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '2 days') AT TIME ZONE 'Europe/Warsaw')),
  -- still open, qualified unknown
  ('f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f909', 'Nora Weekly', 'nora@seed.test',
   'qualifying', 'unknown', 'medium', NULL, 'web_form',
   NULL, NULL, NULL,
   NULL, NULL, 'EUR', NULL,
   ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '4 hours') AT TIME ZONE 'Europe/Warsaw'), ((date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw') - interval '2 week' + interval '4 hours') AT TIME ZONE 'Europe/Warsaw'))
ON CONFLICT (id) DO NOTHING;

-- Ad spend: two different weeks (values are PLN straight from the column — decision T1).
INSERT INTO ad_campaigns (id, date, platform, campaign_name, spend, impressions, clicks, avg_cpc)
VALUES
  ('e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101', (date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw')::date - 7),
   'google_ads', 'Seed Iceland', 120.50, 4000, 80, 1.5063),
  ('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202', (date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw')::date - 6),
   'google_ads', 'Seed Iceland', 80.25, 3000, 60, 1.3375),
  ('e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e303', (date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw')::date - 5),
   'google_ads', 'Seed Norway', 99.25, 3500, 70, 1.4179),
  ('e4e4e4e4-e4e4-4e4e-8e4e-e4e4e4e4e404', (date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw')::date - 14),
   'google_ads', 'Seed Iceland', 150.00, 5000, 90, 1.6667),
  ('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e505', (date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw')::date - 13),
   'google_ads', 'Seed Norway', 60.00, 2000, 40, 1.5000)
ON CONFLICT (id) DO NOTHING;

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-1.22 — role accounts, one guide, and the agent's knowledge base
--
-- Until now this seed had no auth.users, no profiles and no guides at all, so there was
-- no way to prove an RLS policy locally: "the angler sees nothing" is worthless when no
-- angler exists. tj decision 22 Sep (option A): the accounts are fictional and live here.
--
-- LOCAL ONLY. Both passwords are the literal below, written down on purpose so a human
-- can sign in to the local stack. Nothing here ever reaches production — seed.sql is not
-- applied by `supabase db push`.
--
--   admin@seed.test  / seed-admin-password-2026    (profiles.role = 'admin')
--   angler@seed.test / seed-angler-password-2026   (profiles.role = 'angler')
--   staff@seed.test  / seed-staff-password-2026    (profiles.role = 'staff', FA-A.04)
--
-- The profiles rows are NOT inserted here: auth.users has an AFTER INSERT trigger
-- (public.handle_new_user) that creates them. Since FA-1.93 that trigger always creates an
-- 'angler' and ignores any role in raw_user_meta_data (users can edit their own metadata), so
-- the admin's and the staff's roles are set by the explicit UPDATEs right below the auth.users insert — the seed
-- runs as postgres, which the column grants on profiles do not restrict.
-- pgcrypto lives in the `extensions` schema (baseline line 33), hence the qualified calls.
-- All UUIDs are v4 (version digit = 4, variant = 8), like the rest of this file.
-- ═════════════════════════════════════════════════════════════════════════════

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES
  ('00000000-0000-0000-0000-000000000000',
   '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01',
   'authenticated', 'authenticated', 'admin@seed.test',
   extensions.crypt('seed-admin-password-2026', extensions.gen_salt('bf')),
   now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Adam Seed (admin)"}',
   now(), now(), '', '', '', ''),

  ('00000000-0000-0000-0000-000000000000',
   '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02',
   'authenticated', 'authenticated', 'angler@seed.test',
   extensions.crypt('seed-angler-password-2026', extensions.gen_salt('bf')),
   now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Anna Seed (angler)"}',
   now(), now(), '', '', '', ''),

  ('00000000-0000-0000-0000-000000000000',
   '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',
   'authenticated', 'authenticated', 'staff@seed.test',
   extensions.crypt('seed-staff-password-2026', extensions.gen_salt('bf')),
   now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Stefan Seed (staff)"}',
   now(), now(), '', '', '', '')
ON CONFLICT (id) DO NOTHING;

-- FA-1.93: the only place an admin is made in the seed. The trigger above created this row as 'angler'.
UPDATE public.profiles SET role = 'admin' WHERE id = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01';
UPDATE public.profiles SET role = 'staff' WHERE id = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03';

-- Identities: without them gotrue refuses a password sign-in, and the RLS proof would be
-- limited to faking claims with `SET LOCAL request.jwt.claims`.
INSERT INTO auth.identities (
  id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
) VALUES
  ('9d9d9d9d-9d9d-4d9d-8d9d-9d9d9d9d9d01',
   '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01',
   '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01',
   '{"sub":"9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01","email":"admin@seed.test","email_verified":true,"phone_verified":false}',
   'email', now(), now(), now()),

  ('9d9d9d9d-9d9d-4d9d-8d9d-9d9d9d9d9d02',
   '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02',
   '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02',
   '{"sub":"9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02","email":"angler@seed.test","email_verified":true,"phone_verified":false}',
   'email', now(), now(), now()),

  ('9d9d9d9d-9d9d-4d9d-8d9d-9d9d9d9d9d03',
   '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',
   '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',
   '{"sub":"9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03","email":"staff@seed.test","email_verified":true,"phone_verified":false}',
   'email', now(), now(), now())
ON CONFLICT (id) DO NOTHING;

-- One guide, so the `guide` knowledge entry has something to point at. Fictional.
-- avatar_url / google_* are read by the v2 offer page (FA-1.53): the rating line next to the
-- H1 and the mini-avatar in the widget. Fictional values, example.com so nothing resolves.
INSERT INTO guides (
  id, full_name, slug, country, city, status, languages, fish_expertise, years_experience, bio,
  avatar_url, google_rating, google_review_count, google_profile_url, association, response_time_hours
) VALUES (
  '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03',
  'Jon Seed', 'jon-seed-iceland', 'Iceland', 'Reykjavik', 'active',
  ARRAY['en', 'is'], ARRAY['atlantic salmon', 'brown trout'], 12,
  'Fictional seed guide. Not a real person, not real content.',
  '/about/krzychu.jpg', 4.8, 21, 'https://example.com/seed-google-profile-jon', 'SEED-ASSOC', 48
) ON CONFLICT (id) DO NOTHING;

-- ─── agent_knowledge — one entry of each kind (FA-1.22) ──────────────────────
-- The `instructions` body is a verbatim copy of STUB_PROMPT from
-- src/lib/ai/draft-reply-prompt.ts (lines 17-21). The constant is module-private, so SQL
-- cannot import it and a copy is the only option; FA-1.23 deletes the original once the
-- agent reads this table instead. tj decision 22 Sep (D-B).
INSERT INTO agent_knowledge (id, kind, country, guide_id, title, body, active, updated_by)
VALUES
  ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d101',
   'instructions', NULL, NULL,
   'Draft-reply instructions (stub)',
   'You are the FjordAnglers reply assistant.

Draft a warm, professional reply to the angler''s most recent message.
Use the conversation history and knowledge files provided.
Return only the reply text — no subject line, no greeting scaffold, no commentary.',
   true, '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'),

  ('d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d202',
   'tone', NULL, NULL,
   'Tone of voice',
   'Warm, direct, no marketing jargon. Short sentences. Never promise a date or a price
that is not in the thread. Fictional seed content.',
   true, '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'),

  ('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d303',
   'destination', 'Iceland', NULL,
   'Iceland — basics',
   'Season runs June to September. Licences are arranged by the guide. Fictional seed
content — the real text arrives with FA-1.17 / FA-1.26, typed by tj in the panel.',
   true, '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'),

  ('d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d404',
   'guide', NULL, '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03',
   'Jon Seed — rates and style',
   'Rates as prose, per O-21: 450 EUR per day for two anglers, boat and gear included.
Fishes the south-west rivers. Fictional seed content.',
   true, '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01')
ON CONFLICT (id) DO NOTHING;

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-1.36 — category A coverage for /admin/data-gaps ("booking without a payment date")
--
-- Every other gap category (B: zero amount, C: offer without a date, D: loss without a
-- code) already has at least one row above (Kari Weekly / f6…, Alice Seed / a1…, Mats
-- Weekly / f8…). Category A had none: no seed row reached a booked state with
-- deposit_paid_at left null. `stage_reached` is settable directly on INSERT — the
-- "must advance" trigger only fires on UPDATE OF stage_reached (baseline line 2634) — so
-- this row also doubles as the round-2 red proof case: `status` alone (still
-- 'awaiting_payment') would miss it; `stage_reached` already reads 'deposit_paid'.
-- ═════════════════════════════════════════════════════════════════════════════

INSERT INTO inquiries (
  id, angler_name, angler_email, status, stage_reached, deposit_paid_at, created_at, updated_at
) VALUES (
  'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f010', 'Otto Gap', 'otto@seed.test',
  'awaiting_payment', 'deposit_paid', NULL,
  '2026-07-05 10:00:00+00', '2026-07-05 10:00:00+00'
) ON CONFLICT (id) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════════
-- FA-1.50 — offer pages for the offer-centric schema (fictional, synthetic)
--
-- Three pages: NZ (active, guide), Iceland (active, guide), a draft with no guide — each
-- with at least one option — and a second fictional guide, so a second `primary` can be
-- attempted in a red proof. All UUIDs are v4.
--
-- FA-1.53 (tj, 2026-10-07) adds the offer-page fixture the v2 template needs to render:
-- `experience_guides` (one active primary per active page) and `experience_prices` (NZ only),
-- plus the v2 columns on the two active pages. `experience_slug_aliases` stays unseeded.
-- Two consequences of seeding tables the migration also backfills:
--   • Nothing here relies on the backfill. On `supabase db reset` the migration runs BEFORE
--     this file, so its backfill never sees these rows — `offer_mode`, `price_from_cents`
--     and the option `kind`/`currency` are therefore written out in full below, not inherited.
--   • FA-1.50's verification re-runs the BACKFILL-BEGIN … BACKFILL-END block of
--     20261007000000_experience_offer_centric_expand.sql by hand after the seed. Its
--     `experience_guides` INSERT is now a no-op for both active pages (ON CONFLICT DO NOTHING
--     over the rows below), so the count check still matches but no longer demonstrates that
--     the backfill inserts anything. Use a page added after the seed for that.
-- No `guide_price_override_cents` anywhere: the public read policy on `experience_guides` is
-- wider than what the page may show (docs/deferred-tasks.md, FA-1.50), so the seed does not
-- put an override on a row anon can read.
-- ════════════════════════════════════════════════════════════════════════════

INSERT INTO guides (
  id, full_name, slug, country, city, status, languages, fish_expertise, years_experience, bio,
  avatar_url, google_rating, google_review_count, google_profile_url, association, response_time_hours
) VALUES (
  '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04',
  'Hana Seed', 'hana-seed-new-zealand', 'New Zealand', 'Queenstown', 'active',
  ARRAY['en'], ARRAY['brown trout', 'rainbow trout'], 9,
  'Fictional seed guide. Not a real person, not real content.',
  '/brand/profile-photo.png', 4.9, 37, 'https://example.com/seed-google-profile-hana', 'SEED-ASSOC', 24
) ON CONFLICT (id) DO NOTHING;

-- Both active pages are on page_version = 2, so the v2 template renders them as soon as
-- EXPERIENCE_V2_ENABLED is on. NZ is the `fixed` variant (calculator over experience_prices);
-- Iceland is `custom` (a price range, no calculator) — offer_mode is written out because the
-- migration's backfill runs before this file and never sees these rows.
-- price_from_cents mirrors what that backfill would have made of price_from; the v2 `fixed`
-- page ignores it and prices from experience_prices (its semantics are unresolved —
-- docs/deferred-tasks.md, FA-1.50). The `custom` page is the one that shows it, as stored.
INSERT INTO experience_pages (
  id, guide_id, experience_name, slug, country, region, status, price_from, currency,
  page_version, offer_mode, price_from_cents, price_to_cents,
  intro_text, skill_level, season_months, includes,
  min_days, max_days, max_anglers_per_guide, response_sla_hours,
  hero_image_url, gallery_image_urls, meta_title, meta_description
)
VALUES
  ('e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101', '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04',
   'Seed Backcountry Day, South Island', 'seed-backcountry-day-nz', 'New Zealand', 'Otago',
   'active', 650, 'NZD',
   2, 'fixed', 65000, NULL,
   'Sight-fishing for wild brown trout in clear backcountry water. Full day, one or two anglers. Fictional seed content.',
   3, ARRAY[10, 11, 12, 1, 2, 3, 4], ARRAY['Guide service', 'Gear and flies included', 'Lunch on the river'],
   1, 3, 2, 24,
   '/hero.jpg',
   ARRAY['/about/gallery-1.jpg', '/about/gallery-2.jpg', '/about/gallery-3.jpg', '/about/gallery-4.jpg', '/brand/guide-fishing.jpg'],
   'Seed Backcountry Day, South Island', 'Fictional seed page for the v2 offer template. Not real content.'),
  ('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202', '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03',
   'Seed Salmon Week, South-West Iceland', 'seed-salmon-week-iceland', 'Iceland', 'South-West',
   'active', 450.50, 'EUR',
   2, 'custom', 45050, 320000,
   'Multi-day salmon fishing on a private beat in South-West Iceland. Planned around your dates. Fictional seed content.',
   2, ARRAY[6, 7, 8, 9], ARRAY['Guide service', 'Transfers from Reykjavik'],
   3, 7, 2, 48,
   '/iceland.jpg',
   ARRAY['/norway.jpg', '/sweden.jpg', '/brand/hero-fjord.jpg'],
   'Seed Salmon Week, South-West Iceland', 'Fictional seed page for the v2 offer template, custom mode. Not real content.'),
  ('e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e303', NULL,
   'Seed Draft Page, Finland', 'seed-draft-finland', 'finland', 'Lapland',
   'draft', 300, 'EUR',
   1, 'fixed', 30000, NULL,
   NULL, NULL, '{}', '{}',
   1, NULL, 2, 24,
   NULL, '{}', NULL, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO experience_page_options (id, experience_page_id, sort_order, label, price_from)
VALUES
  ('e4e4e4e4-e4e4-4e4e-8e4e-e4e4e4e4e401', 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101', 0, 'Full day, two anglers', 650),
  ('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e502', 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202', 0, 'Day trip from Reykjavik', 450.50),
  ('e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e603', 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202', 1, 'Lodge week', 3200),
  ('e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e704', 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e303', 0, 'Draft option', 300)
ON CONFLICT (id) DO NOTHING;

-- ─── experience_prices — the NZ (`fixed`) page only (FA-1.53) ────────────────
-- Guide prices, excluding the FA fee; the angler sees guide_price_cents × (1 + fee_pct = 0.20),
-- computed, never stored (O-31). Amounts are chosen so the 20% divides to a whole cent, which
-- is what the widget's "Total / Deposit / Balance" lines add up from.
--   (1 day, 1 angler)  900.00 → total 1 080.00   ← the minimum total, i.e. the "from" price
--   (1 day, 2 anglers) 1 250.00 → total 1 500.00
--   (2 days, 2 anglers) 2 400.00 → total 2 880.00
-- The fourth row is deliberately EXPIRED (season 2024): a reader of getExperienceV2() must be
-- able to see that "current by valid_from/valid_to" is filtered, not merely asserted. It shares
-- (days, anglers) with the undated row above it, which the UNIQUE constraint allows because
-- valid_from differs (NULLS NOT DISTINCT only collapses two *undated* rows).
-- Iceland gets no rows on purpose: `custom` has no price table, and that is also the empty
-- state ("no price rows") the v2 calculator has to survive.
INSERT INTO experience_prices (id, experience_id, days, anglers, guide_price_cents, currency, valid_from, valid_to)
VALUES
  ('e8e8e8e8-e8e8-4e8e-8e8e-e8e8e8e8e801', 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101', 1, 1,  90000, 'NZD', NULL, NULL),
  ('e8e8e8e8-e8e8-4e8e-8e8e-e8e8e8e8e802', 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101', 1, 2, 125000, 'NZD', NULL, NULL),
  ('e8e8e8e8-e8e8-4e8e-8e8e-e8e8e8e8e803', 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101', 2, 2, 240000, 'NZD', NULL, NULL),
  ('e8e8e8e8-e8e8-4e8e-8e8e-e8e8e8e8e804', 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101', 1, 2, 100000, 'NZD', '2024-01-01', '2024-12-31')
ON CONFLICT (id) DO NOTHING;

-- ─── experience_guides — one active primary per active page (FA-1.53) ───────
-- Inserted after experience_prices: the override trigger reads the base price row. No override
-- is set here (see the block header), so the trigger returns early either way.
INSERT INTO experience_guides (experience_id, guide_id, role, status, show_on_page, sort_order)
VALUES
  ('e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101', '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04', 'primary', 'active', true, 0),
  ('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202', '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03', 'primary', 'active', true, 0)
ON CONFLICT DO NOTHING;

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-1.68 — testimonials (FA-1.69 builds the banner on these two)
-- One Trustpilot testimonial for New Zealand (trip_country in the experience_pages format)
-- and one general testimonial sent directly. Both active, both with consent recorded — the
-- table refuses an active row without consent. Quotes, names and the link are fictional;
-- the Trustpilot URL is the company page, standing in for a review link. No photo: a seed
-- cannot put a file into Storage.
-- ═════════════════════════════════════════════════════════════════════════════
INSERT INTO testimonials (id, quote, author_name, author_country, trip_country, rating,
                          source, source_url, consent_confirmed_at, consent_note,
                          is_active, sort_order)
VALUES
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a168',
   'Three days on the Tongariro with a guide who knew every pool. Booking through FjordAnglers took one e-mail.',
   'Marek', 'PL', 'New Zealand', 5,
   'trustpilot', 'https://www.trustpilot.com/review/fjordanglers.com',
   now(), 'SEED — fictional. Consent by e-mail.', true, 0),
  ('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a268',
   'They found us a guide for the week we could travel, and the price was the price.',
   'Jonas', 'DE', NULL, 5,
   'direct', NULL,
   now(), 'SEED — fictional. Consent by reply to our e-mail.', true, 1)
ON CONFLICT (id) DO NOTHING;

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-7.01 — pages built from sections, for local tests
-- /iceland/example — visible, one visible rich_text section and one hidden one (the hidden one
-- must not reach the public page; the admin preview shows it).
-- /iceland/example-hidden — hidden page with one section: 404 for the public, admin preview only.
-- No photos: a seed cannot put a file into Storage. Copy is placeholder text for local use only.
-- ═════════════════════════════════════════════════════════════════════════════
INSERT INTO landing_pages (id, hub_slug, slug, meta_title, meta_description, h1, hero_description,
                           cta_label, cta_href, visible)
VALUES
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a17010', 'iceland', 'example',
   'Example page — Iceland', 'SEED — a visible page built from sections, for local tests of FA-7.01.',
   'Example page', 'SEED — the hero description of a visible page.',
   'Send an inquiry', '#inquiry', true),
  ('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a27010', 'iceland', 'example-hidden',
   'Hidden example — Iceland', 'SEED — a hidden page: 404 for the public, admin preview only.',
   'Hidden example page', NULL,
   NULL, NULL, false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, body)
VALUES
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a17011', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a17010',
   'rich_text', 0, true, 'cream', 'About this trip', 'A visible section',
   E'SEED — the first paragraph of a **visible** section.\n\nA second paragraph with [a link](/iceland).'),
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a17012', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a17010',
   'rich_text', 1, false, 'grain', NULL, 'A hidden section',
   'SEED — a hidden section on a visible page. The public must never see this text.'),
  ('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a27011', 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a27010',
   'rich_text', 0, true, 'cream', NULL, 'Section of a hidden page',
   'SEED — a section on a hidden page. The public must never see this text.')
ON CONFLICT (id) DO NOTHING;

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-7.04 — /iceland/day-trips for local tests. The page and its sections come from the migration
-- 20261206000000_fa_704_iceland_day_trips_page.sql (hidden, offer pointers empty, guides by prod
-- id — none of which exist here). The seed does NOT insert the page; it only points the sections'
-- guide and offer references at the seed rows, so the preview draws the guides and the form:
--   guides  Jon Seed (Iceland) and Hana Seed (NZ)
--   offers  Classic → e2e2… (Iceland, active, custom) · Big fish → e1e1… (NZ, active, fixed)
-- Each UPDATE matches the migration's fixed section id; with no such row it changes nothing.
-- ═════════════════════════════════════════════════════════════════════════════
UPDATE landing_sections
SET items = '[{"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03"},
              {"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04"}]'::jsonb
WHERE id = 'f7040000-7040-4704-8704-000000000006' AND type = 'guide_portraits';

-- FA-7.05 — the map waters of day-trips come from the migration 20261207010000 (7 waters, guides by
-- prod id, none of which exist here). Jon Seed fishes Þingvallavatn and Sog (his former interim
-- "waters" line in "Your guides"), so the local cards and portraits show a guide. Matches the
-- migration's fixed water ids; with no such row it changes nothing.
UPDATE map_waters
SET guide_ids = ARRAY['9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03']::uuid[]
WHERE id IN ('f7050000-7050-4705-8705-000000000001', 'f7050000-7050-4705-8705-000000000003');

UPDATE landing_sections
SET items = jsonb_set(jsonb_set(items,
              '{0,offer_id}', '"e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202"'),
              '{1,offer_id}', '"e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101"')
WHERE id IN ('f7040000-7040-4704-8704-000000000002', 'f7040000-7040-4704-8704-000000000015')
  AND type IN ('trip_cards', 'inquiry_form');

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-7.06 — /iceland/salmon-day for local tests. The page and its sections come from the migration
-- 20261208000000_fa_706_iceland_salmon_day_page.sql (hidden, no guide, offer pointer empty, no weeks).
-- The seed does NOT insert the page; it points the guide and the form at the seed rows and adds two
-- fictional weeks — one without a price, one with — so the preview draws the guide card, the form
-- and both kinds of week:
--   guide  Jon Seed (Iceland) · offer  Premium salmon day → e2e2… (Seed Salmon Week, Iceland, active)
-- Each UPDATE matches the migration's fixed section id; with no such row it changes nothing.
-- ═════════════════════════════════════════════════════════════════════════════
UPDATE landing_sections
SET items = '[{"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03", "waters": null}]'::jsonb
WHERE id = 'f7060000-7060-4706-8706-000000000005' AND type = 'guide_portraits';

UPDATE landing_sections
SET items = jsonb_set(items, '{0,offer_id}', '"e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202"')
WHERE id = 'f7060000-7060-4706-8706-000000000013' AND type = 'inquiry_form';

UPDATE landing_sections
SET items = jsonb_set(items, '{0,weeks}', '[
  {"label": "SEED 20–26 Jun", "price_from_cents": null, "currency": "EUR", "note": "SEED — a week without a price"},
  {"label": "SEED 18–24 Jul", "price_from_cents": 120000, "currency": "EUR", "note": "SEED — peak week"}
]'::jsonb)
WHERE id = 'f7060000-7060-4706-8706-000000000003' AND type = 'salmon_weeks';

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-7.08 — /iceland/multi-day for local tests. As for day-trips above: the page and its sections
-- come from the migration 20261209010000_fa_708_iceland_multi_day_page.sql (hidden, plan guides
-- and offers empty, "Your guides" by prod id — none of which exist here). The seed only points them
-- at the seed rows, so the preview draws the plans, the guides and a plan with an offer:
--   every sample plan → Jon Seed (Iceland); plan 1 → offer Classic e2e2… and a price
--   "Your guides" → Jon Seed
-- Each UPDATE matches the migration's fixed section id; with no such row it changes nothing.
-- ═════════════════════════════════════════════════════════════════════════════
UPDATE landing_sections
SET items = jsonb_set(items, '{0,plans}', (
      SELECT jsonb_agg(
               CASE WHEN p.ord = 1
                    THEN p.plan || '{"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03",
                                     "offer_id": "e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202",
                                     "price_from_cents": 400000}'::jsonb
                    ELSE p.plan || '{"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03"}'::jsonb
               END ORDER BY p.ord)
      FROM jsonb_array_elements(items -> 0 -> 'plans') WITH ORDINALITY AS p(plan, ord)))
WHERE id = 'f7080000-7080-4708-8708-000000000002' AND type = 'sample_plans';

UPDATE landing_sections
SET items = '[{"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03"}]'::jsonb
WHERE id = 'f7080000-7080-4708-8708-000000000005' AND type = 'guide_portraits';

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-7.07 — /iceland/trips for local tests. As for the pages above: the page and its sections come
-- from the migration 20261210000000_fa_707_iceland_trips_page.sql (hidden, trip cards by link,
-- "Independent local guides" by prod id and the journal card by a prod post id — none of which
-- exist here). The seed adds two fictional Iceland posts — one published, one a draft — and points
-- the sections at seed rows, so the preview draws the guides and the journal, and the draft's card
-- shows that an unpublished post is not drawn:
--   "Independent local guides" → Jon Seed · journal → SEED draft, then SEED published
-- Each UPDATE matches the migration's fixed section id; with no such row it changes nothing.
-- ═════════════════════════════════════════════════════════════════════════════
INSERT INTO blog_posts (id, slug, title, seo_title, description, body_md, image_url, image_alt, category, country, status, published_at)
VALUES
  ('b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b701', 'seed-iceland-month-by-month',
   'SEED — When to fish in Iceland: month by month', 'SEED — When to fish in Iceland',
   'SEED — what fishes well from April to October.',
   E'SEED — a published post for the journal cards of /iceland/trips.\n\nApril to October.',
   '/iceland.jpg', 'A river in Iceland', 'Seasons', 'Iceland', 'published', '2026-12-01T09:00:00Z'),
  ('b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b702', 'seed-iceland-licences-draft',
   'SEED DRAFT — How fishing licences work in Iceland', 'SEED DRAFT — Fishing licences in Iceland',
   'SEED — a draft, complete in every field: only its status keeps its card off the page.',
   'SEED — a draft. Its card must never be drawn.',
   '/iceland.jpg', 'A river in Iceland', 'Planning', 'Iceland', 'draft', '2026-12-02T09:00:00Z')
ON CONFLICT (id) DO NOTHING;

UPDATE landing_sections
SET items = '[{"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03"}]'::jsonb
WHERE id = 'f7070000-7070-4707-8707-000000000004' AND type = 'guide_portraits';

UPDATE landing_sections
SET items = '[{"post_id": "b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b702"},
              {"post_id": "b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b701"}]'::jsonb
WHERE id = 'f7070000-7070-4707-8707-000000000009' AND type = 'blog_cards';

-- ═════════════════════════════════════════════════════════════════════════════
-- Design pass of /iceland/day-trips (tj 2026-12-08, passes 2–4) — so a fresh local database shows
-- the page in its full look. Sample words and photos only (the page's own Storage folder), no
-- production data, no real reviews (the rating is the seed testimonial above):
--   "What kind of day?"  subtitle · "Planned by" Jon / Hana · Premium salmon → /iceland/salmon-day ·
--                        the pop-up gallery, four points and "Ask about this day" on Classic and Big fish
--   sidebar             promises (Stripe first)
--   "What you fish for" two or three photos per species
--   "Want more than one day?"  the /iceland/trips cards for the salmon day and multi-day
--   "From the journal"  a blog_cards section after it (the SEED posts of FA-7.07 above)
--   the waters          a description and a photo per water
-- Each statement matches a fixed id from the migrations; with no such row it changes nothing.
-- Runs after the FA-7.04 offer pointers above, so the trip cards keep them.
-- ═════════════════════════════════════════════════════════════════════════════
UPDATE landing_sections
SET subtitle = NULL,
    items = $j$[
    {
        "facts": [
            "South & West Iceland",
            "1 day",
            "1–3 anglers per guide",
            "April – October",
            "Gear available"
        ],
        "cta_note": "Licence and gear included · price set by your guide",
        "currency": "USD",
        "footnote": "No payment until your guide confirms the date.",
        "promises": [
            "Secure payment through Stripe",
            "Deposit only after your guide confirms the date",
            "We answer within 24 h"
        ],
        "price_unit": "/ 2 anglers",
        "price_label": "From",
        "price_from_cents": 100000
    }
]$j$::jsonb
WHERE id = 'f7040000-7040-4704-8704-000000000001' AND type = 'offer_summary';

UPDATE landing_sections
SET subtitle = 'Pick the kind of day you want — each one is planned and run by a local guide.',
    items = $j$[
    {
        "meta": "1 day · hotel pickup",
        "tags": [
            "Most popular",
            "Apr - Oct"
        ],
        "text": "Lakes and spring-fed streams close to Reykjavík. Plenty of action, good for beginners and families.",
        "photo": {
            "alt": "Classic",
            "path": "iceland/day-trips/fish-arctic-char.jpg",
            "focus": "50% 50%"
        },
        "title": "Classic",
        "photos": [
            {
                "alt": "A lake under a waterfall",
                "path": "iceland/day-trips/PLACEHOLDER-lake-waterfall.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "An Arctic char in the net",
                "path": "iceland/day-trips/fish-arctic-char.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "A brown trout before release",
                "path": "iceland/day-trips/fish-brown-trout.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "A clear river",
                "path": "iceland/day-trips/PLACEHOLDER-not-iceland-forest-river.jpg",
                "focus": "50% 50%"
            }
        ],
        "details": [
            {
                "text": "Lakes and spring-fed rivers within an hour of Reykjavík — Þingvallavatn, Sog, Hólaá.",
                "label": "The water"
            },
            {
                "text": "Brown trout and Arctic char, on the fly. Catch and release on most waters.",
                "label": "What you catch"
            },
            {
                "text": "Pick-up at 8, about seven hours on the water with lunch by the river, back in town by evening.",
                "label": "A typical day"
            },
            {
                "text": "Anyone with a rod: first-timers learn the cast, experienced anglers fish the hard water.",
                "label": "Who it suits"
            }
        ],
        "species": "Brown trout, Arctic char",
        "currency": "USD",
        "guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03",
        "offer_id": "e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202",
        "ask_label": "Ask about this day",
        "cta_label": "Check dates",
        "link_href": null,
        "price_unit": "/ 2 anglers",
        "price_from_cents": 100000
    },
    {
        "meta": "1 day · hotel pickup",
        "tags": [
            "Experienced",
            "Apr - Oct"
        ],
        "text": "Sea trout and big brown trout on rivers like the West Rangá trout beat. Fewer fish, a real shot at a trophy.",
        "photo": {
            "alt": "Big fish",
            "path": "iceland/day-trips/fish-big-brown-trout.jpg",
            "focus": "50% 50%"
        },
        "title": "Big fish",
        "photos": [
            {
                "alt": "A big brown trout",
                "path": "iceland/day-trips/fish-big-brown-trout.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "A river in a canyon",
                "path": "iceland/day-trips/photo-canyon-river-iceland.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "A fjord at dawn",
                "path": "iceland/day-trips/PLACEHOLDER-not-iceland-norway-fjord.jpg",
                "focus": "50% 50%"
            }
        ],
        "details": [
            {
                "text": "The big-fish lakes and the spring creeks where the trout grow largest.",
                "label": "The water"
            },
            {
                "text": "Large brown trout — fish over 70 cm are possible. Catch and release.",
                "label": "What you catch"
            },
            {
                "text": "An early start for the first light, long sessions on few spots, lunch on the bank.",
                "label": "A typical day"
            },
            {
                "text": "Anglers who can cast well and want one big fish more than many small ones.",
                "label": "Who it suits"
            }
        ],
        "species": "Brown trout, sea trout",
        "currency": "USD",
        "guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04",
        "offer_id": "e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101",
        "ask_label": "Ask about this day",
        "cta_label": "Check dates",
        "link_href": null,
        "price_unit": "/ 2 anglers",
        "price_from_cents": null
    },
    {
        "meta": "1 day · price by week",
        "tags": [
            "Jun - Sep",
            "Ytri Rangá"
        ],
        "text": "A day on Ytri Rangá and other top salmon rivers, on a beat with fixed rods. Has its own page.",
        "photo": {
            "alt": "Premium salmon",
            "path": "iceland/day-trips/fish-salmon-net.jpg",
            "focus": "50% 50%"
        },
        "title": "Premium salmon",
        "species": "Atlantic salmon",
        "currency": "USD",
        "offer_id": null,
        "cta_label": "See salmon day",
        "link_href": "/iceland/salmon-day",
        "price_unit": "/ rod",
        "price_from_cents": null
    }
]$j$::jsonb
WHERE id = 'f7040000-7040-4704-8704-000000000002' AND type = 'trip_cards';

UPDATE landing_sections
SET subtitle = NULL,
    items = $j$[
    {
        "name": "Brown trout",
        "text": "The main target on day trips. Wild fish in lakes and spring-fed rivers, often bigger than anglers expect.",
        "photos": [
            {
                "alt": "Brown trout",
                "path": "iceland/day-trips/fish-brown-trout.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "A big brown trout",
                "path": "iceland/day-trips/fish-big-brown-trout.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "A trout river",
                "path": "iceland/day-trips/PLACEHOLDER-not-iceland-forest-river.jpg",
                "focus": "50% 50%"
            }
        ],
        "season": "Apr – Oct"
    },
    {
        "name": "Arctic char",
        "text": "Iceland's native fish, strong in the lakes near Reykjavík. Hardest to catch in late summer, when it spawns.",
        "photos": [
            {
                "alt": "Arctic char",
                "path": "iceland/day-trips/fish-arctic-char.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "A char lake",
                "path": "iceland/day-trips/PLACEHOLDER-lake-waterfall.jpg",
                "focus": "50% 50%"
            }
        ],
        "season": "Apr – Jul"
    },
    {
        "name": "Atlantic salmon",
        "text": "From about 20 June. Salmon water costs more, because the licences do.",
        "photos": [
            {
                "alt": "Atlantic salmon",
                "path": "iceland/day-trips/fish-salmon-net.jpg",
                "focus": "50% 50%"
            },
            {
                "alt": "A salmon river in a canyon",
                "path": "iceland/day-trips/photo-canyon-river-iceland.jpg",
                "focus": "50% 50%"
            }
        ],
        "season": "late Jun – Sep"
    },
    {
        "name": "Sea trout",
        "text": "Sea-run browns. Late summer and autumn are the best time for size.",
        "photos": [
            {
                "alt": "Sea trout",
                "path": "iceland/day-trips/fish-sea-trout.jpg",
                "focus": "50% 50%"
            }
        ],
        "season": "Jul – Oct"
    }
]$j$::jsonb
WHERE id = 'f7040000-7040-4704-8704-000000000005' AND type = 'species_cards';

UPDATE landing_sections
SET subtitle = NULL,
    items = $j$[
    {
        "meta": "1 day · top salmon rivers",
        "tags": [
            "Late Jun - Sep",
            "South Iceland"
        ],
        "text": "Atlantic salmon on rivers like Ytri Rangá, with a local guide who holds the rods. For experienced anglers after salmon.",
        "photo": {
            "alt": "A salmon river in a canyon in South Iceland",
            "path": "iceland/day-trips/photo-canyon-river-iceland.jpg",
            "focus": "50% 50%"
        },
        "title": "Premium Salmon Day",
        "species": "Atlantic salmon",
        "currency": "EUR",
        "offer_id": null,
        "cta_label": "View trip",
        "link_href": "/iceland/salmon-day",
        "price_unit": "/ rod",
        "price_from_cents": null
    },
    {
        "meta": "3–7 days · one guide",
        "tags": [
            "Apr - Oct",
            "All Iceland"
        ],
        "text": "One guide plans the water, the licences and where you stay, around your dates. For a trip built around fishing.",
        "photo": {
            "alt": "A lake at dusk",
            "path": "iceland/day-trips/PLACEHOLDER-not-iceland-finland-lake.jpg",
            "focus": "50% 50%"
        },
        "title": "Multi-Day Trips",
        "species": "Brown trout, Arctic char, salmon",
        "currency": "EUR",
        "offer_id": null,
        "cta_label": "View trip",
        "link_href": "/iceland/multi-day",
        "price_unit": "/ person",
        "price_from_cents": null
    }
]$j$::jsonb
WHERE id = 'f7040000-7040-4704-8704-000000000016' AND type = 'trip_cards';

INSERT INTO landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, items)
SELECT 'f7040000-7040-4704-8704-000000000017', p.id, 'blog_cards', 16, true, 'cream', 'Read before you go', 'From the journal', $j$[{"post_id": "b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b702"}, {"post_id": "b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b701"}]$j$::jsonb
  FROM landing_pages p WHERE p.hub_slug = 'iceland' AND p.slug = 'day-trips'
ON CONFLICT (id) DO NOTHING;

UPDATE map_waters SET description = 'Iceland''s largest natural lake, inside Þingvellir National Park. Big brown trout in spring and Arctic char all summer.', photos = $j$[{"alt": "Arctic char from Þingvallavatn", "path": "iceland/day-trips/fish-arctic-char.jpg", "focus": "50% 50%"}]$j$::jsonb WHERE id = 'f7050000-7050-4705-8705-000000000001';
UPDATE map_waters SET description = 'A small, sheltered lake south of Þingvallavatn. Quiet water with brown trout and char, good for a first day on the fly.', photos = $j$[{"alt": "Brown trout from Villingavatn", "path": "iceland/day-trips/fish-big-brown-trout.jpg", "focus": "50% 50%"}]$j$::jsonb WHERE id = 'f7050000-7050-4705-8705-000000000002';
UPDATE map_waters SET description = 'The river that drains Þingvallavatn. Strong current and some of the biggest brown trout within an hour of Reykjavík.', photos = $j$[{"alt": "Brown trout from the Sog", "path": "iceland/day-trips/fish-brown-trout.jpg", "focus": "50% 50%"}]$j$::jsonb WHERE id = 'f7050000-7050-4705-8705-000000000003';
UPDATE map_waters SET description = 'A clear, slow river through open grassland. Char and trout, easy wading, room to cast.', photos = $j$[{"alt": "Hólaá river", "path": "iceland/multi-day/photo-holaa-river.jpg", "focus": "50% 60%"}]$j$::jsonb WHERE id = 'f7050000-7050-4705-8705-000000000004';
UPDATE map_waters SET description = 'A spring-fed creek known for very large brown trout. Small water, careful casting, catch and release.', photos = $j$[{"alt": "Trout from Minnivallalækur", "path": "iceland/day-trips/fish-sea-trout.jpg", "focus": "50% 40%"}]$j$::jsonb WHERE id = 'f7050000-7050-4705-8705-000000000005';
UPDATE map_waters SET description = 'One of Iceland''s best-known salmon rivers, with a sea trout run in late summer.', photos = $j$[{"alt": "Salmon from the West Rangá", "path": "iceland/day-trips/fish-salmon-net.jpg", "focus": "50% 50%"}]$j$::jsonb WHERE id = 'f7050000-7050-4705-8705-000000000006';

-- Design pass 5 — "At a glance" icons on day-trips (cream 3D cards), by the fact's label.
UPDATE landing_sections s
SET items = (SELECT jsonb_agg(it || jsonb_build_object('icon', CASE it->>'label'
                WHEN 'Pickup' THEN 'pin' WHEN 'Day length' THEN 'clock' WHEN 'Group' THEN 'group'
                WHEN 'Techniques' THEN 'rod' WHEN 'Guides speak' THEN 'language' WHEN 'Experience' THEN 'level' END) ORDER BY ord)
             FROM jsonb_array_elements(s.items) WITH ORDINALITY AS e(it, ord))
WHERE id = 'f7040000-7040-4704-8704-000000000003' AND type = 'fact_grid';

-- ═════════════════════════════════════════════════════════════════════════════
-- Design pass 6 — /iceland/salmon-day matches day-trips (same components; only the words differ):
-- the Stripe promise first in the sidebar, "At a glance" icons, the "More than one day?" cards
-- link to their pages, and "From the journal" under them (the SEED posts of FA-7.07 above).
-- Each statement matches a fixed id from the migrations; with no such row it changes nothing.
-- ═════════════════════════════════════════════════════════════════════════════
UPDATE landing_sections
SET items = jsonb_set(items, '{0,promises}', '["Secure payment through Stripe", "Deposit only after your guide confirms the date", "We answer within 24 h"]'::jsonb)
WHERE id = 'f7060000-7060-4706-8706-000000000001' AND type = 'offer_summary';

UPDATE landing_sections s
SET items = (SELECT jsonb_agg(it || jsonb_build_object('icon', CASE it->>'label'
                WHEN 'Pickup' THEN 'pin' WHEN 'Fishing hours' THEN 'clock' WHEN 'Rods' THEN 'group'
                WHEN 'Technique' THEN 'rod' WHEN 'Guide speaks' THEN 'language' WHEN 'Level' THEN 'level' END) ORDER BY ord)
             FROM jsonb_array_elements(s.items) WITH ORDINALITY AS e(it, ord))
WHERE id = 'f7060000-7060-4706-8706-000000000004' AND type = 'fact_grid';

UPDATE landing_sections s
SET items = (SELECT jsonb_agg(it || jsonb_build_object('link_href', CASE it->>'title'
                WHEN 'Multi-day trips' THEN '/iceland/multi-day' WHEN 'Day trips from Reykjavík' THEN '/iceland/day-trips' END) ORDER BY ord)
             FROM jsonb_array_elements(s.items) WITH ORDINALITY AS e(it, ord))
WHERE id = 'f7060000-7060-4706-8706-000000000014' AND type = 'trip_cards';

INSERT INTO landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, items)
SELECT 'f7060000-7060-4706-8706-000000000015', p.id, 'blog_cards', 14, true, 'cream', 'Read before you go', 'From the journal',
       '[{"post_id": "b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b702"}, {"post_id": "b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b701"}]'::jsonb
  FROM landing_pages p WHERE p.hub_slug = 'iceland' AND p.slug = 'salmon-day'
ON CONFLICT (id) DO NOTHING;

-- Design pass 6 — a sample "From" price in the salmon-day sidebar, so the local page shows the price
-- card day-trips has (the SEED peak week's price, see salmon_weeks above). On prod tj sets it in /admin.
UPDATE landing_sections
SET items = jsonb_set(items, '{0,price_from_cents}', '120000')
WHERE id = 'f7060000-7060-4706-8706-000000000001' AND type = 'offer_summary';

-- ═════════════════════════════════════════════════════════════════════════════
-- Design pass 7 — /iceland/salmon-day laid out like day-trips (tj 2026-12-08). The order is data
-- (landing_sections.position, editable in /admin); "SEED —" marks text still to be written.
-- The rivers are the water map under "Your guide" (map_water_pages), no longer river cards.
-- ═════════════════════════════════════════════════════════════════════════════
INSERT INTO landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, body, items)
SELECT 'f7060000-7060-4706-8706-000000000016', p.id, 'rich_text', 900, true, 'cream', 'The trip', 'About this trip',
       E'SEED — to be written: a day on a salmon river. One guided day for Atlantic salmon on a river like Ytri Rangá, with a local guide who holds the rods. Pickup in Reykjavík, licence included, from late June to September.\n\nSEED — what the day on the beat is like (river rules, fishing hours, catch and release) goes here.',
       '[]'::jsonb
  FROM landing_pages p WHERE p.hub_slug = 'iceland' AND p.slug = 'salmon-day'
ON CONFLICT (id) DO NOTHING;

INSERT INTO landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, items)
SELECT 'f7060000-7060-4706-8706-000000000017', p.id, 'species_cards', 901, true, 'cream', 'The fish', 'What you fish for',
       '[{"name": "Atlantic salmon", "season": "Jun – Sep", "text": "SEED — to be written: the salmon run on these rivers.",
          "photos": [{"alt": "Atlantic salmon", "path": "iceland/salmon-day/fish-salmon-net.jpg", "focus": "50% 50%"},
                     {"alt": "SEED — placeholder: a river in a canyon", "path": "iceland/salmon-day/photo-canyon-river-iceland.jpg", "focus": "50% 50%"}]},
         {"name": "Sea trout", "season": "Jul – Oct", "text": "SEED — to be written: the sea trout run in late summer.",
          "photos": [{"alt": "Sea trout", "path": "iceland/salmon-day/fish-sea-trout.jpg", "focus": "50% 50%"}]}]'::jsonb
  FROM landing_pages p WHERE p.hub_slug = 'iceland' AND p.slug = 'salmon-day'
ON CONFLICT (id) DO NOTHING;

-- The order of day-trips: At a glance, About, the fish, the season, Your guide + the map, …
UPDATE landing_sections s SET position = o.pos
FROM (VALUES
  ('f7060000-7060-4706-8706-000000000001'::uuid, 0),   -- offer_summary
  ('f7060000-7060-4706-8706-000000000004'::uuid, 1),   -- At a glance
  ('f7060000-7060-4706-8706-000000000016'::uuid, 2),   -- About this trip
  ('f7060000-7060-4706-8706-000000000017'::uuid, 3),   -- What you fish for
  ('f7060000-7060-4706-8706-000000000003'::uuid, 4),   -- The salmon season
  ('f7060000-7060-4706-8706-000000000005'::uuid, 5),   -- Your guide (+ the water map)
  ('f7060000-7060-4706-8706-000000000006'::uuid, 6),   -- The day
  ('f7060000-7060-4706-8706-000000000007'::uuid, 7),   -- What to bring
  ('f7060000-7060-4706-8706-000000000008'::uuid, 8),   -- Included / Not included
  ('f7060000-7060-4706-8706-000000000009'::uuid, 9),   -- Price
  ('f7060000-7060-4706-8706-000000000010'::uuid, 10),  -- How booking works
  ('f7060000-7060-4706-8706-000000000011'::uuid, 11),  -- Reviews
  ('f7060000-7060-4706-8706-000000000012'::uuid, 12),  -- FAQ
  ('f7060000-7060-4706-8706-000000000013'::uuid, 13),  -- Check your dates
  ('f7060000-7060-4706-8706-000000000014'::uuid, 14),  -- More than one day?
  ('f7060000-7060-4706-8706-000000000015'::uuid, 15)   -- From the journal
) AS o(id, pos)
WHERE s.id = o.id;

-- The rivers on the map: West Rangá (Ytri Rangá) and Eystri Rangá, the two rivers of the old river cards.
INSERT INTO map_water_pages (page_id, water_id, position)
SELECT p.id, w.id, w.pos
  FROM landing_pages p,
       (VALUES ('f7050000-7050-4705-8705-000000000006'::uuid, 0), ('f7050000-7050-4705-8705-000000000007'::uuid, 1)) AS w(id, pos)
 WHERE p.hub_slug = 'iceland' AND p.slug = 'salmon-day'
   AND EXISTS (SELECT 1 FROM map_waters m WHERE m.id = w.id)
   AND NOT EXISTS (SELECT 1 FROM map_water_pages x WHERE x.page_id = p.id AND x.water_id = w.id);

-- Eystri Rangá had no card text or photo: the old river card's line and its placeholder photo.
UPDATE map_waters
SET description = coalesce(description, 'The East Rangá, near Hvolsvöllur.'),
    photos = CASE WHEN photos = '[]'::jsonb
                  THEN '[{"alt": "SEED — placeholder photo, not Eystri Rangá", "path": "iceland/salmon-day/PLACEHOLDER-not-iceland-forest-river.jpg", "focus": "50% 50%"}]'::jsonb
                  ELSE photos END
WHERE id = 'f7050000-7050-4705-8705-000000000007';

-- Design pass 8 — "Your guides" on salmon-day: an empty heading follows the count ("Your guide" with
-- one, "Your guides" with more); a second SEED guide (Hana, who fishes West Rangá in the map data).
UPDATE landing_sections
SET heading = NULL,
    items = CASE WHEN items @> '[{"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04"}]'::jsonb THEN items
                 ELSE items || '[{"guide_id": "9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04"}]'::jsonb END
WHERE id = 'f7060000-7060-4706-8706-000000000005' AND type = 'guide_portraits';

-- ═════════════════════════════════════════════════════════════════════════════
-- Design pass 8 — the Price section's card look (?price=cards) on day-trips and salmon-day. Each row
-- says which card it is (main / part), with a unit, a line and an icon; the note under the main price
-- is the section's body. Every word comes from the page's own data (Included / Not included, the
-- section's subtitle); the salmon "from" price is the SEED sample of the sidebar.
-- ═════════════════════════════════════════════════════════════════════════════
UPDATE landing_sections
SET body = 'Exact price in your offer once the guide confirms the date.',
    items = (SELECT jsonb_agg(CASE WHEN it->>'label' = 'Typical day for two, licence and gear included'
                                   THEN it || '{"card": "main", "unit": "per group, per day"}'::jsonb ELSE it END ORDER BY ord)
               FROM jsonb_array_elements(items) WITH ORDINALITY AS e(it, ord))
          || '[{"label": "Guide and transport", "currency": "USD", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "card": "part", "icon": "guide", "text": "A full day with your guide, pickup and drop-off in Reykjavík."},
               {"label": "Licence", "currency": "USD", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "card": "part", "icon": "licence", "text": "Sold per rod per day. Two of you can share one rod and one licence."},
               {"label": "Paid separately", "currency": "USD", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "card": "part", "icon": "separate", "text": "Lunch, on request, and tips."}]'::jsonb
WHERE id = 'f7040000-7040-4704-8704-000000000011' AND type = 'price_list'
  AND NOT items @> '[{"card": "main"}]'::jsonb;

UPDATE landing_sections
SET body = 'Exact price in your offer once the guide confirms the date.',
    items = (SELECT jsonb_agg(CASE WHEN it->>'label' = 'From, 1 angler, 1 day'
                                   THEN it || '{"card": "main", "unit": "per rod, per day", "from_prefix": true, "amount_cents": 120000, "text": "The lowest week of the season; the price depends on the week."}'::jsonb ELSE it END ORDER BY ord)
               FROM jsonb_array_elements(items) WITH ORDINALITY AS e(it, ord))
          || '[{"label": "Guide and transport", "currency": "EUR", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "card": "part", "icon": "guide", "text": "A full day with your guide, pickup and drop-off in Reykjavík."},
               {"label": "Rod licence on the beat", "currency": "EUR", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "card": "part", "icon": "licence", "text": "Sold per rod per day; its price depends on the week."},
               {"label": "Paid separately", "currency": "EUR", "from_prefix": false, "amount_cents": null, "amount_to_cents": null, "card": "part", "icon": "separate", "text": "Gear rental, lunch and tips."}]'::jsonb
WHERE id = 'f7060000-7060-4706-8706-000000000009' AND type = 'price_list'
  AND NOT items @> '[{"card": "main"}]'::jsonb;

-- Design pass 9 (tj 2026-12-08), /iceland/multi-day: "Your guides" on cream like day-trips (the
-- section's own grain block only, no grain around it); the second button "Book a call" for the
-- hero and the pinned CTA bar. SEED — the call link is the page's form until FA has a booking link.
-- A plan's "Offer PDF" is not seeded: the file lives in Storage, upload one in /admin.
UPDATE public.landing_sections SET background = 'cream' WHERE id = 'f7080000-7080-4708-8708-000000000005';
UPDATE public.landing_pages SET cta2_label = 'Book a call', cta2_href = '#ask' WHERE id = 'f7080000-7080-4708-8708-000000000000';

-- Design pass 10 (tj 2026-12-08), /iceland/multi-day: "About this trip" (rich_text, now with a photo
-- row) and "What you fish for" (species_cards, the same species as day-trips: names and seasons as
-- there) right after "Trips from this season", before the calendar. SEED — every text and photo here
-- is to be completed in /admin; the photos marked PLACEHOLDER are not from Iceland.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.landing_sections WHERE id = 'f7080000-7080-4708-8708-000000000011') THEN
    SET CONSTRAINTS landing_sections_page_position_key DEFERRED;
    UPDATE public.landing_sections SET position = position + 2
     WHERE page_id = 'f7080000-7080-4708-8708-000000000000' AND position >= 2;
    INSERT INTO public.landing_sections (id, page_id, type, position, visible, background, eyebrow, heading, subtitle, body, photos, items) VALUES
    ('f7080000-7080-4708-8708-000000000011', 'f7080000-7080-4708-8708-000000000000', 'rich_text', 2, true, 'cream',
     'The trip', 'About this trip', NULL,
     E'SEED — to be written: what a multi-day trip is. Several days on Iceland''s rivers and lakes with one local guide, who plans the water, the licences and where you stay around what you want to catch.\n\nSEED — a typical day, how the days are split between fishing, travel and rest, and who the trip suits go here.',
     '[{"alt": "SEED — a river in South Iceland", "path": "iceland/multi-day/photo-holaa-river.jpg", "focus": "50% 50%"},
       {"alt": "SEED — a house by the river", "path": "iceland/multi-day/stay-house-exterior.jpg", "focus": "50% 50%"},
       {"alt": "SEED — placeholder, not Iceland: a lake", "path": "iceland/multi-day/PLACEHOLDER-not-iceland-finland-lake.jpg", "focus": "50% 50%"}]'::jsonb,
     '[]'::jsonb),
    ('f7080000-7080-4708-8708-000000000012', 'f7080000-7080-4708-8708-000000000000', 'species_cards', 3, true, 'cream',
     NULL, 'What you fish for', NULL, NULL, '[]'::jsonb,
     '[{"name": "Brown trout", "season": "Apr – Oct", "text": "SEED — to be written: brown trout on a multi-day trip.",
        "photos": [{"alt": "Brown trout", "path": "iceland/multi-day/fish-brown-trout.jpg", "focus": "50% 50%"}, {"alt": "A big brown trout", "path": "iceland/multi-day/fish-big-brown-trout.jpg", "focus": "50% 50%"}]},
       {"name": "Arctic char", "season": "Apr – Jul", "text": "SEED — to be written: Arctic char on a multi-day trip.",
        "photos": [{"alt": "Arctic char", "path": "iceland/multi-day/fish-arctic-char.jpg", "focus": "50% 50%"}]},
       {"name": "Atlantic salmon", "season": "late Jun – Sep", "text": "SEED — to be written: salmon on a multi-day trip.",
        "photos": [{"alt": "Atlantic salmon", "path": "iceland/multi-day/fish-salmon-net.jpg", "focus": "50% 50%"}]},
       {"name": "Sea trout", "season": "Jul – Oct", "text": "SEED — to be written: sea trout on a multi-day trip.",
        "photos": [{"alt": "Sea trout", "path": "iceland/multi-day/fish-sea-trout.jpg", "focus": "50% 50%"}]}]'::jsonb);
  END IF;
END $$;

-- ═════════════════════════════════════════════════════════════════════════════
-- FA-7.24 — make /iceland/trips visible locally so the region card and map area
-- appear on /trips in the lane dev environment. The page content comes from
-- migration 20261210000000_fa_707_iceland_trips_page.sql and the section UPDATEs
-- above; `show_on_trips_map = true` is set by the FA-7.24 migration.
-- Patagonia and NZ hub pages start with show_on_trips_map = false (tj switches
-- them on via the panel) but get a hero photo and trip cards here so the cards
-- look complete when tj enables them via the panel toggle.
-- ═════════════════════════════════════════════════════════════════════════════
UPDATE landing_pages
SET    visible = true
WHERE  hub_slug = 'iceland'
  AND  slug     = 'trips'
  AND  kind     = 'page';

-- FA-7.24 — Patagonia hub: hero photo + trip cards section so the region card
-- shows species and price when tj enables it via the panel.
DO $$
DECLARE v_page_id uuid;
        v_section_id uuid;
BEGIN
  SELECT id INTO v_page_id
  FROM   landing_pages
  WHERE  hub_slug = 'patagonia' AND kind = 'hub'
  LIMIT  1;

  IF v_page_id IS NOT NULL THEN
    UPDATE landing_pages
    SET    hero_gallery = '[{"alt":"A brown trout river in Patagonia","path":"patagonia/photo-patagonia-river.jpg","focus":"50% 50%"}]'::jsonb
    WHERE  id = v_page_id
      AND  hero_gallery = '[]'::jsonb;

    IF NOT EXISTS (
      SELECT 1 FROM landing_sections WHERE page_id = v_page_id AND type = 'trip_cards'
    ) THEN
      v_section_id := gen_random_uuid();
      INSERT INTO landing_sections (id, page_id, type, position, background, visible, items)
      VALUES (
        v_section_id,
        v_page_id,
        'trip_cards',
        (SELECT COALESCE(MAX(position), -1) + 1 FROM landing_sections WHERE page_id = v_page_id),
        'cream',
        true,
        '[{"species":"Brown trout, Rainbow trout","price_from_cents":85000,"currency":"USD","price_unit":"/ angler","text":"SEED — world-class wild trout on freestone Patagonian rivers."}]'::jsonb
      );
    END IF;
  END IF;
END $$;

-- FA-7.24 — New Zealand hub: hero photo + trip cards section.
DO $$
DECLARE v_page_id uuid;
        v_section_id uuid;
BEGIN
  SELECT id INTO v_page_id
  FROM   landing_pages
  WHERE  hub_slug = 'new-zealand' AND kind = 'hub'
  LIMIT  1;

  IF v_page_id IS NOT NULL THEN
    UPDATE landing_pages
    SET    hero_gallery = '[{"alt":"A river valley in New Zealand","path":"new-zealand/photo-new-zealand-river.jpg","focus":"50% 50%"}]'::jsonb
    WHERE  id = v_page_id
      AND  hero_gallery = '[]'::jsonb;

    IF NOT EXISTS (
      SELECT 1 FROM landing_sections WHERE page_id = v_page_id AND type = 'trip_cards'
    ) THEN
      v_section_id := gen_random_uuid();
      INSERT INTO landing_sections (id, page_id, type, position, background, visible, items)
      VALUES (
        v_section_id,
        v_page_id,
        'trip_cards',
        (SELECT COALESCE(MAX(position), -1) + 1 FROM landing_sections WHERE page_id = v_page_id),
        'cream',
        true,
        '[{"species":"Brown trout, Rainbow trout","price_from_cents":65000,"currency":"NZD","price_unit":"/ angler","text":"SEED — sight-fishing wild brown trout in pristine New Zealand backcountry."}]'::jsonb
      );
    END IF;
  END IF;
END $$;
