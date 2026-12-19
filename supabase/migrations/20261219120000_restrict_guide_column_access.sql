-- Restrict guide column access for the API roles.
--
-- `anon` and `authenticated` read `public.guides` through column grants only, from an explicit list.
-- Columns that only the admin and server code need (service role) are left out of the list:
--   iban, iban_holder_name, iban_bic, iban_bank_name, invite_email, stripe_account_id, commission_rate.
--
-- How: the table-level SELECT goes (revoking a table privilege also drops the column grants of that
-- privilege, so the state after this file is the same on every database, whatever grants it had),
-- then SELECT is granted on the listed columns. Nothing else changes: RLS policies, UPDATE/INSERT
-- grants (none for these roles) and the service role's ALL stay as they are.
--
-- A new column of `guides` is not readable by `anon` / `authenticated` until a migration grants it.
-- `packages/db/src/guide-column-access.test.ts` holds the same list and fails when the two differ.
--
-- Undo: `grant select on table public.guides to anon, authenticated;`

revoke select on table public.guides from anon, authenticated;

grant select (
  id,
  user_id,
  full_name,
  bio,
  avatar_url,
  cover_url,
  country,
  city,
  languages,
  years_experience,
  fish_expertise,
  certifications,
  instagram_url,
  youtube_url,
  status,
  pricing_model,
  stripe_charges_enabled,
  stripe_payouts_enabled,
  verified_at,
  average_rating,
  total_reviews,
  created_at,
  updated_at,
  is_beta_listing,
  slug,
  tagline,
  specialties,
  google_rating,
  google_review_count,
  google_profile_url,
  external_reviews,
  cancellation_policy,
  boat_name,
  boat_type,
  boat_length_m,
  boat_engine,
  boat_capacity,
  landscape_url,
  website_url,
  facebook_url,
  calendar_mode,
  calendar_disabled,
  default_balance_payment_method,
  accepted_payment_methods,
  founding_guide_until,
  photo_marketing_consent,
  is_hidden,
  terms_accepted_at,
  payment_ready,
  association,
  response_time_hours,
  gear_text
) on table public.guides to anon, authenticated;
