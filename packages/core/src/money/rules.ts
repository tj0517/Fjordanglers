/**
 * Money (FA-A.40): the one definition of a booking, of earnings and of costs, used by Week, Finances and
 * Ads. Pure: the rows come from ./read.ts, so every rule is tested on exact inputs.
 *
 * The rules (tj, 2026-12-25, docs/tasks/FA-A.40.md):
 * - Earned: the whole deposit is our fee. It counts on the Warsaw day it was paid, at the rate frozen on
 *   the inquiry. A refund lowers the payment it belongs to, whenever it was made.
 * - Booking: a paid deposit that was not refunded in full.
 * - Costs: Google Ads on the day of the spend, a fixed fee in each of its months, a one-off cost on its
 *   day, a Stripe fee with its payment (a payout's fee on the day of the payout). PLN converts at the
 *   frozen rate of that day; a fixed fee at the rate of the first day of the month.
 * - Integer cents: every item is converted and rounded on its own, then summed, so any split of a period
 *   adds up to the whole. An item without a rate stays out of the sum and is counted.
 */
import { eurCents, warsawDayOf, type Money } from '../numbers/funnel'
import { addDays, type DayRange } from '../numbers/period'

/** The rows of Ads; the database holds the same list (ad_campaign_countries). */
export const AD_COUNTRIES = ['Iceland', 'New Zealand', 'Patagonia', 'Norway', 'Sweden', 'Finland', 'Denmark'] as const
export type AdCountry = (typeof AD_COUNTRIES)[number]

/** The row of Ads a trip's location belongs to; null: "Not assigned". */
export function adCountryOf(location: string): AdCountry | null {
  if (location === 'Chile' || location === 'Argentina') return 'Patagonia'
  return AD_COUNTRIES.find(c => c === location) ?? null
}

export interface Refund { id: string; cents: number; on: string; /** Made in Stripe; otherwise marked by hand. */ stripe: boolean }

export interface Payment {
  inquiryId: string
  name:      string
  paidAt:    string
  /** null: paid, but the amount was never saved. */
  deposit:   (Money & { eurRate: number | null }) | null
  /** Only the ones that count: not taken back, not failed. */
  refunds:   Refund[]
  country:   AdCountry | null
  /** The inquiry surely came from an ad: it carries a Google click id. */
  fromAd:    boolean
}

export const paidOn = (payment: Payment) => warsawDayOf(payment.paidAt)
const refundedCents = (payment: Pick<Payment, 'refunds'>) => payment.refunds.reduce((sum, r) => sum + r.cents, 0)

/** The deposit as the inquiry holds it; null: the amount was never saved. */
export function depositOf(row: { deposit_amount_cents: number | null; deposit_currency: string | null; deposit_eur_rate: number | null }): Payment['deposit'] {
  if (row.deposit_amount_cents == null || row.deposit_currency == null) return null
  return { cents: row.deposit_amount_cents, currency: row.deposit_currency, eurRate: row.deposit_eur_rate }
}

export function isBooking(payment: Pick<Payment, 'deposit' | 'refunds'>): boolean {
  return payment.deposit == null || refundedCents(payment) < payment.deposit.cents
}

/** What the payment earned, in EUR cents; null when it has no amount or no frozen rate. */
export function earnedOf(payment: Payment): number | null {
  if (payment.deposit == null) return null
  const kept = Math.max(0, payment.deposit.cents - refundedCents(payment))
  return eurCents({ cents: kept, currency: payment.deposit.currency }, payment.deposit.eurRate)
}

export interface EarnedTotals { earnedCents: number; bookings: number; bookingsFromAds: number; noRate: number }

export function totalsOf(payments: Payment[]): EarnedTotals {
  const totals: EarnedTotals = { earnedCents: 0, bookings: 0, bookingsFromAds: 0, noRate: 0 }
  for (const payment of payments) {
    const earned = earnedOf(payment)
    if (earned == null) totals.noRate++
    else totals.earnedCents += earned
    if (!isBooking(payment)) continue
    totals.bookings++
    if (payment.fromAd) totals.bookingsFromAds++
  }
  return totals
}

export const within = (day: string, { from, to }: DayRange) => (from == null || day >= from) && day <= to
export const paidWithin = (payments: Payment[], range: DayRange) => payments.filter(p => within(paidOn(p), range))

