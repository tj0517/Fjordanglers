import { describe, expect, it } from 'vitest'
import { offerPagePrice, pagePriceText } from './offer-page-price'

const item = (cents: number | null, unit: string | null = '/ 2 anglers', currency = 'NZD') => ({ price_from_cents: cents, currency, price_unit: unit })
const box = (cents: number | null) => ({ type: 'offer_summary', items: [item(cents)] })
const cards = (...cents: (number | null)[]) => ({ type: 'trip_cards', items: cents.map(c => item(c)) })

describe('offerPagePrice', () => {
  it('the price box wins, also over a cheaper card', () => {
    expect(offerPagePrice([cards(132_000), box(336_000)])).toEqual({ cents: 336_000, currency: 'NZD', unit: '/ 2 anglers' })
  })

  it('an empty price box means no price: the cards under it lead to other pages', () => {
    expect(offerPagePrice([box(null), cards(132_000)])).toBeNull()
  })

  it('without a box: the lowest of the first card section, never of a later one', () => {
    expect(offerPagePrice([{ type: 'faq', items: [] }, cards(174_000, null, 132_000), cards(84_000)])?.cents).toBe(132_000)
    expect(offerPagePrice([cards(null), cards(84_000)])).toBeNull()
  })

  it('no such section, or malformed items: no price', () => {
    expect(offerPagePrice([])).toBeNull()
    expect(offerPagePrice([{ type: 'trip_cards', items: 'x' }])).toBeNull()
  })
})

it('pagePriceText: with and without a unit', () => {
  expect(pagePriceText({ cents: 336_000, currency: 'NZD', unit: '/ 2 anglers' })).toBe('from NZ$3,360 / 2 anglers')
  expect(pagePriceText({ cents: 54_050, currency: 'USD', unit: null })).toBe('from $540.50')
})
