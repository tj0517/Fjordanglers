/**
 * Refunds of a deposit as Stripe reports them and as the card shows them (FA-A.40). SERVER-ONLY.
 *
 * A refund the database refuses for good (more than what is left of the deposit, another currency) is not
 * asked for again: it is kept as an event `payment.refund_refused` and stays open until that refund is
 * recorded. It is tried again when the owner takes back a refund marked by hand, and every day.
 */
import { createHash } from 'node:crypto'
import type { DbClient } from '@fa/db/db-client'
import { PAGE, readAll } from '@fa/db/read-all'
import { emitEvent } from '../events/emit'
import type { EventSource } from '../events/types'
import { warsawDayOf } from '../numbers/funnel'

export interface StripeRefund {
  inquiryId:  string
  sessionId:  string
  refundId:   string
  cents:      number
  currency:   string
  /** ISO time. */
  refundedAt: string
  /** It did not go through: it does not count. */
  failed:     boolean
}

type Recorded = 'recorded' | 'failed' | 'unchanged' | 'not_this_payment' | 'refused'

/** The answers of the database that sending the same refund again cannot change by itself. */
const REFUSED_FOR_GOOD = ['23514', '22008']

/** The same refund always gets the same event id, so the log holds one refusal however often it is reported. */
function refusalId(refundId: string): string {
  const hex = createHash('sha256').update(`payment.refund_refused:${refundId}`).digest('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`, hex.slice(20, 32)].join('-')
}

/** Saves what Stripe says about one refund. Throws when it could not be saved now and must be tried again. */
export async function recordStripeRefund(db: DbClient, refund: StripeRefund, source: EventSource): Promise<Recorded> {
  const { data, error } = await db.rpc('record_stripe_refund', {
    p_inquiry_id: refund.inquiryId, p_stripe_session_id: refund.sessionId, p_stripe_refund_id: refund.refundId,
    p_amount_cents: refund.cents, p_currency: refund.currency, p_refunded_at: refund.refundedAt, p_failed: refund.failed, p_source: source,
  })
  if (error == null) return data as Recorded
  if (!REFUSED_FOR_GOOD.includes(error.code)) throw new Error(`stripe refund: ${error.message}`)
  await emitEvent(db, {
    inquiryId: refund.inquiryId, type: 'payment.refund_refused', actor: { kind: 'system' }, source, channel: 'stripe',
    onceId: refusalId(refund.refundId),
    payload: {
      stripe_refund_id: refund.refundId, stripe_session_id: refund.sessionId, amount_cents: refund.cents,
      currency: refund.currency.toUpperCase(), refunded_at: refund.refundedAt, reason: error.message,
    },
  })
  return 'refused'
}

/** Stripe refunds that were refused and are still not recorded, oldest first; of one inquiry, or of all. */
export async function openRefusals(db: DbClient, inquiryId: string | null): Promise<StripeRefund[]> {
  const events = await readAll(after => {
    const query = db.from('inquiry_events').select('id, inquiry_id, payload').eq('type', 'payment.refund_refused')
    return (inquiryId == null ? query : query.eq('inquiry_id', inquiryId)).gt('id', after).order('id').limit(PAGE)
  })
  if (events.length === 0) return []
  const refused = events.map((e): StripeRefund => {
    const p = e.payload as Record<string, unknown>
    return {
      inquiryId: e.inquiry_id, sessionId: String(p.stripe_session_id), refundId: String(p.stripe_refund_id),
      cents: Number(p.amount_cents), currency: String(p.currency), refundedAt: String(p.refunded_at), failed: false,
    }
  })
  const { data, error } = await db.from('deposit_refunds').select('stripe_refund_id').in('stripe_refund_id', refused.map(r => r.refundId))
  if (error != null) throw new Error(`refunds: ${error.message}`)
  const recorded = new Set(data.map(r => r.stripe_refund_id))
  return refused.filter(r => !recorded.has(r.refundId)).sort((a, b) => a.refundedAt.localeCompare(b.refundedAt))
}

/** Tries the open ones again; returns how many are recorded now. */
export async function retryRefusals(db: DbClient, inquiryId: string | null, source: EventSource): Promise<number> {
  let recorded = 0
  for (const refund of await openRefusals(db, inquiryId)) {
    if (await recordStripeRefund(db, refund, source) === 'recorded') recorded++
  }
  return recorded
}

// ─── What the card and Finances show ──────────────────────────────────────────

export interface ShownRefund {
  id:       string
  cents:    number
  currency: string
  /** 'YYYY-MM-DD' */
  on:       string
  /** Made in Stripe; otherwise marked by hand. */
  stripe:   boolean
}

export interface RefundRow {
  id: string; amount_cents: number; currency: string; refunded_on: string; stripe_refund_id: string | null; taken_back_at: string | null
}

/** The refunds that count, oldest first. */
export function shownRefunds(rows: RefundRow[]): ShownRefund[] {
  return rows.filter(r => r.taken_back_at == null)
    .map(r => ({ id: r.id, cents: r.amount_cents, currency: r.currency, on: r.refunded_on, stripe: r.stripe_refund_id != null }))
    .sort((a, b) => a.on.localeCompare(b.on) || a.id.localeCompare(b.id))
}

/** Refunds marked by hand that have a Stripe refund of the same amount: probably one refund, counted twice (tj, 2026-12-25). */
export function twinsOf(refunds: Pick<ShownRefund, 'id' | 'cents' | 'stripe'>[]): string[] {
  return refunds.filter(r => !r.stripe && refunds.some(other => other.stripe && other.cents === r.cents)).map(r => r.id)
}

/** A refused refund as a screen shows it. */
export const shownRefusal = (r: StripeRefund) => ({ cents: r.cents, currency: r.currency, on: warsawDayOf(r.refundedAt) })
