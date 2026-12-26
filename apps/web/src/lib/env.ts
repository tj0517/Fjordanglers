/**
 * Environment variable validation — Zod schema.
 *
 * SERVER-ONLY. Import only in:
 *   - Server Components
 *   - Server Actions  (src/actions/*)
 *   - Route Handlers  (src/app/api/*)
 *   - Lib helpers     (src/lib/core-deps.ts, packages/db/src/server.ts)
 *
 * Throws at startup if any required variable is missing or malformed.
 * This surfaces configuration errors at boot time, not at runtime.
 *
 * Required .env.local variables:
 * ─────────────────────────────────────────────────────────────────────
 *  NEXT_PUBLIC_SUPABASE_URL           https://<ref>.supabase.co
 *  NEXT_PUBLIC_SUPABASE_ANON_KEY      eyJ...
 *  SUPABASE_SERVICE_ROLE_KEY          eyJ...  (never expose to browser!)
 *  STRIPE_SECRET_KEY                  sk_live_... / sk_test_...
 *  STRIPE_WEBHOOK_SECRET              whsec_...
 *  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY pk_live_... / pk_test_...
 *  NEXT_PUBLIC_APP_URL                https://www.fjordanglers.com (or http://localhost:3000)
 *  PLATFORM_COMMISSION_RATE           0.10  (optional, defaults to 10%)
 *  RESEND_API_KEY                     re_...
 *  SENTRY_DSN                         https://...@sentry.io/... (optional)
 *  IBAN_ENCRYPTION_KEY                64-char hex (optional, required in prod)
 *  UPSTASH_REDIS_REST_URL             https://<name>.upstash.io (optional — rate limit on POST /api/inquiries)
 *  UPSTASH_REDIS_REST_TOKEN           server-only secret (optional — rate limit)
 *  RATE_LIMIT_SALT                    random secret salting the rate-limit counter keys (optional — rate limit)
 *  PANEL_SITE_SECRET                  32+ random characters, the same as in the new panel (optional — its preview links and refresh, FA-A.30)
 *  CALENDAR_LINK_KEY                  32 random bytes, base64 (optional — calendar connect + sync, FA-M.09)
 *  GOOGLE_CALENDAR_CLIENT_ID          Google OAuth client id (optional — "Connect with Google", FA-M.10)
 *  GOOGLE_CALENDAR_CLIENT_SECRET      server-only secret of that client (optional — FA-M.10)
 *  VAPID_PUBLIC_KEY                   base64url P-256 public key (optional — web push, FA-M.12; the only VAPID value the browser gets)
 *  VAPID_PRIVATE_KEY                  base64url private key, server-only secret (optional — FA-M.12)
 *  VAPID_SUBJECT                      mailto:… or https://… contact for push services (optional — FA-M.12)
 *
 * The three rate-limit variables are all-or-nothing: with any of them missing the
 * limiter is off and the inquiries route behaves as if it had no limit (O-29 a).
 * Server-only — never NEXT_PUBLIC_*, never imported from client code.
 * ─────────────────────────────────────────────────────────────────────
 */

import { z } from 'zod'
import { dbEnvSchema } from '@fa/db/env-schema'

