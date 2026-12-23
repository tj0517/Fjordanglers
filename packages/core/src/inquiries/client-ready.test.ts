/** FA-A.34 — the rules of a client ready for their guide, without the database. */
import { describe, expect, it } from 'vitest'
import {
  askedDatesText, confirmedAmount, guideAmountText, hasNoDatesException, missingFor, readGuideAmount, suggestAmount,
  type AmountSources, type ReadyRow,
} from './client-ready'
import { dueToday } from './care'

const GUIDE = '11111111-1111-4111-8111-111111111111'
const complete: ReadyRow = {
  status: 'paid', assigned_guide_id: GUIDE, guide_assignment_no: 2,
  care:  { predates_care: false, trip_start: '2027-05-06', trip_end: '2027-05-09' },
  terms: { no_dates_at: null, amount_cents: 200000, currency: 'EUR', lines: [], amount_assignment_no: 2 },
}
const nbsp = (text: string) => text.replaceAll('_', '\u00a0')

describe('missingFor', () => {
  it('a client with everything misses nothing; one with nothing misses all three, in order', () => {
    expect(missingFor(complete)).toEqual([])
    expect(missingFor({ ...complete, assigned_guide_id: null, care: null, terms: null })).toEqual(['guide', 'dates', 'amount'])
  })

  it('the exception stands in for dates only until they are confirmed', () => {
    const voucher = { ...complete, care: null, terms: { ...complete.terms!, no_dates_at: '2026-12-23T10:00:00Z' } }
    expect(missingFor(voucher)).toEqual([])
    expect(hasNoDatesException(voucher)).toBe(true)
    expect(hasNoDatesException({ ...voucher, care: complete.care })).toBe(false)
  })

  it('RED: an amount confirmed for another assignment does not count, though it is still there to suggest', () => {
    const changed = { ...complete, guide_assignment_no: 3 }
    expect(confirmedAmount(changed)).toBeNull()
    expect(missingFor(changed)).toEqual(['amount'])
  })

  it('only paid trips, and completed ones since "Opieka", have marks', () => {
    const bare = { ...complete, assigned_guide_id: null, care: null, terms: null }
    for (const status of ['new', 'awaiting_payment', 'lost', 'cancelled']) expect(missingFor({ ...bare, status })).toEqual([])
    for (const status of ['paid', 'handed_over', 'completed']) expect(missingFor({ ...bare, status })).toHaveLength(3)
    expect(missingFor({ ...bare, status: 'completed', care: { predates_care: true, trip_start: null, trip_end: null } })).toEqual([])
  })

  it('"Opieka" does not ask a voucher for its dates', () => {
    const done = { cared: true, before_30: false, before_7: false, after_trip: false }
    const state = { status: 'paid', predatesCare: false, dates: null, done }
    expect(dueToday({ ...state, noDates: false }, '2026-12-23')).toEqual(['confirm_dates'])
    expect(dueToday({ ...state, noDates: true }, '2026-12-23')).toEqual([])
  })
})

describe('readGuideAmount', () => {
  const lines = (...pairs: [string, string][]) => pairs.map(([name, amount]) => ({ name, amount }))

  it('reads the amount alone, and lines that add up; an empty line is not a line', () => {
    expect(readGuideAmount({ amount: '2 000', currency: 'EUR', lines: lines(['', '']) })).toEqual({ ok: true, value: { cents: 200000, currency: 'EUR', lines: [] } })
    expect(readGuideAmount({ amount: '2000', currency: 'EUR', lines: lines([' Guiding, 4 days ', '1600'], ['Boat', '400']) })).toEqual({
      ok: true, value: { cents: 200000, currency: 'EUR', lines: [{ name: 'Guiding, 4 days', cents: 160000 }, { name: 'Boat', cents: 40000 }] },
    })
  })

  it.each([
    ['lines that do not add up', '2000', lines(['Guiding', '1500'], ['Boat', '400']), nbsp('The lines add up to EUR_1_900, the amount is EUR_2_000')],
    ['a line without a name', '2000', lines(['', '2000']), 'Every line needs a name.'],
    ['a line without an amount', '2000', lines(['Boat', '']), 'Boat: enter an amount like 400 or 400.50.'],
    ['an amount of zero', '0', [], 'Enter an amount like 2000 or 2000.50.'],
    ['an amount below zero', '-5', [], 'Enter an amount like 2000 or 2000.50.'],
    ['an ambiguous amount', '2,000', [], 'Enter an amount like 2000 or 2000.50.'],
  ])('RED: refuses %s', (_what, amount, typed, message) => {
    expect(readGuideAmount({ amount, currency: 'EUR', lines: typed })).toEqual({ ok: false, message })
  })
})

describe('suggestAmount', () => {
  const deal = { total: 2400, commission: 400, currency: 'EUR' }
  const none: AmountSources = { previous: null, offer: null, deposit: null, deal: { total: null, commission: null, currency: 'EUR' } }
  const amountOf = (sources: Partial<AmountSources>) => {
    const suggested = suggestAmount({ ...none, ...sources })
    return suggested == null ? null : [suggested.cents, suggested.currency]
  }

  it('the previous amount with its lines comes first, then the guide’s price of the offer', () => {
    const previous = { cents: 500, currency: 'USD', lines: [{ name: 'Boat', cents: 500 }] }
    const offer = { clientCents: 240000, guideCents: 200000, currency: 'EUR' }
    expect(suggestAmount({ ...none, previous, offer, deal })).toEqual(previous)
    expect(amountOf({ offer, deal: { ...deal, commission: 1 } })).toEqual([200000, 'EUR'])
  })

  it('older deals: the stored total without the commission, in the currency of the deal', () => {
    expect(amountOf({ deal })).toEqual([200000, 'EUR'])
    expect(amountOf({ deal, offer: { clientCents: 239000, guideCents: null, currency: 'EUR' }, deposit: { cents: 40000, currency: 'EUR' } })).toEqual([200000, 'EUR'])
    expect(amountOf({ deal: { total: 1234.56, commission: 205.76, currency: 'USD' } })).toEqual([102880, 'USD'])
  })

  it('New Zealand: offer and deposit in NZD, old numbers in USD → NZD from the offer; without an offer, USD', () => {
    const usd = { total: 2300, commission: 400, currency: 'USD' }
    const deposit = { cents: 68000, currency: 'NZD' }
    expect(amountOf({ deal: usd, deposit, offer: { clientCents: 396000, guideCents: null, currency: 'NZD' } })).toEqual([328000, 'NZD'])
    expect(amountOf({ deal: usd, deposit })).toEqual([190000, 'USD'])
  })

  it('nothing to go by, or nothing left for the guide: no suggestion', () => {
    expect(amountOf({})).toBeNull()
    expect(amountOf({ deal: { total: 400, commission: 400, currency: 'EUR' } })).toBeNull()
    expect(amountOf({ offer: { clientCents: 240000, guideCents: null, currency: 'EUR' }, deposit: { cents: 40000, currency: 'EUR' } })).toEqual([200000, 'EUR'])
  })
})

it('texts: the amount and what the client asked for', () => {
  expect(guideAmountText(200000, 'EUR')).toBe(nbsp('EUR_2_000'))
  expect(guideAmountText(123456705, 'ISK')).toBe(nbsp('ISK_1_234_567.05'))
  expect(guideAmountText(40000, 'NZD')).toBe(nbsp('NZD_400'))
  expect(askedDatesText(['early May'])).toBe('early May')
  expect(askedDatesText(['2027-05-09', '2027-05-06'])).toBe('6–9 May 2027')
  expect(askedDatesText([' '])).toBeNull()
})
