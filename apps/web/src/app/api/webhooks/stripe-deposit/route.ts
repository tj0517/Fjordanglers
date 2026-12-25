/**
 * Stripe deposit webhook — /api/webhooks/stripe-deposit
 *
 * Listens for: checkout.session.completed, refund.created, refund.updated, refund.failed
 * Identifies inquiry deposit sessions by metadata.payment_type === 'inquiry_deposit'
 *
 * Two metadata paths (D1 — FA-1.16):
 *   • Checkout Session (sendDepositLink): metadata on the session itself
 *   • Payment Link (createPaymentLink): session.metadata is empty;
 *     metadata is fetched from the payment link via stripe.paymentLinks.retrieve()
 *
 * On success:
 *   • inquiries.deposit_paid_at, deposit_stripe_session_id — set atomically (D2 — FA-1.16)
 *   • inquiries.status → 'paid', through transition() (source 'webhook')
 *   • Sends the FA email (deposit received), awaited. The angler (confirmation) and guide
 *     (booking confirmed) emails are off behind POST_DEPOSIT_PARTY_EMAILS_ENABLED (FA-M.15)
 *
 * Idempotent: UPDATE … WHERE deposit_paid_at IS NULL RETURNING id — only the first
 * writer gets a row back; a second delivery sees 0 rows and returns without emitting.
 *
 * Then, on every delivery, also a repeated one (FA-A.40): what Stripe took for the payment and what was
 * refunded, read from Stripe and saved once by the database (@fa/core/money/stripe-sync). The deposit is
 * recorded before that and stays recorded whatever happens there.
 *
 * Error handling:
 *   • stripe.paymentLinks.retrieve failure → 500 (Stripe retries; safe due to D2)
 *   • fee or refund not read or not saved → 500 (Stripe retries; nothing is saved twice)
 *   • All other errors → 200 (logged; no retry needed)
 */

import { headers } from 'next/headers'
import type Stripe from 'stripe'
import { funnelDeps, stripe } from '@/lib/core-deps'
import { env } from '@/lib/env'
import { createServiceClient } from '@fa/db/server'
import { emitEvent } from '@fa/core/events/emit'
import { depositInquiryOf, syncStripePayment, syncStripeRefund } from '@fa/core/money/stripe-sync'
import { transitionToPaid } from '@fa/core/inquiries/state'
import { getInquiryExperience, tripTitleOf } from '@fa/core/inquiries/experience-lookup'
import {
  sendDepositConfirmedAnglerEmail,
  sendDepositConfirmedFaEmail,
  sendBookingConfirmedGuideEmail,
} from '@/lib/email'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Disabled by tj 2026-11-27 until the post-deposit flow is designed (FA-M.15): no email to the
// angler (deposit confirmed) or to the guide (booking confirmed) after a paid deposit. The FA
// email is not behind this switch and always goes out.
const POST_DEPOSIT_PARTY_EMAILS_ENABLED: boolean = false

// Thrown when a transient Stripe API failure means Stripe should retry the delivery.
class RetriableError extends Error {}

export async function POST(req: Request): Promise<Response> {
  const rawBody  = await req.text()
  const sig      = (await headers()).get('stripe-signature')

  if (sig == null) {
    return new Response('Missing stripe-signature header', { status: 400 })
  }

  // Use dedicated deposit webhook secret; fall back to main secret in local dev
  const secret =
    env.STRIPE_WEBHOOK_SECRET_DEPOSIT ??
    env.STRIPE_WEBHOOK_SECRET

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, secret)
  } catch (err) {
    console.error('[stripe-deposit/webhook] Invalid signature:', err)
    return new Response('Invalid signature', { status: 400 })
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object
      const inquiryId = await handleCheckoutCompleted(session)
      if (inquiryId != null) await orRetry(() => syncStripePayment(createServiceClient(), stripe, inquiryId, session.id, 'webhook'))
    } else if (event.type === 'refund.created' || event.type === 'refund.updated' || event.type === 'refund.failed') {
      const refund = event.data.object
      await orRetry(() => syncStripeRefund(createServiceClient(), stripe, refund))
    }
  } catch (err) {
    console.error('[stripe-deposit/webhook] Handler error:', err)
    if (err instanceof RetriableError) {
      return new Response('Service Unavailable', { status: 500 })
    }
  }

  return new Response('OK', { status: 200 })
}

/** A fee or a refund that was not read or saved: Stripe must send the event again. */
async function orRetry(run: () => Promise<unknown>): Promise<void> {
  try {
    await run()
  } catch (err) {
    throw new RetriableError(err instanceof Error ? err.message : 'money not saved')
  }
}

// ─── checkout.session.completed ───────────────────────────────────────────────

