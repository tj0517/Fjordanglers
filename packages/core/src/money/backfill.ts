/**
 * Money from before FA-A.40, once: Stripe's fees and refunds of the deposits already paid, the fees of
 * payouts, the exchange rates, the months of the fixed fees. SERVER-ONLY. planBackfill() reads and says
 * what is missing; applyBackfill() saves it, and a second run finds nothing left. Run through
 * apps/web/scripts/money-backfill.mts.
 */
import type Stripe from 'stripe'
import type { DbClient } from '@fa/db/db-client'
import { PAGE, readAll } from '@fa/db/read-all'
import { warsawDayOf } from '../numbers/funnel'
import { fillDailyRates, missingRateDays, type FetchRates } from './rates'
import { payoutFees, readStripePayment, savePayoutFees, stripeDeposits, syncStripePayment, type PayoutFee } from './stripe-sync'

export interface FeeMonths { id: string; name: string; active: boolean; firstMonth: string; lastMonth: string | null }

export interface BackfillPlan {
  deposits:    { inquiryId: string; sessionId: string }[]
  /** Fees to save: how many, and how much per currency. */
  paymentFees: { count: number; pending: number; cents: Record<string, number> }
  /** Refunds not recorded yet, without saying whose. */
  refunds:     { cents: number; currency: string; on: string; failed: boolean }[]
  /**
   * Refunded in full in Stripe, yet partial here: the saved deposit is higher than what Stripe took, and
   * the saved amount counts. They stay bookings with `leftCents` earned. Of all deposits, also on a later run.
   */
  fullOnlyInStripe: { savedCents: number; chargedCents: number; refundedCents: number; leftCents: number; currency: string }[]
  payoutFees:  PayoutFee[]
  rateDays:    { count: number; from: string | null; to: string | null }
  /** Fixed fees without months, with the months proposed for them ('YYYY-MM'). */
  fixedFees:   FeeMonths[]
}

const addTo = (sums: Record<string, number>, currency: string, cents: number) => { sums[currency] = (sums[currency] ?? 0) + cents }

/** From the month a fee was entered; one that is off, to the month it was last changed. Only a proposal. */
async function feesWithoutMonths(db: DbClient): Promise<FeeMonths[]> {
  const { data, error } = await db.from('fixed_costs').select('id, name, active, created_at, updated_at').is('first_month', null).order('name')
  if (error != null) throw new Error(`fixed fees: ${error.message}`)
  return data.map(f => ({
    id: f.id, name: f.name, active: f.active,
    firstMonth: warsawDayOf(f.created_at).slice(0, 7), lastMonth: f.active ? null : warsawDayOf(f.updated_at).slice(0, 7),
  }))
}

/** The saved deposits, with what was marked as refunded by hand. */
async function savedDeposits(db: DbClient) {
  const rows = await readAll(after => db.from('inquiries').select('id, deposit_amount_cents, deposit_currency, deposit_refunds(amount_cents, stripe_refund_id, taken_back_at)')
    .not('deposit_paid_at', 'is', null).gt('id', after).order('id').limit(PAGE))
  return new Map(rows.map(r => [r.id, {
    cents: r.deposit_amount_cents, currency: r.deposit_currency,
    byHand: r.deposit_refunds.reduce((sum, f) => sum + (f.stripe_refund_id == null && f.taken_back_at == null ? f.amount_cents : 0), 0),
  }]))
}

const sumOf = (refunds: { cents: number }[]) => refunds.reduce((sum, r) => sum + r.cents, 0)

