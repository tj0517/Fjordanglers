/**
 * The environment variables the data layer itself reads. Pure schema, no validation at import:
 * `apps/web/src/lib/env.ts` spreads it into the app's full schema, so each rule exists once and
 * another app does not need the website's Stripe or Resend keys to use `@fa/db`.
 */
import { z } from 'zod'

export const dbEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(
    'NEXT_PUBLIC_SUPABASE_URL must be a valid URL (e.g. https://<ref>.supabase.co)',
  ),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1, 'NEXT_PUBLIC_SUPABASE_ANON_KEY is required'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, 'SUPABASE_SERVICE_ROLE_KEY is required'),

  // ── New panel ↔ public site (FA-A.30) ─────────────────────────────────────
  // One secret in both apps, at least 32 characters: signs preview links and opens the site's refresh
  // route. Missing or shorter = both are refused (packages/db/src/cms/shared-secret.ts), the rest works.
  PANEL_SITE_SECRET: z.string().optional(),
  // Where the public site runs, read by the panel only. Unset: the live site on a production
  // deployment, localhost everywhere else — a local panel never talks to the live site by default.
  PUBLIC_SITE_URL: z.string().url().optional(),
  VERCEL_ENV: z.string().optional(),

  // ── Conversation archive search (FA-A.14) ─────────────────────────────────
  // Voyage AI key, read by the panel only (imports and "Index now"). Missing = indexing stops with
  // "VOYAGE_API_KEY is not set" under the counter; imports still work.
  VOYAGE_API_KEY: z.string().optional(),

  // ── Feature flags ──────────────────────────────────────────────────────────
  // Offer-centric experience template (v2). Off by default; a page also needs
  // experience_pages.page_version = 2 to get it (FA-1.52). Rollback = set to 'false'.
  EXPERIENCE_V2_ENABLED: z.enum(['true', 'false']).optional().default('false').transform(v => v === 'true'),
})
