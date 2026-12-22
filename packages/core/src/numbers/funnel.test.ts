import { describe, expect, it } from 'vitest'
import { bucketSizeOf, computeNumbers, eurCents, furthestStage, inRange, lengthOf, locationOf, offerValueOf, type NumbersInquiry } from './funnel'

const base: NumbersInquiry = {
  id: 'i', createdAt: '2020-03-10T10:00:00Z', status: 'new', depositPaidAt: null, deposit: null,
  tripCountry: null, tripLength: null, offerValue: null, legacyOfferTotalEur: null, statusChanges: [],
}
const change = (from: string | null, to: string, facts: unknown = undefined, occurredAt = '2020-03-11T10:00:00Z') =>
  ({ from, to, occurredAt, facts })

describe('furthestStage', () => {
  it.each([
    ['nothing logged, new', {}, 0],
    ['the current phase counts', { status: 'waiting_guide' }, 2],
    ['lost counts up to where it was', { status: 'lost', statusChanges: [change('offer_presented', 'lost')] }, 3],
    ['an old status maps as FA-A.20', { status: 'lost', statusChanges: [change('in_negotiation', 'lost')] }, 1],
    ['handed_over without a deposit is not Paid (rule 7)', { status: 'paid', statusChanges: [change('awaiting_payment', 'handed_over')] }, 4],
    ['a paid deposit is Paid, whatever the phase', { status: 'lost', depositPaidAt: '2020-03-12T10:00:00Z' }, 5],
    ['postponed is not a stage', { status: 'postponed', statusChanges: [change('qualifying', 'postponed')] }, 1],
  ] as const)('%s', (_name, row, stage) => {
    expect(furthestStage({ ...base, ...row, statusChanges: [...(row as Partial<NumbersInquiry>).statusChanges ?? []] })).toBe(stage)
  })
})

describe('location and trip length', () => {
  it('the newest facts win over the columns, the columns fill what facts do not say', () => {
    const inquiry = {
      ...base, tripCountry: 'Iceland', tripLength: '1',
      statusChanges: [
        change('new', 'qualifying', { location: 'Chile', trip_days: 5 }, '2020-03-11T10:00:00Z'),
        change('qualifying', 'waiting_guide', { location: 'Norway' }, '2020-03-12T10:00:00Z'),
      ],
    }
    expect([locationOf(inquiry), lengthOf(inquiry)]).toEqual(['Norway', 'multi_day'])
    expect([locationOf(base), lengthOf(base)]).toEqual(['Unknown', 'unknown'])
    expect(lengthOf({ ...base, tripLength: '1' })).toBe('day_trip')
    expect(lengthOf({ ...base, tripLength: '7+' })).toBe('multi_day')
  })
})

describe('money', () => {
  it('converts with the frozen rate, never without one', () => {
    expect(eurCents({ cents: 30_000, currency: 'NZD' }, 1.8)).toBe(16_667)
    expect(eurCents({ cents: 30_000, currency: 'eur' }, null)).toBe(30_000)
    expect(eurCents({ cents: 30_000, currency: 'USD' }, null)).toBeNull()
  })

  it('an offer without a rate takes the deposit’s rate only in the same currency', () => {
    const deposit = { cents: 10_000, currency: 'NZD', eurRate: 1.8 }
    expect(offerValueOf({ ...base, deposit, offerValue: { cents: 100_000, currency: 'nzd' } })?.rate).toBe(1.8)
    expect(offerValueOf({ ...base, deposit, offerValue: { cents: 100_000, currency: 'USD' } })?.rate).toBeNull()
    expect(offerValueOf(base)).toBeNull()
  })
})

describe('inRange', () => {
  it('reads the day in Warsaw', () => {
    const range = { from: '2020-03-01', to: '2020-03-31' }
    expect(inRange({ ...base, createdAt: '2020-02-29T23:30:00Z' }, range)).toBe(true)  // 1 III 00:30 CET
    expect(inRange({ ...base, createdAt: '2020-03-31T21:30:00Z' }, range)).toBe(true)  // 31 III 23:30 CEST
    expect(inRange({ ...base, createdAt: '2020-03-31T22:30:00Z' }, range)).toBe(false) // 1 IV 00:30 CEST
  })
})

