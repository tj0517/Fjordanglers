/**
 * Design pass 2 (tj 2026-12-09) — the header of an inquiry's card for an inquiry with no offer:
 * "Trip" is the picked option + the page, "Country" is the inquiry's trip_country. Red: before
 * this, both came only from the offer, so an inquiry without one showed "—" twice.
 */
import { describe, it, expect } from 'vitest'
import { headerTripFacts } from './header-trip'

const noOffer = { selected_option: null, page_slug: null, trip_country: null, brief: null, trip_length: null }

describe('headerTripFacts', () => {
  it('red: an inquiry-form option with no offer → "Big fish · /iceland/day-trips", country Iceland', () => {
    expect(headerTripFacts(null, { ...noOffer, selected_option: 'Big fish', page_slug: 'iceland/day-trips', trip_country: 'Iceland' }))
      .toEqual({ trip: 'Big fish · /iceland/day-trips', country: 'Iceland' })
  })

  it('the multi-day "Plan your trip" form (no option) → the page alone, country Iceland', () => {
    expect(headerTripFacts(null, { ...noOffer, page_slug: 'iceland/multi-day', trip_country: 'Iceland' }))
      .toEqual({ trip: '/iceland/multi-day', country: 'Iceland' })
  })

  it('an offer keeps the offer’s name and country', () => {
    expect(headerTripFacts({ name: 'Classic day', country: 'Iceland' }, { ...noOffer, selected_option: 'Classic', page_slug: 'iceland/day-trips', trip_country: 'Norway', trip_length: '1' }))
      .toEqual({ trip: 'Classic day', country: 'Iceland' })
  })

  it('nothing known (a manual inquiry with no trip) → both empty, as before', () => {
    expect(headerTripFacts(null, noOffer)).toEqual({ trip: null, country: null })
    expect(headerTripFacts(null, { ...noOffer, selected_option: '  ', page_slug: '' })).toEqual({ trip: null, country: null })
  })

  describe('the days (second pass, tj 2026-12-09)', () => {
    const brief = { anglers: 2, non_anglers: 0, skill_level: 3, priority: 'trophy', fitness: 'mid', wading_ok: true }

    it('red: two separate days from the brief → listed after the option and the page', () => {
      const separate = { ...brief, dates_mode: 'exact', date_from: '2027-01-08', date_to: '2027-01-11', dates: ['2027-01-08', '2027-01-11'], days: 2 }
      expect(headerTripFacts(null, { ...noOffer, selected_option: 'Big fish', page_slug: 'iceland/day-trips', trip_country: 'Iceland', brief: separate, trip_length: '2-3' }).trip)
        .toBe('Big fish · /iceland/day-trips · 8 January 2027, 11 January 2027 (2 day(s) fishing)')
    })

    it('one day; a flexible month', () => {
      const one = { ...brief, dates_mode: 'exact', date_from: '2027-01-08', dates: ['2027-01-08'], days: 1 }
      expect(headerTripFacts(null, { ...noOffer, selected_option: 'Big fish', page_slug: 'iceland/salmon-day', brief: one }).trip)
        .toBe('Big fish · /iceland/salmon-day · 8 January 2027 (1 day(s) fishing)')
      const flexible = { ...brief, dates_mode: 'flexible', flex_month: '2027-06', days: 3 }
      expect(headerTripFacts(null, { ...noOffer, page_slug: 'iceland/day-trips', brief: flexible }).trip)
        .toBe('/iceland/day-trips · flexible — June 2027 (3 day(s) fishing)')
    })

    it('no brief ("Plan your trip") → the trip_length bucket picked; a broken brief falls back to it too', () => {
      expect(headerTripFacts(null, { ...noOffer, page_slug: 'iceland/multi-day', trip_length: '4-7' }).trip).toBe('/iceland/multi-day · 4–7 days')
      expect(headerTripFacts(null, { ...noOffer, page_slug: 'iceland/multi-day', trip_length: '1', brief: { days: 0 } }).trip).toBe('/iceland/multi-day · 1 day')
    })
  })
})
