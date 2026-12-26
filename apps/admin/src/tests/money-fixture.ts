/** Invented money for the tests of Week, Finances and Ads (FA-A.44): every number on the screens is a different one. */
import type { CostRows, FixedFee, Payment } from '@fa/core/money/rules'
import { addDays } from '@fa/core/numbers/period'

/** A Friday: the last full week is 14–20 December. */
export const TODAY = '2026-12-25'

let count = 0
const pay = (day: string, cents: number, over: Partial<Payment> & { currency?: string; eurRate?: number | null } = {}): Payment => {
  const { currency = 'EUR', eurRate = null, ...rest } = over
  const id = `p${++count}`
  return { inquiryId: id, name: `Client ${id}`, paidAt: `${day}T10:00:00Z`, deposit: { cents, currency, eurRate }, refunds: [], country: 'Iceland', fromAd: false, ...rest }
}
const refund = (cents: number, on: string) => ({ id: `${on}-${cents}`, cents, on, stripe: false })
const times = <T,>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i))

/** 4 PLN for 1 EUR; one day has no rate. */
export const NO_RATE_DAY = '2026-12-16'
export const rateOf = (day: string) => (day === NO_RATE_DAY ? null : 4)

export const PAYMENTS: Payment[] = [
  // The last full week: three bookings, one of them from an ad, and a payment given back in full.
  pay('2026-12-15', 111_111, { currency: 'USD', eurRate: 1.17, fromAd: true }),
  pay('2026-12-17', 70_049, { country: 'Patagonia', refunds: [refund(10_000, '2026-12-19')] }),
  pay('2026-12-20', 33_333, { country: null }),
  pay('2026-12-18', 55_500, { country: 'Norway', refunds: [refund(55_500, '2026-12-19')] }),
  // The week before: two.
  pay('2026-12-08', 81_234, { country: 'Patagonia', fromAd: true }), pay('2026-12-10', 20_051),
  // Earlier this year; June has only costs, and a rate is missing in October.
  pay('2026-10-05', 150_049), pay('2026-10-06', 90_000, { currency: 'NZD' }), pay('2026-08-20', 98_765, { country: 'New Zealand' }), pay('2026-05-11', 42_042),
  // The year before: one of its same days, one after them.
  pay('2025-11-03', 200_000), pay('2025-12-30', 300_000),
]

const fee = (over: Partial<FixedFee>): FixedFee => ({ id: 'f', name: 'Tool', plnCents: 41_234, cycle: 'monthly', active: true, firstMonth: '2026-05-01', lastMonth: null, ...over })
export const COSTS: CostRows = {
  rateOf,
  ads: [
    ...times(7, i => ({ day: addDays('2026-12-14', i), campaign: 'ice', plnCents: 10_111 + i })),
    ...times(7, i => ({ day: addDays('2026-12-07', i), campaign: i < 3 ? 'pat' : 'nobody', plnCents: 9_007 + i })),
    { day: '2026-06-10', campaign: 'ice', plnCents: 480_011 }, { day: '2026-10-10', campaign: 'nor', plnCents: 77_777 }, { day: '2025-12-20', campaign: 'ice', plnCents: 100_000 },
    // The first of the twelve weeks begins on 28 September.
    { day: '2026-09-28', campaign: 'ice', plnCents: 23_456 }, { day: '2026-09-27', campaign: 'ice', plnCents: 99_999 },
  ],
  fixed: [fee({}), fee({ id: 'g', name: 'Office', cycle: 'yearly', plnCents: 120_050, firstMonth: '2026-08-01' })],
  oneOff: [{ id: 'o', name: 'Photos', plnCents: 65_432, day: '2026-11-10' }],
  stripe: [{ inquiryId: PAYMENTS[1].inquiryId, money: { cents: 5_555, currency: 'PLN' }, chargedAt: '2026-12-17T10:00:01Z' }, { inquiryId: null, money: { cents: 801, currency: 'PLN' }, chargedAt: '2026-10-20T10:00:00Z' }],
}
export const CAMPAIGNS = new Map([['ice', 'Iceland'], ['pat', 'Patagonia'], ['nor', 'Norway']] as const)

/** Inquiries: 17 in the last week, 13 the week before, 5 in the first of the twelve, 8 the day before it. */
export const INQUIRIES = [
  ...times(17, i => ({ day: addDays('2026-12-14', i % 7), country: i < 9 ? 'Iceland' as const : i < 15 ? 'Patagonia' as const : null })),
  ...times(13, i => ({ day: addDays('2026-12-07', i % 7), country: i < 4 ? 'Finland' as const : 'Iceland' as const })),
  ...times(5, () => ({ day: '2026-09-28', country: 'Iceland' as const })),
  ...times(8, () => ({ day: '2026-09-27', country: 'Iceland' as const })),
]
export const OFFER_DAYS = [...times(9, i => addDays('2026-12-14', i % 7)), ...times(6, i => addDays('2026-12-07', i)), '2026-10-01']
export const GOALS = { earnedEurCents: 3_650_000, bookingsPerMonth: 16, adsMaxPercent: 10 }

/** The words of a screen, one after another: '|a|b|'. */
export const wordsOf = (html: string) => html.replace(/<!--.*?-->/g, '').replace(/<[^>]*>/g, '|').replace(/\|+/g, '|').replaceAll('&#x27;', "'")