export const envSchema = z.object({
  // ── Data layer (Supabase keys, EXPERIENCE_V2_ENABLED) — defined in @fa/db ──
  ...dbEnvSchema.shape,

  // ── Stripe ─────────────────────────────────────────────────────────────────
  STRIPE_SECRET_KEY: z.string().min(1, 'STRIPE_SECRET_KEY is required'),
  STRIPE_WEBHOOK_SECRET: z.string().min(1, 'STRIPE_WEBHOOK_SECRET is required'),
  // Connect webhook secret — used for account.updated events from connected accounts.
  // In production: register a separate Connect webhook in Stripe Dashboard → Connect → Webhooks.
  // Locally: `stripe listen --forward-connect-to ...` gives the same whsec_ as STRIPE_WEBHOOK_SECRET,
  // so you can set both to the same value.
  // Optional — falls back to STRIPE_WEBHOOK_SECRET if not set (covers local dev).
  STRIPE_CONNECT_WEBHOOK_SECRET: z.string().optional(),
  // Separate webhook secret for the deposit checkout endpoint.
  // Register a second endpoint in Stripe Dashboard → Developers → Webhooks
  // pointing to /api/webhooks/stripe-deposit. Optional in local dev (can reuse STRIPE_WEBHOOK_SECRET).
  STRIPE_WEBHOOK_SECRET_DEPOSIT: z.string().optional(),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().min(1, 'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is required'),

  // ── App ────────────────────────────────────────────────────────────────────
  NEXT_PUBLIC_APP_URL: z.string().url(
    'NEXT_PUBLIC_APP_URL must be a valid URL (e.g. http://localhost:3000)',
  ),
  // Public contact info — baked into client bundle, safe to expose.
  // Phone number in E.164 without "+", e.g. "48698936563"
  NEXT_PUBLIC_WHATSAPP_NUMBER: z.string().optional().default('48698936563'),
  NEXT_PUBLIC_FA_EMAIL: z.string().email().optional().default('contact@fjordanglers.com'),

  // Commission rate as a decimal (0.10 = 10%). Defaults to 10%.
  PLATFORM_COMMISSION_RATE: z.coerce.number().min(0).max(1).default(0.1),

  // ── Email (Resend) ─────────────────────────────────────────────────────────
  RESEND_API_KEY: z.string().min(1, 'RESEND_API_KEY is required'),
  // FA contact email — receives new inquiry notifications (FA inbox).
  FA_EMAIL: z.string().email().optional().default('contact@fjordanglers.com'),
  // Sender address shown in all outbound emails ("From" header).
  FA_FROM_EMAIL: z.string().optional().default('FjordAnglers <contact@fjordanglers.com>'),
  // Inbound email address configured in Resend dashboard (for reference / auto-replies).
  FA_INBOUND_EMAIL: z.string().email().optional().default('leads@fjordanglers.com'),

  // Newsletter (FA-7.22): the segment "Newsletter" in Resend. Missing = nothing can be sent or scheduled.
  // Reading contacts and segments needs a RESEND_API_KEY with full access.
  RESEND_NEWSLETTER_SEGMENT_ID: z.string().optional(),

  // ── Security / Observability ───────────────────────────────────────────────
  // Sentry DSN — optional. If not set, Sentry is disabled (safe without key).
  SENTRY_DSN: z.string().optional(),
  // AES-256-GCM key for IBAN field encryption — 64 hex chars (32 bytes).
  // If not set, encryption is disabled (passthrough). Required in production.
  IBAN_ENCRYPTION_KEY: z.string().min(64).optional(),

  // ── Rate limit (POST /api/inquiries) ───────────────────────────────────────
  // Deliberately lenient (plain optional strings): a malformed value must switch the
  // limiter off (src/lib/rate-limit/factory.ts), never crash env validation at boot
  // and take the whole site down. Server-only secrets.
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  // Salt for the counter keys (HMAC) — without it the IP/e-mail hashes would be reversible.
  RATE_LIMIT_SALT: z.string().optional(),

  // ── WhatsApp (Meta Cloud API) ───────────────────────────────────────────────
  // Random secret string used to verify Meta's hub.challenge GET request.
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  // Meta App Secret — used to verify HMAC-SHA256 signature on incoming messages.
  // OPTION B: if absent the webhook rejects ALL incoming requests with 401.
  WHATSAPP_APP_SECRET: z.string().optional(),
  // Phone Number ID from Meta Business → WhatsApp → Getting Started (needed to SEND messages).
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  // The FA WhatsApp business number in E.164 format, e.g. +48123456789 (for display / routing).
  WHATSAPP_BUSINESS_NUMBER: z.string().optional(),
  // Bearer token for Graph API send requests (System User token from Meta Business).
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  // Pre-approved template name sent when 24-hour freeform window is closed (guide side).
  WHATSAPP_TEMPLATE_GUIDE: z.string().optional().default('fa_guide_new_inquiry'),
  // Pre-approved template name sent when 24-hour freeform window is closed (angler side).
  WHATSAPP_TEMPLATE_ANGLER: z.string().optional().default('fa_angler_update'),

  // ── SMS (Twilio, FA-A.24) ──────────────────────────────────────────────────
  // Set by tj (Vercel, values from the Twilio console). Without all three, SMS is "not configured":
  // the card's SMS option is disabled and nothing is sent. Numbers +1 (USA/Canada) only.
  TWILIO_ACCOUNT_SID: z.string().optional(),
  // Also checks the signature of incoming SMS; absent = the SMS webhook refuses every request.
  TWILIO_AUTH_TOKEN: z.string().optional(),
  // The Twilio number texts come from, E.164: +1…
  TWILIO_SMS_FROM: z.string().optional(),
  // The exact webhook address set in the Twilio console (the signature covers it).
  // Default: NEXT_PUBLIC_APP_URL + /api/webhooks/sms.
  TWILIO_SMS_WEBHOOK_URL: z.string().url().optional(),

  // ── Instagram (Meta Graph API) ─────────────────────────────────────────────
  // Page access token — when absent the Instagram adapter is disabled gracefully.
  INSTAGRAM_ACCESS_TOKEN: z.string().optional(),

  // ── Resend Inbound (email webhook) ─────────────────────────────────────────
  // Signing secret provided by Resend for inbound email webhooks.
  RESEND_INBOUND_SECRET: z.string().optional(),
  // Comma-separated list of FA-owned addresses whose mail is treated as outbound
  // when it arrives via BCC/rule copy to the inbound address.
  // Default: hello@fjordanglers.com plus FA_EMAIL.
  // STOP: adding or changing this in Vercel is tj's responsibility; the default works without it.
  FA_OUTBOUND_ADDRESSES: z.string().optional(),

  // ── Cron ───────────────────────────────────────────────────────────────────
  // Bearer token used to authenticate Vercel cron job requests.
  CRON_SECRET: z.string().optional(),
  // Recipient for daily SLA digest email (ops inbox). If not set, cron runs but does not mail.
  OWNER_EMAIL: z.string().email().optional(),

  // ── Calendar (FA-M.09) ─────────────────────────────────────────────────────
  // Encrypts guides' calendar links at rest (AES-256-GCM): 32 random bytes, base64
  // (`openssl rand -base64 32`). Optional and NOT format-checked here, on purpose (tj 2026-11-17):
  // a missing or malformed key disables calendar connect and sync with a clear error
  // (src/lib/calendar/link-crypto.ts) — it must never stop the site from starting.
  CALENDAR_LINK_KEY: z.string().optional(),

  // "Connect with Google" (FA-M.10): the OAuth client set up by tj in Google Cloud (FA-M.11).
  // Optional: without both, the Google button says "Unavailable", Google rows are not synced, and the
  // Apple path is unaffected. Read only in src/lib/calendar/google.ts (server-only).
  GOOGLE_CALENDAR_CLIENT_ID: z.string().optional(),
  GOOGLE_CALENDAR_CLIENT_SECRET: z.string().optional(),

  // ── Web push (FA-M.12) ─────────────────────────────────────────────────────
  // VAPID keys, all optional and NOT format-checked here (CALENDAR_LINK_KEY pattern): missing or
  // malformed → push is off (src/lib/push/config.ts), requests still go out on WhatsApp, the site
  // starts. Production keys: tj, FA-M.11. The private key is server-only — never NEXT_PUBLIC_*.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),

  // ── Google Ads API ─────────────────────────────────────────────────────────
  // All optional — cron silently skips sync if not configured.
  GOOGLE_ADS_DEVELOPER_TOKEN: z.string().optional(),
  GOOGLE_ADS_CLIENT_ID: z.string().optional(),
  GOOGLE_ADS_CLIENT_SECRET: z.string().optional(),
  GOOGLE_ADS_REFRESH_TOKEN: z.string().optional(),
  // 10-digit customer ID without dashes, e.g. "1234567890"
  GOOGLE_ADS_CUSTOMER_ID: z.string().optional(),

  // ── AI ─────────────────────────────────────────────────────────────────────
  // Anthropic API key — required for AI-powered features (trip detail extraction).
  // Optional so build succeeds without it; action returns error if missing at runtime.
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  // Feature flag: auto-reply agent on new inquiries. Off by default.
  AI_AUTO_REPLY_ENABLED: z.enum(['true', 'false']).optional().default('false').transform(v => v === 'true'),
  // Feature flag: after every message the AI sets the phase and writes the summary (FA-A.21). Off by
  // default, independent of AI_AUTO_REPLY_ENABLED. Turning it on also starts one pass over all open inquiries.
  AI_PHASE_ENABLED: z.enum(['true', 'false']).optional().default('false').transform(v => v === 'true'),
  // Daily cap on auto-sends (rolling 24 h). Unset = the default (20) in packages/core/src/ai/auto-send-guards.ts.
  AI_AUTO_SEND_DAILY_CAP: z.coerce.number().int().positive().optional(),

  // ── Optional ───────────────────────────────────────────────────────────────
  // Supabase CLI access token — only needed for `pnpm supabase:types`
  SUPABASE_ACCESS_TOKEN: z.string().optional(),
  // GitHub token — only needed in CI
  GITHUB_TOKEN: z.string().optional(),
})

