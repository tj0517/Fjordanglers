/** The money rules (FA-A.40) on exact, invented inputs. */
import { describe, expect, it } from 'vitest'
import { computeAds, computeMonths, computeWeek, countryFigures, lastFullWeek, type AdsRows, type WeekRows } from './screens'
import { adCountryOf, earnedOf, isBooking, paidOn, rateBook, totalsOf, type CostRows, type FixedFee, type Payment } from './rules'

const RATE = 4
/** 4 PLN for 1 EUR every day of 2026. */
const rateOf = () => RATE
const pay = (id: string, paidAt: string, cents: number, over: Partial<Payment> & { currency?: string; eurRate?: number | null } = {}): Payment => {
  const { currency = 'EUR', eurRate = null, ...rest } = over
  return { inquiryId: id, name: id, paidAt, deposit: { cents, currency, eurRate }, refunds: [], country: 'Iceland', fromAd: false, ...rest }
}
const refund = (cents: number, on: string) => ({ id: `${on}-${cents}`, cents, on, stripe: false })
const fee = (over: Partial<FixedFee> = {}): FixedFee => ({ id: 'f', name: 'Tool', plnCents: 40000, cycle: 'monthly', active: true, firstMonth: '2026-01-01', lastMonth: null, ...over })
const costs = (over: Partial<CostRows> = {}): CostRows => ({ ads: [], fixed: [], oneOff: [], stripe: [], rateOf, ...over })
const monthOf = (rows: CostRows & { payments: Payment[] }, today: string, month: string) => computeMonths(rows, today).find(m => m.month === month)!

describe('earnings and bookings', () => {
  it.each([
    ['EUR',                    pay('a', '2026-11-10T10:00:00Z', 20000), 20000, true],
    ['USD at its frozen rate', pay('a', '2026-11-10T10:00:00Z', 25000, { currency: 'USD', eurRate: 1.25 }), 20000, true],
    ['NZD at its frozen rate', pay('a', '2026-11-10T10:00:00Z', 38000, { currency: 'NZD', eurRate: 1.9 }), 20000, true],
    ['a partial refund',       pay('a', '2026-11-10T10:00:00Z', 25000, { currency: 'USD', eurRate: 1.25, refunds: [refund(5000, '2026-12-01')] }), 16000, true],
    ['two partial refunds adding up to the whole', pay('a', '2026-11-10T10:00:00Z', 20000, { refunds: [refund(5000, '2026-11-20'), refund(15000, '2026-12-01')] }), 0, false],
    ['a full refund',          pay('a', '2026-11-10T10:00:00Z', 20000, { refunds: [refund(20000, '2026-12-01')] }), 0, false],
    ['no frozen rate',         pay('a', '2026-11-10T10:00:00Z', 25000, { currency: 'USD' }), null, true],
  ] as const)('%s', (_name, payment, earned, booking) => {
    expect(earnedOf(payment)).toBe(earned)
    expect(isBooking(payment)).toBe(booking)
  })

  it('New Year’s Eve around midnight: the year is Warsaw’s', () => {
    const before = pay('old', '2026-12-31T22:59:59Z', 10000)
    const after = pay('new', '2026-12-31T23:00:00Z', 20000)
    expect([paidOn(before), paidOn(after)]).toEqual(['2026-12-31', '2027-01-01'])
    const week = computeWeek(weekRows({ payments: [before, after] }), '2027-01-02')
    expect(week.earned.cents).toBe(20000)
    expect(computeMonths({ ...costs(), payments: [before, after] }, '2027-01-02').map(m => [m.month, m.earnedCents])).toEqual([['2027-01', 20000], ['2026-12', 10000]])
  })

  it('a refund in a later month lowers the month of the payment', () => {
    const months = computeMonths({ ...costs(), payments: [pay('a', '2026-10-10T10:00:00Z', 20000, { refunds: [refund(5000, '2026-12-01')] })] }, '2026-12-25')
    expect(months.map(m => [m.month, m.earnedCents, m.refunds])).toEqual([['2026-12', 0, 0], ['2026-11', 0, 0], ['2026-10', 15000, 1]])
  })
})