// ─── Costs ────────────────────────────────────────────────────────────────────

/** PLN for 1 EUR on a day; null when it is not known. */
export type RateOf = (day: string) => number | null

/** How long the newest stored rate stands in for the days after it, until their own arrive. */
const CARRIED_DAYS = 7

export function rateBook(rows: { day: string; perEur: number }[]): RateOf {
  const rates = new Map(rows.map(r => [r.day, r.perEur]))
  const last = [...rates.keys()].sort().at(-1)
  return day => rates.get(day)
    ?? (last != null && day > last && day <= addDays(last, CARRIED_DAYS) ? rates.get(last)! : null)
}

export interface AdSpend { day: string; campaign: string; plnCents: number }

export interface FixedFee {
  id:         string
  name:       string
  plnCents:   number
  cycle:      string
  active:     boolean
  /** 'YYYY-MM-DD', the first day of the month; null: a fee from before FA-A.40, its months are not set. */
  firstMonth: string | null
  lastMonth:  string | null
}

export interface OneOffCost { id: string; name: string; plnCents: number; day: string }

export interface StripeFee { inquiryId: string | null; money: Money; chargedAt: string }

export interface CostRows { ads: AdSpend[]; fixed: FixedFee[]; oneOff: OneOffCost[]; stripe: StripeFee[]; rateOf: RateOf }

export interface Cost { kind: 'ads' | 'fixed' | 'one_off' | 'stripe'; name: string; day: string; /** null: no rate. */ cents: number | null }

const inPln = (cents: number, day: string, rateOf: RateOf) => eurCents({ cents, currency: 'PLN' }, rateOf(day))

export const adCents = (spend: AdSpend, rateOf: RateOf) => inPln(spend.plnCents, spend.day, rateOf)

const monthStart = (day: string) => `${day.slice(0, 7)}-01`
/** The first day of the month after the one of `day`. */
export function nextMonth(day: string): string {
  return monthStart(addDays(monthStart(day), 31))
}

/** The months a fee counts in, up to the month of `today`. */
function monthsOf(fee: FixedFee, today: string): string[] {
  if (fee.firstMonth == null) return []
  const thisMonth = monthStart(today)
  const last = fee.cycle === 'one_time' ? fee.firstMonth : fee.lastMonth ?? (fee.active ? thisMonth : null)
  if (last == null) return []
  const months: string[] = []
  for (let month = fee.firstMonth; month <= last && month <= thisMonth; month = nextMonth(month)) months.push(month)
  return months
}

/** Every cost up to today, each with its day and its value in EUR. `payments` give a fee its day. */
export function costsOf(rows: CostRows, payments: Payment[], today: string): Cost[] {
  const paidDay = new Map(payments.map(p => [p.inquiryId, paidOn(p)]))
  return [
    ...rows.ads.map((ad): Cost => ({ kind: 'ads', name: 'Google Ads', day: ad.day, cents: adCents(ad, rows.rateOf) })),
    ...rows.fixed.flatMap(fee => {
      const plnCents = fee.cycle === 'yearly' ? Math.round(fee.plnCents / 12) : fee.plnCents
      return monthsOf(fee, today).map((day): Cost => ({ kind: 'fixed', name: fee.name, day, cents: inPln(plnCents, day, rows.rateOf) }))
    }),
    ...rows.oneOff.filter(c => c.day <= today).map((c): Cost => ({ kind: 'one_off', name: c.name, day: c.day, cents: inPln(c.plnCents, c.day, rows.rateOf) })),
    ...rows.stripe.map((fee): Cost => {
      const day = (fee.inquiryId == null ? undefined : paidDay.get(fee.inquiryId)) ?? warsawDayOf(fee.chargedAt)
      return { kind: 'stripe', name: 'Stripe fees', day, cents: eurCents(fee.money, fee.money.currency === 'PLN' ? rows.rateOf(day) : null) }
    }),
  ]
}

export interface CostTotals { cents: number; noRate: number }

export function sumOf(costs: { cents: number | null }[]): CostTotals {
  return {
    cents:  costs.reduce((sum, c) => sum + (c.cents ?? 0), 0),
    noRate: costs.filter(c => c.cents == null).length,
  }
}