export type Env = z.infer<typeof envSchema>

// FA-1.58 (decision D1, 2026-10-08): RESEND_DEV_FAKE on a production deployment would
// silently stop all customer e-mail. Refuse to start instead. VERCEL_ENV is set by Vercel
// to 'production' only on production deployments (Preview is 'preview', local is unset).
export function assertNoEmailFakeInProduction(vars: Record<string, string | undefined>): void {
  if (vars.VERCEL_ENV === 'production' && vars.RESEND_DEV_FAKE === '1') {
    throw new Error(
      '\n❌ RESEND_DEV_FAKE=1 is set on a production deployment (VERCEL_ENV=production).\n' +
        'Remove RESEND_DEV_FAKE from the production environment: with it set, no customer e-mail is sent.',
    )
  }
}

/** The same refusal for the Stripe and AI stand-ins of src/lib/provider-fake.ts (FA-A.26). */
export function assertNoProviderFakeInProduction(vars: Record<string, string | undefined>): void {
  if (vars.VERCEL_ENV === 'production' && vars.PROVIDERS_DEV_FAKE === '1') {
    throw new Error(
      '\n❌ PROVIDERS_DEV_FAKE=1 is set on a production deployment (VERCEL_ENV=production).\n' +
        'Remove PROVIDERS_DEV_FAKE from the production environment: with it set, no payment link is real.',
    )
  }
}

