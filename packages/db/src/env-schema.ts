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

  // ── Feature flags ──────────────────────────────────────────────────────────
  // Offer-centric experience template (v2). Off by default; a page also needs
  // experience_pages.page_version = 2 to get it (FA-1.52). Rollback = set to 'false'.
  EXPERIENCE_V2_ENABLED: z.enum(['true', 'false']).optional().default('false').transform(v => v === 'true'),
})