describe('charts', () => {
  const on = (day: string, row: Partial<NumbersInquiry> = {}): NumbersInquiry => ({ ...base, id: `${day}-${Math.random()}`, createdAt: `${day}T10:00:00Z`, ...row })
  const paid = { status: 'paid', depositPaidAt: '2020-06-01T10:00:00Z', deposit: { cents: 20_000, currency: 'EUR', eurRate: null }, offerValue: { cents: 100_000, currency: 'EUR' } }

  it.each([
    ['2020-03-01', '2020-03-31', 'day'],
    ['2020-03-01', '2020-04-01', 'week'],
    ['2020-01-01', '2020-06-30', 'week'],   // 182 days
    ['2020-01-01', '2020-07-01', 'month'],
  ] as const)('%s – %s is cut by %s', (from, to, size) => {
    expect(bucketSizeOf(from, to)).toBe(size)
  })

  it('weeks start at the first day of the period and add up to the funnel and the sums', () => {
    const period = { from: '2020-03-02', to: '2020-04-12' }                  // 42 days: 6 weeks
    const previous = { from: '2020-01-20', to: '2020-03-01' }
    const { series, funnel, value, previousValue } = computeNumbers([
      on('2020-03-02', { tripCountry: 'Iceland' }), on('2020-03-08', paid), on('2020-03-09', { status: 'offer_presented' }),
      on('2020-04-12', { status: 'qualifying' }), on('2020-04-13'),          // the day after: not in the period
      on('2020-01-20', paid), on('2020-01-27'), on('2020-03-01'),            // previous: weeks 1, 2 and 6
    ], period, previous)

    expect(series.bucket).toBe('week')
    expect(series.points.map(p => [p.from, p.to])).toEqual([
      ['2020-03-02', '2020-03-08'], ['2020-03-09', '2020-03-15'], ['2020-03-16', '2020-03-22'],
      ['2020-03-23', '2020-03-29'], ['2020-03-30', '2020-04-05'], ['2020-04-06', '2020-04-12'],
    ])
    expect(series.points.map(p => p.counts[0])).toEqual([2, 1, 0, 0, 0, 1])
    expect(series.points.map(p => p.counts[3])).toEqual([1, 1, 0, 0, 0, 0])
    expect(series.points.map(p => p.counts[5])).toEqual([1, 0, 0, 0, 0, 0])
    expect(series.points.map(p => p.depositsEurCents)).toEqual([20_000, 0, 0, 0, 0, 0])
    expect(series.points.map(p => p.previousNew)).toEqual([1, 1, 0, 0, 0, 1])
    for (const stage of [0, 1, 2, 3, 4, 5]) {
      expect(series.points.reduce((sum, p) => sum + p.counts[stage], 0)).toBe(funnel[stage].count)
    }
    expect(series.points.reduce((sum, p) => sum + p.depositsEurCents, 0)).toBe(value.depositsEurCents)
    expect(series.points.reduce((sum, p) => sum + p.offersEurCents, 0)).toBe(value.offersEurCents)
    expect(previousValue).toMatchObject({ offersEurCents: 100_000, depositsEurCents: 20_000 })
  })

  it('months are calendar months, the first and the last cut to the period; All time starts at the first inquiry', () => {
    const rows = [on('2020-01-15'), on('2020-02-29'), on('2020-08-03', paid)]
    const cut = computeNumbers(rows, { from: '2020-01-10', to: '2020-08-05' }, null).series
    expect(cut.bucket).toBe('month')
    expect(cut.points.map(p => [p.from, p.to, p.counts[0], p.previousNew])).toEqual([
      ['2020-01-10', '2020-01-31', 1, null], ['2020-02-01', '2020-02-29', 1, null], ['2020-03-01', '2020-03-31', 0, null],
      ['2020-04-01', '2020-04-30', 0, null], ['2020-05-01', '2020-05-31', 0, null], ['2020-06-01', '2020-06-30', 0, null],
      ['2020-07-01', '2020-07-31', 0, null], ['2020-08-01', '2020-08-05', 1, null],
    ])
    const allTime = computeNumbers(rows, { from: null, to: '2020-08-05' }, null)
    expect(allTime.series.points[0].from).toBe('2020-01-15')
    expect(allTime.previousValue).toBeNull()
    expect(computeNumbers([], { from: null, to: '2020-08-05' }, null).series.points).toHaveLength(1)
  })

  it('a row and a stage carry what they were in the previous period', () => {
    const { byLocation, byLength, funnel } = computeNumbers([
      on('2020-03-10', { tripCountry: 'Iceland', ...paid }), on('2020-03-11', { tripCountry: 'Chile' }),
      on('2020-02-10', { tripCountry: 'Iceland', status: 'qualifying' }), on('2020-02-11', { tripCountry: 'Iceland', ...paid }),
    ], { from: '2020-03-01', to: '2020-03-31' }, { from: '2020-01-30', to: '2020-02-29' })
    expect(byLocation.map(r => [r.key, r.previous])).toEqual([
      ['Chile', { count: 0, offersEurCents: 0, depositsEurCents: 0 }],
      ['Iceland', { count: 2, offersEurCents: 100_000, depositsEurCents: 20_000 }],
    ])
    expect(byLength.find(r => r.key === 'unknown')?.previous?.count).toBe(2)
    expect(funnel.map(f => f.previousConversionPct)).toEqual([null, 100, 50, 100, 100, 100])
    expect(computeNumbers([], { from: null, to: '2020-03-31' }, null).byLength[0].previous).toBeNull()
  })
})