/** The same refusal for the stand-in of the push services, src/lib/push/fake.ts (FA-M.24). */
export function assertNoPushFakeInProduction(vars: Record<string, string | undefined>): void {
  if (vars.VERCEL_ENV === 'production' && vars.PUSH_DEV_FAKE === '1') {
    throw new Error(
      '\n❌ PUSH_DEV_FAKE=1 is set on a production deployment (VERCEL_ENV=production).\n' +
        'Remove PUSH_DEV_FAKE from the production environment: with it set, no guide gets a notification.',
    )
  }
}

function validateEnv(): Env {
  assertNoEmailFakeInProduction(process.env)
  assertNoProviderFakeInProduction(process.env)
  assertNoPushFakeInProduction(process.env)

  const result = envSchema.safeParse(process.env)

  if (!result.success) {
    const errors = result.error.flatten().fieldErrors
    const messages = Object.entries(errors)
      .map(([key, msgs]) => `  ${key}: ${msgs?.join(', ')}`)
      .join('\n')

    throw new Error(
      `\n❌ Invalid environment variables:\n${messages}\n\n` +
        'Check your .env.local file and ensure all required variables are set.',
    )
  }

  return result.data
}

// During `next build`, Next.js executes module-level code to analyse routes.
// At that point server-only secrets (STRIPE_*, SUPABASE_SERVICE_ROLE_KEY) may
// not be present in the build container — they're injected at runtime instead.
// We skip strict validation in the build phase so the build succeeds; any
// missing value will still cause a hard crash the first time the route actually
// handles a request, which is the right time to surface the error.
export const env: Env =
  process.env.NEXT_PHASE === 'phase-production-build'
    ? (process.env as unknown as Env)
    : validateEnv()
