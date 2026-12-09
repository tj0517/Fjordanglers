/**
 * Design pass 2 (tj 2026-12-09) — the header of an inquiry's card for an inquiry with no offer:
 * "Trip" is the picked option + the page, "Country" is the inquiry's trip_country. Red: before
 * this, both came only from the offer, so an inquiry without one showed "—" twice.
 */
import { describe, it, expect } from 'vitest'
import { headerTripFacts } from './header-trip'

const noOffer = { selected_option: null, page_slug: null, trip_country: null }

describe('headerTripFacts', () => {
  it('red: an inquiry-form option with no offer → "Big fish · /iceland/day-trips", country Iceland', () => {
    expect(headerTripFacts(null, { selected_option: 'Big fish', page_slug: 'iceland/day-trips', trip_country: 'Iceland' }))
      .toEqual({ trip: 'Big fish · /iceland/day-trips', country: 'Iceland' })
  })

  it('the multi-day "Plan your trip" form (no option) → the page alone, country Iceland', () => {
    expect(headerTripFacts(null, { selected_option: null, page_slug: 'iceland/multi-day', trip_country: 'Iceland' }))
      .toEqual({ trip: '/iceland/multi-day', country: 'Iceland' })
  })

  it('an offer keeps the offer’s name and country', () => {
    expect(headerTripFacts({ name: 'Classic day', country: 'Iceland' }, { selected_option: 'Classic', page_slug: 'iceland/day-trips', trip_country: 'Norway' }))
      .toEqual({ trip: 'Classic day', country: 'Iceland' })
  })

  it('nothing known (a manual inquiry with no trip) → both empty, as before', () => {
    expect(headerTripFacts(null, noOffer)).toEqual({ trip: null, country: null })
    expect(headerTripFacts(null, { ...noOffer, selected_option: '  ', page_slug: '' })).toEqual({ trip: null, country: null })
  })
})
