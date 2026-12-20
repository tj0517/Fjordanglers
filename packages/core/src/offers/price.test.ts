import { describe, expect, it } from 'vitest'
import { entryValidOn, offerAmounts, OfferPriceError, priceFromList, type UsableEntry } from './price'

const nzd = (whole: number) => whole * 100

const entry = (over: Partial<UsableEntry>): UsableEntry => ({
  id: 'day', guideId: 'josh', name: 'Full day', areaId: null, currency: 'NZD', days: 1, state: 'confirmed',
  validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: nzd(1100) }], ...over,
})

describe('offerAmounts — the FA-A.10 rule around the trip', () => {
  it('Josh, 1,100 NZD, one day → client 1,320, deposit 330, guide 990', () => {
    expect(offerAmounts({ kind: 'entry', priceCents: nzd(1100), entryDays: 1 }, 1))
      .toEqual({ clientCents: nzd(1320), depositCents: nzd(330), guideCents: nzd(990) })
  })

  it('three days of a day price → 3,960 / 990 / 2,970', () => {
    expect(offerAmounts({ kind: 'entry', priceCents: nzd(1100), entryDays: 1 }, 3))
      .toEqual({ clientCents: nzd(3960), depositCents: nzd(990), guideCents: nzd(2970) })
  })

  it('an entry for the whole trip is its price, not × days', () => {
    expect(offerAmounts({ kind: 'entry', priceCents: nzd(3000), entryDays: 3 }, 3))
      .toEqual({ clientCents: nzd(3600), depositCents: nzd(900), guideCents: nzd(2700) })
  })

  it('a typed guide price for the whole trip follows the same rule', () => {
    expect(offerAmounts({ kind: 'typed', priceCents: nzd(3300) }, 3))
      .toEqual(offerAmounts({ kind: 'entry', priceCents: nzd(1100), entryDays: 1 }, 3))
  })

  it('a changed client price: the guide keeps 990, the deposit moves (1,250 → 260)', () => {
    expect(offerAmounts({ kind: 'entry', priceCents: nzd(1100), entryDays: 1 }, 1, nzd(1250)))
      .toEqual({ clientCents: nzd(1250), depositCents: nzd(260), guideCents: nzd(990) })
  })

  it.each([nzd(990), nzd(500), 0, -1])('red: a client price of %i leaves no deposit and is refused', cents => {
    expect(() => offerAmounts({ kind: 'entry', priceCents: nzd(1100), entryDays: 1 }, 1, cents)).toThrow(OfferPriceError)
  })

  it('red: an entry for another length cannot price the trip', () => {
    expect(() => offerAmounts({ kind: 'entry', priceCents: nzd(3000), entryDays: 3 }, 2)).toThrow(OfferPriceError)
  })
})

describe('priceFromList — only a confirmed entry valid on the trip date counts', () => {
  const trip = { anglers: 2, days: 1, date: '2027-02-10' }

  it('a confirmed day entry prices the trip', () => {
    expect(priceFromList([entry({})], 'day', trip)).toMatchObject({ entry: { id: 'day' }, priceCents: nzd(1100) })
  })

  it.each<[string, Partial<UsableEntry>]>([
    ['proposed (not confirmed)', { state: 'proposed' }],
    ['rejected', { state: 'rejected' }],
    ['superseded', { state: 'superseded' }],
    ['out of date (ended before the trip)', { validTo: '2027-01-31' }],
    ['not yet valid on the trip date', { validFrom: '2027-03-01' }],
    ['without a price for 2 anglers', { prices: [{ anglers: 1, priceCents: nzd(900) }] }],
  ])('red: an entry that is %s gives no price', (_name, over) => {
    expect(priceFromList([entry(over)], 'day', trip)).toBeNull()
  })

  it('red: a dated entry and no trip date gives no price', () => {
    expect(priceFromList([entry({ validFrom: '2027-01-01' })], 'day', { ...trip, date: null })).toBeNull()
  })

  it('red: an unknown entry gives no price', () => {
    expect(priceFromList([entry({})], 'nope', trip)).toBeNull()
  })

  it('an entry for the whole trip of that length wins over the day price', () => {
    const three = entry({ id: 'three', name: '3-day trip', days: 3, prices: [{ anglers: 2, priceCents: nzd(3000) }] })
    expect(priceFromList([entry({}), three], 'day', { ...trip, days: 3 })).toMatchObject({ entry: { id: 'three' }, priceCents: nzd(3000) })
  })

  it('two whole-trip entries are not a certain match: the day price stays', () => {
    const a = entry({ id: 'a', name: '3 days A', days: 3 })
    const b = entry({ id: 'b', name: '3 days B', days: 3 })
    expect(priceFromList([entry({}), a, b], 'day', { ...trip, days: 3 })).toMatchObject({ entry: { id: 'day' } })
  })

  it('a whole-trip entry of another length cannot price the trip', () => {
    expect(priceFromList([entry({ id: 'three', days: 3 })], 'three', { ...trip, days: 2 })).toBeNull()
  })

  it('entryValidOn: an undated confirmed entry counts with or without a date', () => {
    expect(entryValidOn({ state: 'confirmed', validFrom: null, validTo: null }, null)).toBe(true)
  })
})
