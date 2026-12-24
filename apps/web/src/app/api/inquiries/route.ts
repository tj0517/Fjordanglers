/**
 * POST /api/inquiries — create a new FA inquiry.
 *
 * Saves to the `inquiries` table with status = 'new' (set by createInquiry, which
 * also emits `inquiry.created`).
 * Fires two emails:
 *   • FA: new inquiry notification (with dashboard link)
 *   • Angler: inquiry received confirmation
 *
 * FA-1.61 — what the angler waits for is the save and the two e-mails (both awaited before
 * the response, unchanged). The AI work — `classifyInquiry`, then `autoSendReply` — runs in
 * `after()` from `next/server`: the response is sent first and the work continues on the
 * same invocation. On Vercel `after()` is kept alive through `waitUntil`, which is exactly
 * the mechanism that does not have the dropped-promise problem a bare un-awaited promise
 * has. That work shares this route's `maxDuration`. It runs only when it would have run
 * before: flag on, not a repeat, not suspicious — otherwise `after()` is not called at all.
 * FA-A.21 adds a last step with a flag of its own (AI_PHASE_ENABLED): the phase and the summary.
 *
 * Repeat (FA-1.42): when the same e-mail already has an inquiry from the last 24 h, the
 * new one is still saved and FA is still notified, but the angler gets no e-mail and the
 * AI pipeline (classify, auto-reply) does not run. The skip is an
 * `agent.auto_send_decided` event with sent=false and the reason.
 *
 * Suspicious (FA-1.43): when the hidden trap field is filled or the form was submitted
 * less than 2 s after it was shown, the inquiry is still saved, but nothing is sent to
 * anyone (no angler e-mail, no FA e-mail, no AI) and the reason is recorded as an event.
 * The response is identical to a normal one. The signals come from the browser and are
 * forgeable: they stop simple bots only.
 *
 * Accepts either:
 *   - trip_id (UUID) — experience linked to a guide via `experiences` table
 *   - experience_page_id (UUID) — editorial page without a linked guide yet
 *   - neither, only from a page's form that takes an inquiry with no offer (FA-7.08, tj 2026-12-08
 *     option A; NO_OFFER_FORM_TYPES: "Plan your trip", "Get my suggestion" and, design pass 2, the
 *     "Inquiry form" whose picked option has no offer — its label comes as `selected_option`): then
 *     `page_slug` must name a visible landing page with a visible section of one of those types
 *     (checked here, server side). The inquiry has no offer and no guide — FA matches one; `trip_country` is the page
 *     hub's country, never the body's. FA-7.18 (tj 2026-12-16, reversing FA-7.08 decision 4): the
 *     AI auto-reply runs as for any inquiry, written from the country's knowledge with the page's
 *     title as a hint (draftReply), not from one guide's.
 *
 * No auth required — anglers do not need an account to submit an inquiry.
 *
 * FA-1.55 — the v2 three-step form additionally sends `brief`: the answers that qualify the
 * angler (dates, days, party, skill level, priority, fitness, budget). It is validated by
 * `briefSchema`, stored 1:1, and the old columns (`requested_dates`, `party_size`,
 * `trip_length`, `message`) are derived **here, from the validated brief** rather than from
 * whatever the client sent next to it, so the two can never disagree. A request without a
 * brief — today's v1 widget — takes exactly the path it took before this existed: same
 * columns, same guide lookup, same event payload.
 *
 * Rate limited (FA-1.41) per client IP (checked first, before the body is read) and
 * per e-mail (checked once the body is valid). A rejected request gets 429 with
 * Retry-After and causes no database lookup, no save, no AI call and no e-mail.
 * Limits and fail-open rules: src/lib/rate-limit/inquiries.ts.
 *
 * Newsletter (FA-7.21): `newsletter: true` also signs the address up (lib/inquiry-newsletter), with no
 * confirmation mail (FA-7.23), in `after()` like the AI work, so neither the answer nor its time tells whether the address is already
 * on the list. A suspicious inquiry signs nobody up; a repeat does, under the newsletter's own limits.
 */

