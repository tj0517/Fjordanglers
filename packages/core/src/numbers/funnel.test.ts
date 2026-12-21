import { describe, expect, it } from 'vitest'
import { eurCents, furthestStage, inRange, lengthOf, locationOf, offerValueOf, type NumbersInquiry } from './funnel'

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
