/**
 * The deposit link: one Stripe product, price and payment link per inquiry (FA-1.29, FA-1.77; moved
 * out of apps/web/src/actions/messages.ts in FA-A.06).
 *
 * The caller checks who is asking BEFORE it calls these (requireAdmin in the server action) and passes
 * the actor; every change emits its event. The Stripe client, the site address and the AI settings
 * come in as `deps` and have no default.
 *
 * SERVER-ONLY: no `browser` export (package.json).
 */

import type Stripe from 'stripe'
import type { DbClient } from '@fa/db/db-client'
import type { AiConfig } from '../ai/config'
import { draftDepositLinkMessage } from '../ai/draft-deposit-link'
import type { ConversationMessage } from '../ai/extract-trip'
import { loadKnowledge } from '../ai/knowledge'
import { emitEvent, type EventActor } from '../events/emit'
import { formatDepositAmount } from '../inquiries/deposit'
import { getInquiryExperience, tripTitleOf, TRIP_TITLE_FALLBACK } from '../inquiries/experience-lookup'
import type { FunnelDeps } from '../inquiries/funnel-facts'
import { transition, TransitionError, type InquiryStatus } from '../inquiries/state'
import { checkProductDetails, linkProductFromEvents, type ProductDetails } from './product-details'

export interface DepositLinkDeps {
  stripe:  Stripe
  /** Site address without a trailing slash: after paying, the angler lands on `<siteUrl>/inquiry/<id>/confirmed`. */
  siteUrl: string
  /** For the draft of the message that carries the link. Without it no message is drafted (the new panel, FA-A.26). */
  ai?:     AiConfig
  /** What the app lets the funnel facts of a phase change use (FA-A.21). */
  funnel?: FunnelDeps
}

interface DepositLinkParams {
  inquiryId: string
  product:   ProductDetails
  actor:     EventActor
}

interface CreateDepositLinkParams extends DepositLinkParams {
  /**
   * The phases to walk to `awaiting_payment`, each through `transition()` from the one before (FA-A.26).
   * A step that fails switches the new link off and fails the call, so the link and the phase never
   * disagree. Without it: one step, and a failure is only logged (the old panel, as before).
   */
  phasePath?:       readonly InquiryStatus[]
  /** Refuse unless the inquiry's deposit is still this: the offer the person saw (FA-A.26). */
  expectedDeposit?: { amountCents: number; currency: string }
  /** When the active link already has this amount, give it this name and description too (FA-A.46). */
  updateText?:      boolean
}

/** Switches a link off in Stripe: its address stops taking payments. Throws what Stripe throws. */
export async function deactivateDepositLink(stripe: Stripe, linkId: string): Promise<void> {
  await stripe.paymentLinks.update(linkId, { active: false })
}

/**
 * Switches off the link that stands on the inquiry, and no other: the id must be the one the inquiry
 * holds (FA-A.23, called by the site for the new panel, which has no Stripe key). The row is left to the
 * caller. False: the inquiry does not hold this link. Throws what the read or Stripe throws.
 */
export async function switchOffInquiryLink(
  svc: DbClient,
  stripe: Stripe,
  { inquiryId, linkId }: { inquiryId: string; linkId: string },
): Promise<boolean> {
  const { data, error } = await svc.from('inquiries').select('deposit_payment_link_id').eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`Could not read inquiry ${inquiryId}: ${error.message}`)
  if (data?.deposit_payment_link_id !== linkId) return false
  await deactivateDepositLink(stripe, linkId)
  return true
}

/** The client paid, or is paying, through the link of an inquiry that was to be deleted (FA-A.38). */
export class LinkPaidError extends Error {
  constructor() {
    super('The client has just paid through this link. Reload the page in a minute.')
    this.name = 'LinkPaidError'
  }
}

/**
 * Closes the payment pages opened from a link: a page opened before the link was switched off can still be
 * paid. Throws LinkPaidError when one was paid already, or the payment is on its way.
 */
export async function closeLinkPages(stripe: Stripe, linkId: string): Promise<void> {
  for await (const page of stripe.checkout.sessions.list({ payment_link: linkId, status: 'open', limit: 100 })) {
    await stripe.checkout.sessions.expire(page.id)
  }
  // Last: whoever paid while the pages were being closed is found here, before our webhook has it.
  const complete = await stripe.checkout.sessions.list({ payment_link: linkId, status: 'complete', limit: 1 })
  if (complete.data.length > 0) throw new LinkPaidError()
}