import { NextRequest, NextResponse, after } from 'next/server'
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { createInquiry } from '@fa/core/inquiries/create'
import { briefSchema } from '@fa/core/inquiries/brief-schema'
import {
  composeBriefMessage,
  partySizeFromBrief,
  requestedDatesFromBrief,
  tripLengthFromBrief,
} from '@fa/core/inquiries/brief'
import { sendInquiryReceivedFaEmail, sendInquiryReceivedAnglerEmail } from '@/lib/email'
import { normaliseFirstTouchAt, normaliseLandingPath, normaliseReferrerHost } from '@/lib/attribution'
import { env } from '@/lib/env'
import { aiConfig, autoSendDeps } from '@/lib/core-deps'
import { runInquiryAi } from '@/lib/inquiry-ai'
import { signUpFromInquiry } from '@/lib/inquiry-newsletter'
import { classifyInquiry } from '@fa/core/ai/inquiry-agent'
import { autoSendReply } from '@fa/core/ai/auto-send'
import { REPEAT_SKIP_REASON, REPEAT_WINDOW_MS, emitAutoSendDecision, suspicionReason } from '@fa/core/ai/auto-send-guards'
import { getActiveOfferOfPage, getLandingInquiryTarget, isPublicPageOfOffer } from '@fa/db/landing-queries'
import { NO_OFFER_FORM_TYPES } from '@fa/db/shared/landing/form-rules'
import { hasRecentInquiryFromEmail, getPrimaryGuideId } from '@fa/db/queries'
import { addBusinessDays, formatBusinessDay } from '@/lib/business-days'
import { checkEmailLimit, checkIpLimit, clientIpFromHeaders } from '@/lib/rate-limit/inquiries'

export const runtime  = 'nodejs'
export const dynamic  = 'force-dynamic'

// ─── Validation schema ────────────────────────────────────────────────────────

const dateRegex = /^\d{4}-\d{2}-\d{2}$/

