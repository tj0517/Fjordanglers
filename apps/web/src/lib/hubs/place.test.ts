import { describe, it, expect } from 'vitest'
import { hubPlaceName, withPlace } from './place'

describe('hubPlaceName (FA-7.14, tj D2): the name a shared section says for the page’s hub', () => {
  it('a one-country hub is its country; Patagonia (Chile + Argentina) is "Patagonia"; Iceland is "Iceland"', () => {
    expect(hubPlaceName('norway')).toBe('Norway')
    expect(hubPlaceName('new-zealand')).toBe('New Zealand')
    expect(hubPlaceName('patagonia')).toBe('Patagonia')
    expect(hubPlaceName('iceland')).toBe('Iceland')
  })

  it('no hub, or a slug that is not one → null', () => {
    expect(hubPlaceName(null)).toBeNull()
    expect(hubPlaceName('atlantis')).toBeNull()
  })
})

describe('withPlace', () => {
  it('fills every {place}', () => {
    expect(withPlace('Tell us your dates for {place}', 'Patagonia')).toBe('Tell us your dates for Patagonia')
    expect(withPlace('{place}: plan a trip to {place}', 'Norway')).toBe('Norway: plan a trip to Norway')
  })

  it('red proof: without a place the raw {place} never stays — it goes with its preposition', () => {
    expect(withPlace('Tell us your dates for {place}', null)).toBe('Tell us your dates')
    expect(withPlace('Fishing in {place} with a guide', null)).toBe('Fishing with a guide')
    expect(withPlace('{place}', null)).toBeNull()
    expect(withPlace('About {place} trips', null)).toBe('About trips')
  })

  it('text without {place} is unchanged; null and blank stay null', () => {
    expect(withPlace('How it works', 'Norway')).toBe('How it works')
    expect(withPlace(null, 'Norway')).toBeNull()
    expect(withPlace('   ', 'Norway')).toBeNull()
  })
})