/** Records the deposit, once. Returns the inquiry of a paid deposit, also on a repeated delivery; null: not ours. */
async function handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<string | null> {
  if (session.payment_status !== 'paid') return null

  // The metadata of the session, or of its payment link when the session has none (Payment Link path — D1).
  let inquiryId: string | null
  try {
    inquiryId = await depositInquiryOf(stripe, session)
  } catch (err) {
    console.error('[stripe-deposit/webhook] Could not retrieve payment link metadata:', session.id, err)
    throw new RetriableError(`Payment link metadata unavailable: ${session.id}`)
  }
  if (inquiryId == null) return null

  const svc = createServiceClient()

  // Atomic conditional update (D2): sets deposit_paid_at only when currently NULL.
  // If two deliveries race, exactly one writer gets a row back; the other sees empty.
  const { data: updated } = await svc
    .from('inquiries')
    .update({
      deposit_paid_at:           new Date().toISOString(),
      deposit_stripe_session_id: session.id,
    })
    .eq('id', inquiryId)
    .is('deposit_paid_at', null)
    .select('id, angler_email, angler_name, angler_country, trip_country, requested_dates, party_size, deposit_amount, deposit_amount_cents, deposit_currency, deposit_eur_rate, trip_id, experience_page_id, guide_id')

  if (!updated || updated.length === 0) {
    // Idempotency guard: already processed, or inquiry_id not found.
    console.log('[stripe-deposit/webhook] Skipped — already processed or not found:', inquiryId)
    return inquiryId
  }

  const existing = updated[0]

  console.log(`[stripe-deposit/webhook] Deposit paid for inquiry ${inquiryId} — session ${session.id}`)

  try {
    await emitEvent(svc, {
      inquiryId,
      type:    'payment.received',
      actor:   { kind: 'system' },
      source:  'webhook',
      channel: 'stripe',
      payload: {
        stripe_session_id: session.id,
        amount_cents:      session.amount_total ?? 0,
        currency:          (session.currency ?? 'eur').toUpperCase(),
      },
    })
  } catch (err) {
    console.error('[stripe-deposit/webhook] emitEvent(payment.received) error:', err)
  }

  try {
    await transitionToPaid(svc, inquiryId, {
      actor:   { kind: 'system' },
      source:  'webhook',
      channel: 'stripe',
      reason:  `Stripe checkout session ${session.id} completed`,
      funnel:  funnelDeps,
    })
  } catch (err) {
    // The deposit is real and recorded in deposit_paid_at; the status is not. Loud,
    // but not fatal — the webhook still returns 200 and the admin can move it by hand.
    console.error('[stripe-deposit/webhook] transition error:', err)
  }

  // Fetch guide details for emails
  const { data: guide } = existing.guide_id != null
    ? await svc.from('guides').select('full_name, invite_email').eq('id', existing.guide_id).single()
    : { data: null }

  // Runs after the payment is recorded; the lookup never throws, so a missing title
  // can only fall back to the generic one, never fail the webhook.
  const tripTitle        = tripTitleOf(await getInquiryExperience({
    experience_page_id: existing.experience_page_id,
    trip_id:            existing.trip_id,
  }))
  const guideName        = guide?.full_name     ?? 'the guide'
  const guideEmail       = guide?.invite_email  ?? null
  // FA-1.28: prefer frozen-rate calculation; fall back to legacy deposit_amount (EUR).
  const depositAmountEur =
    existing.deposit_amount_cents != null && existing.deposit_eur_rate != null
      ? existing.deposit_amount_cents / existing.deposit_eur_rate / 100
      : existing.deposit_amount ?? 0
  const requestedDates   = existing.requested_dates ?? []

  // Every send is awaited: an un-awaited promise is dropped on Vercel once the response is
  // returned and the function freezes (FA-M.15, same rule as POST /api/inquiries). The payment
  // is already recorded, so a failed send is logged and the webhook still answers 200.
  try {
    await sendDepositConfirmedFaEmail({
      to:               env.FA_EMAIL ?? 'contact@fjordanglers.com',
      anglerName:       existing.angler_name,
      anglerEmail:      existing.angler_email ?? 'No e-mail yet',
      tripTitle,
      requestedDates,
      partySize:        existing.party_size ?? 1,
      depositAmountEur,
      stripeSessionId:  session.id,
      inquiryId,
    })
  } catch (err) {
    console.error('[stripe-deposit/webhook] FA email error:', err)
  }

  if (!POST_DEPOSIT_PARTY_EMAILS_ENABLED) return inquiryId

  if (existing.angler_email != null) try {
    await sendDepositConfirmedAnglerEmail({
      to:               existing.angler_email,
      anglerName:       existing.angler_name,
      tripTitle,
      tripCountry:      existing.trip_country,
      guideName:        guide?.full_name ?? null,
      requestedDates,
      partySize:        existing.party_size ?? 1,
      depositAmountEur,
      inquiryId,
    })
  } catch (err) {
    console.error('[stripe-deposit/webhook] Angler email error:', err)
  }

  if (guideEmail == null) return inquiryId

  try {
    await sendBookingConfirmedGuideEmail({
      to:             guideEmail,
      guideName,
      tripTitle,
      anglerName:     existing.angler_name,
      anglerCountry:  existing.angler_country ?? '—',
      requestedDates,
      partySize:      existing.party_size ?? 1,
      inquiryId,
    })
  } catch (err) {
    console.error('[stripe-deposit/webhook] Guide email error:', err)
  }
  return inquiryId
}