const InquirySchema = z.object({
  // Exactly one of these must be present
  trip_id:            z.string().uuid().optional().nullable(),
  experience_page_id: z.string().uuid().optional().nullable(),

  angler_name:     z.string().min(1).max(100).transform(s => s.trim()),
  angler_email:    z.string().email(),
  requested_dates: z
    .array(z.string().regex(dateRegex, 'Each date must be YYYY-MM-DD'))
    .max(30)
    .default([]),
  party_size:      z.number().int().min(1).max(20),
  message:         z.string().max(2000).optional().nullable(),
  selected_option: z.string().max(200).optional().nullable(),
  angler_phone:         z.string().max(50).optional().nullable(),
  angler_phone_country: z.string().min(2).max(2).optional().nullable(),
  /** Where the angler lives, ISO 3166-1 alpha-2 — step 3 of the v2 form. */
  angler_country:       z.string().min(2).max(2).optional().nullable(),
  /** FA-1.55 — v2 form only; unknown keys inside it are rejected, see briefSchema. */
  brief:                briefSchema.optional().nullable(),
  trip_length:          z.enum(['1', '2-3', '4-7', '7+']).optional().nullable(),
  gclid:           z.string().max(200).optional().nullable(),
  // FA-1.60 — the template the visitor saw and the page they sent it from, as the browser
  // reports them (analytics, like gclid/utm — nothing the inquiry depends on). An odd value
  // is stored as NULL, never a 400: a measurement must not cost an inquiry.
  // FA-7.13: 3 = the offer's CMS page (a page built from sections at /experiences/<slug>).
  page_version:    z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional().catch(null),
  // FA-7.04 (tj P1): a page built from sections sends `<hub>/<page>` (`iceland/day-trips`), so one
  // slash between segments is allowed; anything else is still dropped to NULL.
  page_slug:       z.string().max(200).regex(/^[a-z0-9-]+(\/[a-z0-9-]+)*$/).nullable().optional().catch(null),
  // Design pass 2 (tj 2026-12-09): the form on a page built from sections the inquiry comes from —
  // with no offer the page must carry a visible section of exactly that type. Required for an
  // inquiry with no offer (see the refine below). No day minimum by form or by offer: from 1 day
  // (the brief's own `days ≥ 1`; any trip_length bucket).
  form_type:       z.enum(NO_OFFER_FORM_TYPES).nullable().optional(),
  // FA-1.87 — the visitor's first touch as the browser stored it (src/lib/first-touch.ts).
  // Untrusted: reduced to a host / a site path / a plausible time; anything else is NULL,
  // never a 400 — same rule as page_slug above.
  first_referrer_host: z.unknown().optional().transform(normaliseReferrerHost),
  landing_path:        z.unknown().optional().transform(normaliseLandingPath),
  first_touch_at:      z.unknown().optional().transform(v => normaliseFirstTouchAt(v)),
  // FA-1.43 — anything is accepted here on purpose: an odd value is "no information",
  // never a 400 (a 400 would tell a bot which field it got wrong). See suspicionReason.
  trip_notes_extra: z.unknown().optional(),
  form_elapsed_ms:  z.unknown().optional(),
  // FA-7.21 — a consent is exactly `true`; anything else is "no", never a 400.
  newsletter:       z.unknown().optional().transform(value => value === true),
  utm: z.object({
    utm_source:   z.string().max(200).optional(),
    utm_medium:   z.string().max(200).optional(),
    utm_campaign: z.string().max(200).optional(),
    utm_content:  z.string().max(200).optional(),
    utm_term:     z.string().max(200).optional(),
  }).optional().nullable(),
}).refine(
  // FA-7.08: a page_slug alone is let through here; whether it names a page that takes inquiries
  // without an offer is checked against the database below (unknown → 404, nothing written).
  d => d.trip_id != null || d.experience_page_id != null || d.page_slug != null,
  { message: 'Either trip_id or experience_page_id is required' },
).refine(
  // Design pass 2: with no offer, the form's type says which section the page must carry — no type, no inquiry.
  d => d.trip_id != null || d.experience_page_id != null || d.form_type != null,
  { message: 'form_type is required for an inquiry with no offer', path: ['form_type'] },
)

// ─── 429 response ─────────────────────────────────────────────────────────────

// No detail about thresholds or which limit was hit.
function tooManyRequests(retryAfterSec: number): NextResponse {
  return NextResponse.json(
    { error: 'Too many requests' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSec) } },
  )
}