export async function planBackfill(db: DbClient, stripe: Stripe): Promise<BackfillPlan> {
  const [deposits, missingFee, payouts, days, fixedFees, saved, savedFees, savedRefunds] = await Promise.all([
    stripeDeposits(db, { onlyWithoutFee: false }), stripeDeposits(db, { onlyWithoutFee: true }), payoutFees(stripe, null),
    missingRateDays(db), feesWithoutMonths(db), savedDeposits(db),
    db.from('stripe_fees').select('balance_transaction_id').is('inquiry_id', null),
    db.from('deposit_refunds').select('stripe_refund_id').not('stripe_refund_id', 'is', null),
  ])
  for (const { error } of [savedFees, savedRefunds]) if (error != null) throw new Error(`saved money: ${error.message}`)
  const knownPayouts = new Set((savedFees.data ?? []).map(f => f.balance_transaction_id))
  const knownRefunds = new Set((savedRefunds.data ?? []).map(r => r.stripe_refund_id))
  const withoutFee = new Set(missingFee.map(d => d.inquiryId))

  const plan: BackfillPlan = {
    deposits, fixedFees,
    paymentFees: { count: 0, pending: 0, cents: {} },
    refunds:     [],
    fullOnlyInStripe: [],
    payoutFees:  payouts.filter(f => !knownPayouts.has(f.id)),
    rateDays:    { count: days.length, from: days[0] ?? null, to: days.at(-1) ?? null },
  }
  for (const { inquiryId, sessionId } of deposits) {
    const { charged, fee, refunds } = await readStripePayment(stripe, sessionId)
    if (withoutFee.has(inquiryId) && fee === 'pending') plan.paymentFees.pending++
    else if (withoutFee.has(inquiryId) && fee != null && fee !== 'pending') {
      plan.paymentFees.count++
      addTo(plan.paymentFees.cents, fee.currency.toUpperCase(), fee.cents)
    }
    for (const r of refunds) if (!knownRefunds.has(r.refundId)) plan.refunds.push({ cents: r.cents, currency: r.currency.toUpperCase(), on: warsawDayOf(r.refundedAt), failed: r.failed })

    const deposit = saved.get(inquiryId)
    const refundedCents = sumOf(refunds.filter(r => !r.failed))
    if (deposit?.cents == null || charged == null || refundedCents === 0 || refundedCents < charged.cents) continue
    const leftCents = deposit.cents - refundedCents - deposit.byHand
    if (leftCents > 0 && charged.currency.toUpperCase() === deposit.currency) {
      plan.fullOnlyInStripe.push({ savedCents: deposit.cents, chargedCents: charged.cents, refundedCents, leftCents, currency: deposit.currency })
    }
  }
  return plan
}

export interface BackfillResult { paymentFees: number; refunds: number; refused: number; payoutFees: number; rates: number; fixedFees: number }

/** Saves what the plan found; `months` are the ones tj agreed to, by fee id. */
export async function applyBackfill(db: DbClient, stripe: Stripe, fetchRates: FetchRates, plan: BackfillPlan, months: FeeMonths[]): Promise<BackfillResult> {
  const result: BackfillResult = { paymentFees: 0, refunds: 0, refused: 0, payoutFees: 0, rates: 0, fixedFees: 0 }
  for (const { inquiryId, sessionId } of plan.deposits) {
    const saved = await syncStripePayment(db, stripe, inquiryId, sessionId, 'backfill')
    if (saved.fee === 'saved') result.paymentFees++
    result.refunds += saved.refunds
    result.refused += saved.refused
  }
  result.payoutFees = await savePayoutFees(db, plan.payoutFees)
  for (const fee of months) {
    // Only a fee that still has no months: a second run, or a change made meanwhile, is left alone.
    const { data, error } = await db.from('fixed_costs')
      .update({ first_month: `${fee.firstMonth}-01`, last_month: fee.lastMonth == null ? null : `${fee.lastMonth}-01` })
      .eq('id', fee.id).is('first_month', null).select('id')
    if (error != null) throw new Error(`months of ${fee.name}: ${error.message}`)
    result.fixedFees += data.length
  }
  // Last: what was saved above may need older rates.
  result.rates = await fillDailyRates(db, fetchRates)
  return result
}
