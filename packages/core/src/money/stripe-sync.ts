/**
 * What Stripe took and what it gave back (FA-A.40): the fee of a deposit, its refunds, the fees of
 * payouts. SERVER-ONLY. Always reads the current state from Stripe instead of trusting an event, so a
 * repeated, late or out-of-order one changes nothing; the database saves each fee and refund once.
 *
 * It never touches the deposit itself. It throws when something could not be read or saved: the webhook
 * answers 500 and Stripe sends the event again.
 */
import type Stripe from 'stripe'
import type { DbClient } from '@fa/db/db-client'
import { readAll, PAGE } from '@fa/db/read-all'
import { recordStripeRefund, type StripeRefund } from './refunds'

type Source = 'webhook' | 'backfill' | 'cron'

export interface SyncResult {
  /** `pending`: Stripe has not settled the payment yet, its fee is not known; the daily job comes back. */
  fee:     'saved' | 'unchanged' | 'pending' | 'none'
  /** Refunds that changed something. */
  refunds: number
  /** Refunds that do not fit the deposit: kept as an open refusal the owner sees (./refunds.ts). */
  refused: number
}

const idOf = (value: string | { id: string } | null) => (typeof value === 'string' ? value : value?.id ?? null)
const isoOf = (seconds: number) => new Date(seconds * 1000).toISOString()

export interface PaymentInStripe {
  /** What the client paid; null: no charge. */
  charged: { cents: number; currency: string } | null
  /** `pending`: not settled yet; null: no charge. */
  fee:     { id: string; cents: number; currency: string; chargedAt: string } | 'pending' | null
  refunds: Pick<StripeRefund, 'refundId' | 'cents' | 'currency' | 'refundedAt' | 'failed'>[]
}

/** The payment behind one checkout session as Stripe holds it now. Reads only. */
export async function readStripePayment(stripe: Stripe, sessionId: string): Promise<PaymentInStripe> {
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent.latest_charge.balance_transaction'] })
  const intent = session.payment_intent
  if (intent == null || typeof intent === 'string') return { charged: null, fee: null, refunds: [] }

  let charged: PaymentInStripe['charged'] = null
  let fee: PaymentInStripe['fee'] = null
  const charge = intent.latest_charge
  if (charge != null && typeof charge !== 'string') {
    charged = { cents: charge.amount, currency: charge.currency }
    const settled = charge.balance_transaction
    fee = settled == null || typeof settled === 'string'
      ? 'pending'
      : { id: settled.id, cents: settled.fee, currency: settled.currency, chargedAt: isoOf(charge.created) }
  }
  const refunds: PaymentInStripe['refunds'] = []
  for await (const refund of stripe.refunds.list({ payment_intent: intent.id, limit: 100 })) {
    refunds.push({
      refundId: refund.id, cents: refund.amount, currency: refund.currency, refundedAt: isoOf(refund.created),
      failed: refund.status === 'failed' || refund.status === 'canceled',
    })
  }
  return { charged, fee, refunds }
}

/** The fee and the refunds of the payment behind one checkout session, saved on its inquiry. */
export async function syncStripePayment(db: DbClient, stripe: Stripe, inquiryId: string, sessionId: string, source: Source): Promise<SyncResult> {
  const { fee, refunds } = await readStripePayment(stripe, sessionId)
  const result: SyncResult = { fee: fee === 'pending' ? 'pending' : 'none', refunds: 0, refused: 0 }
  if (fee != null && fee !== 'pending') {
    const { data, error } = await db.rpc('record_payment_fee', {
      p_inquiry_id: inquiryId, p_stripe_session_id: sessionId, p_balance_transaction_id: fee.id,
      p_fee_cents: fee.cents, p_currency: fee.currency, p_charged_at: fee.chargedAt,
    })
    if (error != null) throw new Error(`stripe fee: ${error.message}`)
    result.fee = data ? 'saved' : 'unchanged'
  }
  for (const refund of refunds) {
    const saved = await recordStripeRefund(db, { inquiryId, sessionId, ...refund }, source)
    if (saved === 'refused') result.refused++
    else if (saved === 'recorded' || saved === 'failed') result.refunds++
  }
  return result
}

/** The inquiry a checkout session's metadata names; null: not a deposit of ours. */
export async function depositInquiryOf(stripe: Stripe, session: Stripe.Checkout.Session): Promise<string | null> {
  let metadata = session.metadata
  const link = idOf(session.payment_link)
  // A session made from a payment link may carry no metadata of its own (FA-1.16).
  if (metadata?.payment_type == null && link != null) metadata = (await stripe.paymentLinks.retrieve(link)).metadata
  return metadata?.payment_type === 'inquiry_deposit' ? metadata.inquiry_id ?? null : null
}

/** A refund event: finds whose payment it is and reads that payment again. null: not a deposit of ours. */
export async function syncStripeRefund(db: DbClient, stripe: Stripe, refund: Pick<Stripe.Refund, 'payment_intent'>): Promise<SyncResult | null> {
  const intent = idOf(refund.payment_intent)
  if (intent == null) return null
  const { data: [session] } = await stripe.checkout.sessions.list({ payment_intent: intent, limit: 1 })
  if (session == null) return null
  const inquiryId = await depositInquiryOf(stripe, session)
  return inquiryId == null ? null : syncStripePayment(db, stripe, inquiryId, session.id, 'webhook')
}

/** Deposits paid through Stripe, all of them or only the ones whose fee is not saved yet. */
export async function stripeDeposits(db: DbClient, { onlyWithoutFee }: { onlyWithoutFee: boolean }): Promise<{ inquiryId: string; sessionId: string }[]> {
  const rows = await readAll(after => db.from('inquiries').select('id, deposit_stripe_session_id, stripe_fees(balance_transaction_id)')
    .not('deposit_paid_at', 'is', null).not('deposit_stripe_session_id', 'is', null).gt('id', after).order('id').limit(PAGE))
  return rows
    .filter(r => !onlyWithoutFee || r.stripe_fees == null)
    .map(r => ({ inquiryId: r.id, sessionId: r.deposit_stripe_session_id! }))
}

export interface PayoutFee { id: string; feeCents: number; currency: string; chargedAt: string }

/** What Stripe charged for payouts to our bank account since a moment (null: ever). */
export async function payoutFees(stripe: Stripe, since: Date | null): Promise<PayoutFee[]> {
  const fees: PayoutFee[] = []
  const created = since == null ? undefined : { gte: Math.floor(since.getTime() / 1000) }
  for (const type of ['payout', 'payout_cancel', 'payout_failure']) {
    for await (const t of stripe.balanceTransactions.list({ type, limit: 100, ...(created != null && { created }) })) {
      if (t.fee !== 0) fees.push({ id: t.id, feeCents: t.fee, currency: t.currency.toUpperCase(), chargedAt: isoOf(t.created) })
    }
  }
  return fees
}

/** Saves the ones not saved yet; returns how many. */
export async function savePayoutFees(db: DbClient, fees: PayoutFee[]): Promise<number> {
  if (fees.length === 0) return 0
  const { data, error } = await db.from('stripe_fees').upsert(
    fees.map(f => ({ balance_transaction_id: f.id, fee_cents: f.feeCents, currency: f.currency, charged_at: f.chargedAt })),
    { onConflict: 'balance_transaction_id', ignoreDuplicates: true },
  ).select('balance_transaction_id')
  if (error != null) throw new Error(`payout fees: ${error.message}`)
  return data.length
}