describe('costs', () => {
  it('one month: ads, fixed fee, one-off and Stripe fee, each at the rate of its day', () => {
    const rates = rateBook([{ day: '2026-11-01', perEur: 4 }, { day: '2026-11-05', perEur: 5 }, { day: '2026-11-10', perEur: 4.5 }])
    const month = monthOf({
      ...costs({
        rateOf: rates, fixed: [fee()], ads: [{ day: '2026-11-05', campaign: 'c', plnCents: 10000 }],
        oneOff: [{ id: 'o', name: 'Photos', plnCents: 9000, day: '2026-11-10' }],
        // Charged a second after midnight: it still belongs to the payment's day.
        stripe: [{ inquiryId: 'a', money: { cents: 1800, currency: 'PLN' }, chargedAt: '2026-11-30T23:00:01Z' }],
      }),
      payments: [pay('a', '2026-11-10T10:00:00Z', 50000)],
    }, '2026-11-20', '2026-11')
    expect(month.costs).toEqual([
      { kind: 'ads', name: 'Google Ads', cents: 2000, noRate: 0 },
      { kind: 'stripe', name: 'Stripe fees', cents: 400, noRate: 0 },
      { kind: 'fixed', name: 'Tool', cents: 10000, noRate: 0 },
      { kind: 'one_off', name: 'Photos', cents: 2000, noRate: 0 },
    ])
    expect([month.earnedCents, month.costsCents, month.leftCents]).toEqual([50000, 14400, 35600])
  })

  it('switching a fee off, or changing today’s rate, changes no past month', () => {
    const at = (fixed: FixedFee, today: number) => computeMonths({
      ...costs({ fixed: [fixed], rateOf: rateBook([['2026-09-01', 4], ['2026-10-01', 4], ['2026-11-01', 4], ['2026-12-01', 4], ['2026-12-24', today]].map(([day, perEur]) => ({ day: String(day), perEur: Number(perEur) }))) }), payments: [],
    }, '2026-12-25').map(m => [m.month, m.costsCents])
    const on = at(fee({ firstMonth: '2026-09-01' }), 4)
    expect(on).toEqual([['2026-12', 10000], ['2026-11', 10000], ['2026-10', 10000], ['2026-09', 10000]])
    expect(at(fee({ firstMonth: '2026-09-01' }), 9)).toEqual(on)
    // tj: the last month still counts.
    expect(at(fee({ firstMonth: '2026-09-01', active: false, lastMonth: '2026-11-01' }), 4)).toEqual([['2026-12', 0], ...on.slice(1)])
  })

  it('a yearly fee is a twelfth a month; one that never counted and one without months are left out', () => {
    const months = computeMonths({ ...costs({ fixed: [
      fee({ cycle: 'yearly', plnCents: 48000, firstMonth: '2026-12-01' }),
      fee({ active: false, firstMonth: '2026-12-01', lastMonth: '2026-11-01' }),
      fee({ firstMonth: null }),
    ] }), payments: [] }, '2026-12-25')
    expect(months.map(m => [m.month, m.costsCents])).toEqual([['2026-12', 1000]])
  })

  it('a day without a rate stays out of the sum and is counted; the newest rate carries for a week', () => {
    const rates = rateBook([{ day: '2026-12-10', perEur: 4 }])
    expect([rates('2026-12-09'), rates('2026-12-17'), rates('2026-12-18')]).toEqual([null, 4, null])
    const month = monthOf({ ...costs({ rateOf: rates, ads: [{ day: '2026-12-09', campaign: 'c', plnCents: 400 }, { day: '2026-12-10', campaign: 'c', plnCents: 400 }] }), payments: [] }, '2026-12-25', '2026-12')
    expect([month.costsCents, month.noRate]).toEqual([100, 1])
  })
})

const weekRows = (over: Partial<WeekRows> = {}): WeekRows => ({
  payments: [], ads: [], rateOf, inquiryDays: [], offerDays: [], goals: { earnedEurCents: null, bookingsPerMonth: null, adsMaxPercent: null }, ...over,
})

describe('Week', () => {
  it('the last full Monday–Sunday, also on a Monday and on a Sunday', () => {
    expect(lastFullWeek('2026-12-25')).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    expect(lastFullWeek('2026-12-21')).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    expect(lastFullWeek('2026-12-20')).toEqual({ from: '2026-12-07', to: '2026-12-13' })
  })

  it('goals, the two weeks, and ads against earnings of the last three months', () => {
    const week = computeWeek(weekRows({
      goals: { earnedEurCents: 3650000, bookingsPerMonth: 5, adsMaxPercent: 10 },
      payments: [
        pay('a', '2026-12-15T10:00:00Z', 100000), pay('b', '2026-12-08T10:00:00Z', 100000), pay('c', '2026-03-01T10:00:00Z', 50000),
        pay('gone', '2026-12-16T10:00:00Z', 70000, { refunds: [refund(70000, '2026-12-17')] }),
      ],
      ads: [{ day: '2026-12-14', campaign: 'c', plnCents: 80000 }, { day: '2026-12-13', campaign: 'c', plnCents: 40000 }, { day: '2026-09-25', campaign: 'c', plnCents: 999999 }],
      inquiryDays: ['2026-12-14', '2026-12-20', '2026-12-21', '2026-12-07'], offerDays: ['2026-12-20', '2026-12-13'],
    }), '2026-12-25')
    expect(week.now).toEqual({ inquiries: 2, offers: 1, paid: 1, adSpend: { cents: 20000, noRate: 0 } })
    expect(week.before).toEqual({ inquiries: 1, offers: 1, paid: 1, adSpend: { cents: 10000, noRate: 0 } })
    // 359 of 365 days of a 36 500 € goal: 35 900 € by today.
    expect([week.earned.cents, week.aheadCents, week.bookings, week.adsPercent]).toEqual([250000, 250000 - 3590000, 2, 15])
  })

  it('no data, no goals, three months without earnings: nothing is divided by zero', () => {
    const week = computeWeek(weekRows({ ads: [{ day: '2026-12-14', campaign: 'c', plnCents: 100 }] }), '2026-01-01')
    expect(week).toMatchObject({ earned: { cents: 0 }, aheadCents: null, bookings: 0, adsPercent: null, now: { inquiries: 0, offers: 0, paid: 0 } })
  })
})

