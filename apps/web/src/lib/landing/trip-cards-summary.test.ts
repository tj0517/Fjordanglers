import { describe, expect, it } from 'vitest'
import { tripCardsSummary } from './trip-cards-summary'

describe('tripCardsSummary', () => {
  it('merges species in page order, once each, and takes the lowest price with its unit', () => {
    const s = tripCardsSummary([
      [
        { title: 'Multi-Day', species: 'Brown trout, Sea trout, Arctic char, Atlantic salmon', price_from_cents: null, currency: 'EUR', price_unit: '/ person' },
        { title: 'Day', species: 'Brown trout, sea trout, Arctic char', price_from_cents: 150000, currency: 'USD', price_unit: '/ 2 persons' },
        { title: 'Day 2', species: 'Brown trout', price_from_cents: 120000, currency: 'USD', price_unit: '/ 2 anglers' },
      ],
    ])
    expect(s.species).toEqual(['Brown trout', 'Sea trout', 'Arctic char', 'Atlantic salmon'])
    expect(s.price).toEqual({ cents: 120000, currency: 'USD', unit: '/ 2 anglers' })
  })

  it('does not compare prices across currencies: the first priced card’s currency counts', () => {
    const s = tripCardsSummary([[
      { species: '', price_from_cents: 150000, currency: 'USD' },
      { species: '', price_from_cents: 90000, currency: 'EUR' },
    ]])
    expect(s.price).toEqual({ cents: 150000, currency: 'USD', unit: null })
  })

  it('gives nothing for no sections, empty or malformed items', () => {
    expect(tripCardsSummary([])).toEqual({ species: [], price: null })
    expect(tripCardsSummary([null, 'x', [null, 3, { species: 7, price_from_cents: '100', currency: 'USD' }]])).toEqual({ species: [], price: null })
  })
})