export type CreateDepositLinkResult =
  /** `noEmail`: the client has no e-mail yet, so no message was drafted (FA-A.37). */
  | { success: true;  url: string; draftId?: string; draftError?: string; noEmail?: true }
  | { success: false; error: string }

/**
 * Creates the link for the amount saved on the inquiry, or returns the active one when the amount and
 * currency have not changed. Drafts the message to the angler, emits `payment.link_sent` and moves the
 * inquiry to `awaiting_payment`. A failed draft does not fail the link (O-23).
 */
export async function createDepositLink(
  svc:    DbClient,
  params: CreateDepositLinkParams,
  deps:   DepositLinkDeps,
): Promise<CreateDepositLinkResult> {
  const { inquiryId, product, actor, phasePath, expectedDeposit, updateText } = params
  const checked = checkProductDetails(product)
  if (!checked.ok) return { success: false, error: checked.error }
  const { name, description } = checked.details

  const { data: inq } = await svc
    .from('inquiries')
    .select('id, angler_name, angler_email, party_size, deposit_amount_cents, deposit_currency, deposit_payment_link_id, deposit_payment_link_url, deposit_paid_at, trip_id, experience_page_id, requested_dates, message, trip_country, assigned_guide_id, status')
    .eq('id', inquiryId)
    .single()
  if (inq == null) return { success: false, error: 'Inquiry not found' }
  // A link sent now could be paid from a phase that does not lead to paid (FA-A.20).
  if (inq.status === 'postponed') {
    return { success: false, error: 'The inquiry is postponed — restore it before creating a payment link' }
  }

  if (inq.deposit_paid_at != null) return { success: false, error: 'The deposit is already paid' }

  if (inq.deposit_amount_cents == null || inq.deposit_currency == null) {
    return { success: false, error: 'Deposit amount not set — save an amount before creating a link' }
  }

  const amountCents = inq.deposit_amount_cents
  const currency    = inq.deposit_currency.trim()  // uppercase per FA-1.28 (EUR, USD, ISK, NZD)
  if (expectedDeposit != null && (expectedDeposit.amountCents !== amountCents || expectedDeposit.currency !== currency)) {
    return { success: false, error: 'The deposit changed in the meantime. Reload the inquiry.' }
  }
  const walk = phasePath == null ? null : () => walkPhases(svc, inquiryId, phasePath, actor, deps.funnel)

  // ── One active link per inquiry ───────────────────────────────────────────
  // If a link already exists, check the amount/currency it was created for.
  // The payload of the latest payment.link_sent event for that link_id carries
  // { amount_cents, currency, link_id } — no new column needed.
  // The event is written after the link is claimed and the phase walked, so another call at the same
  // moment can see the link before its event. A missing event says nothing about the amount: Stripe does.
  if (inq.deposit_payment_link_id != null) {
    const { data: evtRow } = await svc
      .from('inquiry_events')
      .select('payload')
      .eq('inquiry_id', inquiryId)
      .eq('type', 'payment.link_sent')
      .order('occurred_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    const evt = evtRow?.payload as { link_id?: string; amount_cents?: number; currency?: string } | null
    let madeFor: { amountCents?: number | null; currency?: string }
    if (evt?.link_id === inq.deposit_payment_link_id) {
      madeFor = { amountCents: evt.amount_cents, currency: evt.currency }
    } else {
      try {
        const items = await deps.stripe.paymentLinks.listLineItems(inq.deposit_payment_link_id, { limit: 1 })
        const price = items.data[0]?.price
        madeFor = { amountCents: price?.unit_amount, currency: price?.currency.toUpperCase() }
      } catch (err) {
        console.error('[createPaymentLink] Could not read the current link:', err)
        return { success: false, error: 'Could not read the current payment link in Stripe. Please try again.' }
      }
    }
    if (madeFor.amountCents === amountCents && madeFor.currency === currency) {
      // Same amount and currency — re-use the existing Stripe link. The phase follows it too.
      const walked = await walk?.()
      if (walked != null) return { success: false, error: walked }
      if (updateText) {
        const updated = await updateDepositLinkDetails(svc, { inquiryId, product, actor }, deps)
        if (!updated.success) return { success: false, error: `The link stays as it was; its name and description were not changed: ${updated.error}` }
      }
      return { success: true, url: inq.deposit_payment_link_url! }
    }

    // Amount or currency changed — must deactivate the old link before creating a new one
    try {
      await deactivateDepositLink(deps.stripe, inq.deposit_payment_link_id)
    } catch (err) {
      console.error('[createPaymentLink] Could not deactivate old link:', err)
      return { success: false, error: `Could not deactivate old payment link — retry or contact support. (${err instanceof Error ? err.message : 'Stripe error'})` }
    }
  }

  // ── Fetch experience / trip title for the draft ───────────────────────────
  const experience   = await getInquiryExperience({
    experience_page_id: inq.experience_page_id ?? null,
    trip_id:            inq.trip_id ?? null,
  }).catch(() => null)
  const tripTitle      = tripTitleOf(experience) ?? TRIP_TITLE_FALLBACK
  const requestedDates = (inq.requested_dates ?? []) as string[]
  const partySize      = inq.party_size ?? 1

  // ── Create new Stripe link ────────────────────────────────────────────────
  // Product is created explicitly so we can set both name and description
  // (prices.create product_data has no description field — decision tj 2026-09-25).
  // One product per link, so renaming it later (updatePaymentLinkDetails) touches one link.
  // All four deposit currencies (EUR, USD, ISK, NZD) use ×100 storage — which matches
  // Stripe's unit_amount convention for these currencies (Stripe docs: ISK requires
  // a two-decimal representation ending in 00, e.g. 500 for 5 ISK — same ×100 as EUR).
  let paymentLink: { url: string; id: string; productId: string }
  try {
    const stripeProduct = await deps.stripe.products.create({
      name,
      description,
      metadata:    { inquiry_id: inquiryId },
    })
    const price = await deps.stripe.prices.create({
      currency:    currency.toLowerCase(),
      unit_amount: amountCents,
      product:     stripeProduct.id,
    })
    const link = await deps.stripe.paymentLinks.create({
      line_items: [{ price: price.id, quantity: 1 }],
      metadata:   { inquiry_id: inquiryId, payment_type: 'inquiry_deposit' },
      after_completion: {
        type:     'redirect',
        redirect: { url: `${deps.siteUrl}/inquiry/${inquiryId}/confirmed` },
      },
    })
    paymentLink = { url: link.url, id: link.id, productId: stripeProduct.id }
  } catch (err) {
    console.error('[createPaymentLink] Stripe error:', err)
    return { success: false, error: err instanceof Error ? err.message : 'Stripe error' }
  }

  // Persist link id and URL on the inquiry row atomically: two concurrent calls make one active
  // link. The PostgREST-based .is() filter on UPDATE is unreliable under load (the WHERE IS NULL
  // clause can be silently dropped), so we use a PL/pgSQL function that holds the row lock while
  // evaluating the condition. The loser gets won=false and the winner's URL to return.
  const previous = inq.deposit_payment_link_id
  const { data: claimRows, error: claimError } = await svc.rpc('claim_inquiry_deposit_link', {
    p_inquiry_id: inquiryId,
    p_link_id:    paymentLink.id,
    p_link_url:   paymentLink.url,
    ...(previous != null ? { p_previous: previous } : {}),
  })
  if (claimError != null || claimRows == null || claimRows.length === 0) {
    console.error('[createPaymentLink] saving the link failed:', claimError?.message)
    const off = await deactivateDepositLink(deps.stripe, paymentLink.id).then(() => true, (err: unknown) => {
      console.error('[createPaymentLink] a link that was not saved could not be switched off:', paymentLink.id, err)
      return false
    })
    return { success: false, error: off
      ? 'The link could not be saved on the inquiry, so it was switched off. Please try again.'
      : `The link could not be saved on the inquiry and could not be switched off in Stripe (${paymentLink.id}).` }
  }
  const { won, active_url: activeUrl } = claimRows[0]
  if (!won) {
    await deactivateDepositLink(deps.stripe, paymentLink.id).catch((err: unknown) => {
      console.error('[createPaymentLink] a link that was not saved could not be switched off:', paymentLink.id, err)
    })
    // active_url can be null at runtime (column is nullable in DB) even though typed as string
    if (!activeUrl) return { success: false, error: 'The inquiry changed in the meantime. Please try again.' }
    return { success: true, url: activeUrl }
  }

  if (walk != null) {
    const walked = await walk()
    if (walked != null) {
      await deactivateDepositLink(deps.stripe, paymentLink.id).catch((err: unknown) => {
        console.error('[createPaymentLink] could not switch off a link whose phase did not follow:', paymentLink.id, err)
      })
      await svc.from('inquiries').update({ deposit_payment_link_id: null, deposit_payment_link_url: null })
        .eq('id', inquiryId).eq('deposit_payment_link_id', paymentLink.id)
      return { success: false, error: `${walked} The link was switched off.` }
    }
  }

  // AI draft — always inserts a new row (never overwrites an existing draft).
  // If the draft fails, the link is still valid and visible on the card (O-23).
  let draftId:    string | undefined
  let draftError: string | undefined
  const noEmail = deps.ai != null && !inq.angler_email?.trim()
  if (deps.ai != null && !noEmail) {
    try {
      const amountString = formatDepositAmount(amountCents, currency)

      // Fetch thread messages for context
      const { data: threadData } = await svc
        .from('messages')
        .select('direction, channel, body, occurred_at, counterpart')
        .eq('inquiry_id', inquiryId)
        .neq('status', 'draft')
        .eq('automatic', false)
        .order('occurred_at', { ascending: true })
      const threadMessages = (threadData ?? []) as ConversationMessage[]

      // Fetch guide name
      let guideName: string | null = null
      if (inq.assigned_guide_id != null) {
        const { data: g } = await svc
          .from('guides')
          .select('full_name')
          .eq('id', inq.assigned_guide_id)
          .single()
        guideName = g?.full_name ?? null
      }

      // Load knowledge
      const { instructions, entries } = await loadKnowledge({
        country: inq.trip_country,
        guideId: inq.assigned_guide_id,
      })
      if (instructions == null) {
        throw new Error('No active instructions in agent_knowledge — add one before drafting.')
      }

      const draftText = await draftDepositLinkMessage({
        inquiryId,
        anglerName:      inq.angler_name,
        anglerMessage:   inq.message ?? null,
        requestedDates,
        partySize,
        status:          inq.status,
        guideName,
        instructions,
        knowledgeEntries: entries,
        tripTitle,
        amountString,
        linkUrl:         paymentLink.url,
        threadMessages,
        apiKey:          deps.ai.anthropicApiKey,
      })

      // Always INSERT — never overwrite an existing draft
      const { data: inserted, error: insertErr } = await svc
        .from('messages')
        .insert({
          inquiry_id:  inquiryId,
          channel:     'email',
          direction:   'outbound',
          counterpart: 'angler',
          body:        draftText,
          status:      'draft',
          drafted_by:  'agent',
          occurred_at: new Date().toISOString(),
        })
        .select('id')
        .single()
      if (insertErr != null) throw insertErr
      draftId = inserted.id
    } catch (err) {
      console.error('[createPaymentLink] draft error:', err)
      draftError = err instanceof Error ? err.message : 'Draft failed'
    }
  }

  await emitEvent(svc, {
    inquiryId,
    type:    'payment.link_sent',
    actor,
    source:  'app',
    channel: 'app',
    payload: { amount_cents: amountCents, currency, link_id: paymentLink.id, product_id: paymentLink.productId, name, description },
  })

  if (walk == null) {
    try {
      await transition(svc, inquiryId, 'awaiting_payment', {
        actor,
        reason: 'Payment link created',
        funnel: deps.funnel,
      })
    } catch (err) {
      if (!(err instanceof TransitionError && err.message.includes('already'))) {
        console.warn('[createPaymentLink] transition warn:', err)
      }
    }
  }

  return { success: true, url: paymentLink.url, draftId, draftError, ...(noEmail ? { noEmail } : {}) }
}

/**
 * Each step from the phase before it. A message for a person, or null when every step was made. Another
 * call for the same link may walk the same path at the same moment: a step it has made is skipped.
 */
async function walkPhases(
  svc: DbClient,
  inquiryId: string,
  path: readonly InquiryStatus[],
  actor: EventActor,
  funnel: FunnelDeps | undefined,
): Promise<string | null> {
  const readStatus = async () => (await svc.from('inquiries').select('status').eq('id', inquiryId).maybeSingle()).data?.status ?? null
  /** Where on the path a phase is; -1 when it is not on it. */
  const placeOf = (status: string | null) => path.findIndex(step => step === status)

  let from = await readStatus()
  let next = placeOf(from) + 1
  while (next < path.length) {
    const to = path[next]
    try {
      await transition(svc, inquiryId, to, { actor, reason: 'Payment link created', funnel, ...(from != null ? { expectedFrom: from } : {}) })
      from = to
      next += 1
    } catch (err) {
      const stale = err instanceof TransitionError && err.stale
      if (stale) {
        const now = await readStatus()
        // Further along the same path: go on from there. Anywhere else is someone's own change.
        if (placeOf(now) >= next) {
          from = now
          next = placeOf(now) + 1
          continue
        }
      }
      console.error('[createPaymentLink] the phase did not follow the link:', err instanceof Error ? err.message : err)
      return stale ? 'The inquiry changed in the meantime.' : `The phase could not be moved to ${to}.`
    }
  }
  return null
}

export type UpdateDepositLinkDetailsResult =
  | { success: true;  /** false: the link already had these values, nothing was written. */ changed: boolean }
  | { success: false; error: string }

/**
 * The name / description the angler sees on the active link's payment page. tj D3 (a): the product is
 * updated in Stripe, the link and its URL stay — Stripe renders the payment page from the product
 * ("The product's name and image are used to render the payment page",
 * docs.stripe.com/products-prices/how-products-and-prices-work). No inquiry column changes; the event
 * is the record.
 */
export async function updateDepositLinkDetails(
  svc:    DbClient,
  params: DepositLinkParams,
  deps:   Pick<DepositLinkDeps, 'stripe'>,
): Promise<UpdateDepositLinkDetailsResult> {
  const { inquiryId, product, actor } = params
  const checked = checkProductDetails(product)
  if (!checked.ok) return { success: false, error: checked.error }
  const after = checked.details

  const { data: inq } = await svc
    .from('inquiries')
    .select('deposit_payment_link_id, deposit_paid_at')
    .eq('id', inquiryId)
    .single()
  if (inq == null) return { success: false, error: 'Inquiry not found' }
  const linkId = inq.deposit_payment_link_id
  if (linkId == null) return { success: false, error: 'No active payment link — create one first' }
  if (inq.deposit_paid_at != null) return { success: false, error: 'The deposit is already paid' }

  const { data: evtRows, error: evtErr } = await svc
    .from('inquiry_events')
    .select('type, payload')
    .eq('inquiry_id', inquiryId)
    .in('type', ['payment.link_sent', 'payment.link_details_updated'])
    .order('occurred_at', { ascending: true })
    .order('id', { ascending: true })
  if (evtErr != null) return { success: false, error: evtErr.message }
  const recorded = linkProductFromEvents(evtRows ?? [], linkId)

  // Links created before FA-1.77 have no product id in the log: ask Stripe.
  let productId = recorded.productId
  let before    = recorded.details
  try {
    if (productId == null) {
      const items = await deps.stripe.paymentLinks.listLineItems(linkId, { limit: 1, expand: ['data.price.product'] })
      const p = items.data[0]?.price?.product
      if (p == null) return { success: false, error: 'Stripe returned no product for this link' }
      if (typeof p === 'string') {
        productId = p
      } else {
        productId = p.id
        if (before == null && !('deleted' in p && p.deleted === true)) {
          before = { name: p.name, description: p.description ?? '' }
        }
      }
    }
    if (before != null && before.name === after.name && before.description === after.description) {
      return { success: true, changed: false }
    }
    await deps.stripe.products.update(productId, { name: after.name, description: after.description })
  } catch (err) {
    console.error('[updatePaymentLinkDetails] Stripe error:', err)
    return { success: false, error: err instanceof Error ? err.message : 'Stripe error' }
  }

  await emitEvent(svc, {
    inquiryId,
    type:    'payment.link_details_updated',
    actor,
    source:  'app',
    channel: 'app',
    payload: { link_id: linkId, product_id: productId, before, after },
  })

  return { success: true, changed: true }
}