describe('Ads', () => {
  const rows: AdsRows = {
    rateOf, campaigns: new Map([['ice', 'Iceland'], ['pat', 'Patagonia']]),
    payments: [
      pay('a', '2026-12-02T10:00:00Z', 33333, { currency: 'USD', eurRate: 1.17, fromAd: true }), pay('b', '2026-12-03T10:00:00Z', 20001, { currency: 'USD', eurRate: 1.17 }),
      pay('c', '2026-12-04T10:00:00Z', 40000, { country: 'Patagonia', refunds: [refund(40000, '2026-12-20')] }),
      pay('d', '2026-12-05T10:00:00Z', 7777, { country: null, currency: 'NZD', eurRate: 1.93 }),
    ],
    ads: [{ day: '2026-12-01', campaign: 'ice', plnCents: 40001 }, { day: '2026-12-02', campaign: 'ice', plnCents: 39999 }, { day: '2026-12-02', campaign: 'new one', plnCents: 1111 }],
    inquiries: [{ day: '2026-12-01', country: 'Iceland' }, { day: '2026-12-01', country: 'Norway' }, { day: '2026-11-01', country: 'Sweden' }],
  }
  const period = { from: '2026-12-01', to: '2026-12-25' }

  it('a row per country with any data, "Not assigned" last, both costs per booking', () => {
    const ads = computeAds(rows, period)
    expect(ads.map(r => [r.country, r.inquiries, r.bookings, r.bookingsFromAds, r.costPerBooking, r.costPerAdBooking])).toEqual([
      ['Iceland', 1, 2, 1, 10000, 20000], ['Patagonia', 0, 0, 0, null, null], ['Norway', 1, 0, 0, null, null], [null, 0, 1, 0, 278, null],
    ])
  })

  it('the countries add up to Finances and to Week for the same period', () => {
    const ads = computeAds(rows, period)
    const month = monthOf({ ...costs({ ads: rows.ads }), payments: rows.payments }, period.to, '2026-12')
    const week = computeWeek(weekRows({ payments: rows.payments, ads: rows.ads }), period.to)
    const earned = ads.reduce((sum, r) => sum + r.earnedCents, 0)
    expect(earned).toBeGreaterThan(0)
    expect([earned, earned]).toEqual([month.earnedCents, week.earned.cents])
    expect(ads.reduce((sum, r) => sum + r.spend.cents, 0)).toBe(month.costsCents)
    expect(ads.reduce((sum, r) => sum + r.bookings, 0)).toBe(week.bookings)
    expect(totalsOf(rows.payments).bookings).toBe(week.bookings)
  })

  it('"Compare" on Destinations: every country with the figures of Ads, zeros without data, no "Not assigned" (FA-A.41)', () => {
    const ads = computeAds({ ...rows, rateOf: day => (day === '2026-12-02' ? null : RATE) }, period)
    const compare = countryFigures(ads)
    expect(compare.rows.map(r => r.country)).toEqual(['Iceland', 'New Zealand', 'Patagonia', 'Norway', 'Sweden', 'Finland', 'Denmark'])
    for (const row of compare.rows) {
      const own = ads.find(r => r.country === row.country)
      expect(row).toEqual({ country: row.country, inquiries: own?.inquiries ?? 0, bookings: own?.bookings ?? 0, earnedCents: own?.earnedCents ?? 0, spendCents: own?.spend.cents ?? 0 })
    }
    expect(compare.rows[0]).toMatchObject({ inquiries: 1, bookings: 2, spendCents: 10000 })
    // Iceland's day without a rate; the one of the campaign without a country is counted in Ads only.
    expect(compare.noRate).toBe(1)
  })

  it('nothing at all: only "Not assigned", with dashes', () => {
    expect(computeAds({ ...rows, payments: [], ads: [], inquiries: [] }, period)).toMatchObject([{ country: null, bookings: 0, costPerBooking: null, costPerAdBooking: null }])
  })

  it('Chile and Argentina are Patagonia; anything unknown is not assigned', () => {
    expect(['Chile', 'Argentina', 'Iceland', 'Unknown', 'Other', 'chile'].map(adCountryOf)).toEqual(['Patagonia', 'Patagonia', 'Iceland', null, null, null])
  })
})