// ─── POST handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest): Promise<NextResponse> {
  const clientIp = clientIpFromHeaders(req.headers)
  const ipLimit = await checkIpLimit(clientIp)
  if (ipLimit.blocked) return tooManyRequests(ipLimit.retryAfterSec)

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = InquirySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid input', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    )
  }

  const emailLimit = await checkEmailLimit(parsed.data.angler_email)
  if (emailLimit.blocked) return tooManyRequests(emailLimit.retryAfterSec)

  const svc = createServiceClient()

  let tripTitle: string
  let guideId: string | null = null
  // Destination country comes from the experience page, never from the request body.
  let tripCountry: string | null = null
  let pageId: string | null = null
  let offerSlug: string | null = null
  let pageVersion: number | null = null
  // FA-7.13: on an inquiry from the CMS look (page_version 3) the page is the offer's own address.
  let pageSlug: string | null = parsed.data.page_slug ?? null
  // The offer the inquiry is about: the one the request names, or the one its page is linked to (FA-A.31).
  let experiencePageId: string | null = parsed.data.experience_page_id ?? null

  if (parsed.data.trip_id != null) {
    // trip_id is the expedition UUID stored in experience_pages.trip_id.
    // The legacy `experiences` table no longer exists — look up the experience_page
    // that links to this expedition to get guide_id and title.
    const { data: expPage } = await svc
      .from('experience_pages')
      .select('id, slug, guide_id, experience_name, country, page_version')
      .eq('trip_id', parsed.data.trip_id)
      .eq('status', 'active')
      .single()

    if (expPage == null) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 })
    }

    tripTitle   = expPage.experience_name
    guideId     = expPage.guide_id
    tripCountry = expPage.country
    pageId      = expPage.id
    offerSlug   = expPage.slug
    pageVersion = expPage.page_version
  } else if (parsed.data.experience_page_id == null) {
    // FA-7.08: no offer — only from a page whose form takes one (NO_OFFER_FORM_TYPES; page_slug is
    // non-null here: the schema's refine let nothing else through).
    let target: Awaited<ReturnType<typeof getLandingInquiryTarget>>
    try {
      target = await getLandingInquiryTarget(svc, parsed.data.page_slug!, parsed.data.form_type!)
    } catch (err) {
      console.error('[inquiries/POST] Landing page lookup failed:', err)
      return NextResponse.json({ error: 'Failed to save inquiry' }, { status: 500 })
    }
    if (target == null) {
      return NextResponse.json({ error: 'Experience not found' }, { status: 404 })
    }
    tripTitle   = target.title
    tripCountry = target.country
    if (target.experienceId != null) {
      // FA-A.31: the page is linked to an offer, so the inquiry is that offer's, read here.
      let expPage: Awaited<ReturnType<typeof getActiveOfferOfPage>>
      try {
        expPage = await getActiveOfferOfPage(svc, target.experienceId)
      } catch (err) {
        console.error('[inquiries/POST] Offer lookup failed:', err)
        return NextResponse.json({ error: 'Failed to save inquiry' }, { status: 500 })
      }
      if (expPage == null) {
        return NextResponse.json({ error: 'Experience not found' }, { status: 404 })
      }
      tripTitle        = expPage.experience_name
      guideId          = expPage.guide_id
      tripCountry      = expPage.country
      pageId           = expPage.id
      pageVersion      = expPage.page_version
      experiencePageId = expPage.id
    }
  } else {
    // Fetch experience page title
    const { data: expPage } = await svc
      .from('experience_pages')
      .select('id, slug, guide_id, experience_name, country, page_version, min_days, max_days')
      .eq('id', parsed.data.experience_page_id!)
      .eq('status', 'active')
      .single()

    if (expPage == null) {
      return NextResponse.json({ error: 'Experience not found' }, { status: 404 })
    }

    tripTitle   = expPage.experience_name
    guideId     = expPage.guide_id
    tripCountry = expPage.country
    pageId      = expPage.id
    offerSlug   = expPage.slug
    pageVersion = expPage.page_version

    // FA-7.13 (tj 2026-12-16): the CMS look's form runs on the offer's rules, and the API holds it to
    // them — the brief's days within the offer's min/max. Its page is the offer's slug, read here,
    // never the one the request names, so conversion is compared per offer whatever the body says.
    if (parsed.data.page_version === 3) {
      const days = parsed.data.brief?.days ?? null
      if (days != null && (days < expPage.min_days || (expPage.max_days != null && days > expPage.max_days))) {
        const range = expPage.max_days != null ? `${expPage.min_days}–${expPage.max_days}` : `at least ${expPage.min_days}`
        return NextResponse.json(
          { error: 'Invalid input', details: { brief: [`This trip takes ${range} days`] } },
          { status: 400 },
        )
      }
      // FA-A.31: from the offer's public page under a hub, that page's address — checked, not believed.
      // A failed check costs the label, never the inquiry.
      const sent = pageSlug
      pageSlug = expPage.slug
      try {
        if (sent != null && await isPublicPageOfOffer(svc, sent, expPage.id)) pageSlug = sent
      } catch (err) {
        console.error('[inquiries/POST] Page check failed, keeping the offer slug:', err)
      }
    }
  }

  // Sort dates before storing
  const sortedDates = [...parsed.data.requested_dates].sort()

  // ── The v2 path. Everything below is derived from the validated brief, so the brief is
  //    the single version of the answers and the old columns are a projection of it.
  const brief = parsed.data.brief ?? null

  const requestedDates = brief != null ? requestedDatesFromBrief(brief) : sortedDates
  const partySize      = brief != null ? partySizeFromBrief(brief)      : parsed.data.party_size
  const tripLength     = brief != null ? tripLengthFromBrief(brief)     : (parsed.data.trip_length ?? null)
  const message        = brief != null
    ? composeBriefMessage(parsed.data.message, brief)
    : (parsed.data.message ?? null)

  // Until CONTRACT, `inquiries.guide_id` stays "the guide of the page" — on a v2 page that
  // is the active `primary` row of `experience_guides`, not the legacy column (proposal §7
  // step 3). A page with no primary row keeps today's value rather than losing its guide.
  if (brief != null && pageId != null) {
    try {
      guideId = (await getPrimaryGuideId(svc, pageId)) ?? guideId
    } catch (err) {
      console.error(`[inquiries/POST] Primary-guide lookup failed for page ${pageId}, keeping the page's guide_id:`, err)
    }
  }

  let inquiry: { id: string; status: string }
  try {
    inquiry = await createInquiry({
      tripId:            parsed.data.trip_id ?? null,
      experiencePageId,
      guideId,
      tripCountry,
      anglerName:        parsed.data.angler_name,
      anglerEmail:       parsed.data.angler_email,
      anglerCountry:     parsed.data.angler_country?.toUpperCase() ?? null,
      requestedDates,
      partySize,
      message,
      selectedOption:    parsed.data.selected_option ?? null,
      anglerPhone:         parsed.data.angler_phone ?? null,
      anglerPhoneCountry:  parsed.data.angler_phone_country?.toUpperCase() ?? null,
      tripLength,
      brief,
      pageVersion,
      gclid:             parsed.data.gclid ?? null,
      utm:               parsed.data.utm ?? null,
      pageVersionShown:  parsed.data.page_version ?? null,
      pageSlug,
      firstReferrerHost: parsed.data.first_referrer_host,
      landingPath:       parsed.data.landing_path,
      firstTouchAt:      parsed.data.first_touch_at,
      source:            'web_form',
      actor:             { kind: 'system' },
    })
  } catch (dbError) {
    console.error('[inquiries/POST] DB insert error:', dbError)
    return NextResponse.json({ error: 'Failed to save inquiry' }, { status: 500 })
  }

  // Suspicious (trap filled / filled too fast) wins over repeat: one event, no repeat lookup.
  const suspicion = suspicionReason(parsed.data.trip_notes_extra, parsed.data.form_elapsed_ms)
  const isSuspicious = suspicion != null

  // Repeat from the same e-mail within the window? The address in the form may belong to
  // someone else, so a repeat costs no AI call and no e-mail to the customer. A failed
  // lookup means "treat as new" — the behaviour from before this guard.
  let isRepeat = false
  if (!isSuspicious) {
    try {
      isRepeat = await hasRecentInquiryFromEmail(svc, {
        email:            parsed.data.angler_email,
        excludeInquiryId: inquiry.id,
        since:            new Date(Date.now() - REPEAT_WINDOW_MS),
      })
    } catch (err) {
      console.error(`[inquiries/POST] Repeat lookup failed for ${inquiry.id}, treating as new:`, err)
    }
  }

  const skipReason = suspicion ?? (isRepeat ? REPEAT_SKIP_REASON : null)
  if (skipReason != null) {
    try {
      await emitAutoSendDecision(svc, inquiry.id, null, false, null, [skipReason])
    } catch (err) {
      // The inquiry is saved and the skip still applies; losing the event is logged, not a 500.
      console.error(`[inquiries/POST] Skip event failed for ${inquiry.id}:`, err)
    }
  }

  // Both emails are awaited before responding — a bare un-awaited promise is silently dropped
  // on Vercel serverless once the response is returned and the function freezes. (The AI work
  // below does not have that problem: it runs in `after()`, which Vercel keeps alive via
  // `waitUntil`.)
  const baseUrl      = env.NEXT_PUBLIC_APP_URL
  const dashboardUrl = `${baseUrl}/admin/inquiries/${inquiry.id}`

  try {
    await Promise.all([
      isSuspicious
        ? Promise.resolve()
        : sendInquiryReceivedFaEmail({
            to:             env.FA_EMAIL ?? 'contact@fjordanglers.com',
            anglerName:     parsed.data.angler_name,
            anglerEmail:    parsed.data.angler_email,
            tripTitle,
            requestedDates,
            partySize,
            message,
            selectedOption: parsed.data.selected_option ?? null,
            inquiryId:      inquiry.id,
            dashboardUrl,
          }),
      isSuspicious || isRepeat
        ? Promise.resolve()
        : sendInquiryReceivedAnglerEmail({
            to:             parsed.data.angler_email,
            anglerName:     parsed.data.angler_name,
            tripTitle,
            tripCountry,
            requestedDates,
            partySize,
            inquiryId:      inquiry.id,
            replyByDate:    formatBusinessDay(addBusinessDays(new Date(), 2, 'Europe/Warsaw')),
          }),
    ])
  } catch (err) {
    // Log but don't fail the request — inquiry is already saved
    console.error('[inquiries/POST] Email error:', err)
  }

  console.log(`[inquiries/POST] Created inquiry ${inquiry.id} (${parsed.data.trip_id ? `trip ${parsed.data.trip_id}` : parsed.data.experience_page_id ? `page ${parsed.data.experience_page_id}` : `landing ${parsed.data.page_slug}, no offer`})`)

  if (parsed.data.newsletter && !isSuspicious) {
    const page = {
      offer:    pageId != null && offerSlug != null ? { id: pageId, slug: offerSlug } : null,
      pageSlug: parsed.data.page_slug ?? null,
      formType: parsed.data.form_type ?? null,
    }
    try {
      after(() => signUpFromInquiry(svc, { email: parsed.data.angler_email, ip: clientIp, page }))
    } catch (err) {
      console.error(`[inquiries/POST] Could not schedule the newsletter sign-up for ${inquiry.id}:`, err)
    }
  }

  if ((env.AI_AUTO_REPLY_ENABLED || env.AI_PHASE_ENABLED) && !isRepeat && !isSuspicious) {
    const inquiryId = inquiry.id
    const agentInput = {
      inquiryId,
      anglerName: parsed.data.angler_name,
      tripTitle,
      message,
      requestedDates,
      partySize,
    }

    // FA-1.61 — after the response. One callback, sequential: classify first, then auto-send,
    // each in its own try/catch so a throw in classify never prevents auto-send (as before).
    // Last, the phase and the summary (FA-A.21, its own switch): it reads the reply just sent.
    // `after()` itself throws synchronously outside a request scope or when `waitUntil` is
    // unavailable; the inquiry is already saved, so that is logged, never a 500.
    try {
      after(async () => {
        if (env.AI_AUTO_REPLY_ENABLED) {
          try {
            await classifyInquiry({ ...agentInput, apiKey: aiConfig.anthropicApiKey })
          } catch (err) {
            console.error('[inquiries/POST] Agent error:', err)
          }

          try {
            await autoSendReply({ inquiryId, counterpart: 'angler', channel: 'email' }, autoSendDeps)
          } catch (err) {
            console.error('[inquiries/POST] Auto-send error:', err)
          }
        }
        await runInquiryAi(inquiryId)
      })
    } catch (err) {
      console.error(`[inquiries/POST] Could not schedule the AI work for ${inquiryId}:`, err)
    }
  }

  return NextResponse.json({ id: inquiry.id, status: inquiry.status }, { status: 201 })
}
