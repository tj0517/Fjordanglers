/**
 * FA-7.11 — a page's public address and its photo folder, by kind (docs/tasks/_cms-tory.md contract).
 */
import { describe, it, expect } from 'vitest'
import { guideNamesOnPage, landingPageAddressOf, landingPagePath, landingPhotoFolder, sharedSectionPhotoFolder } from './page'

const OFFER_ID = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101'

describe('landingPagePath', () => {
  it('page → /<hub>/<slug>, as before (a page without kind is a page)', () => {
    expect(landingPagePath({ kind: 'page', hubSlug: 'iceland', slug: 'day-trips' })).toBe('/iceland/day-trips')
    expect(landingPagePath({ hubSlug: 'iceland', slug: 'trips' })).toBe('/iceland/trips')
  })
  it('hub → /<hub>; experience → /experiences/<offer slug>', () => {
    expect(landingPagePath({ kind: 'hub', hubSlug: 'norway', slug: null })).toBe('/norway')
    expect(landingPagePath({ kind: 'experience', hubSlug: 'norway', slug: null, experienceSlug: 'lofoten-cod' })).toBe('/experiences/lofoten-cod')
  })
  it('red: no address when it cannot be built — a page without a slug, an experience without its offer slug', () => {
    expect(landingPagePath({ kind: 'page', hubSlug: 'iceland', slug: null })).toBeNull()
    expect(landingPagePath({ kind: 'experience', hubSlug: 'norway', slug: null, experienceSlug: null })).toBeNull()
  })
})

describe('landingPhotoFolder', () => {
  it('page → <hub>/<slug>/ (unchanged), hub → <hub>/_hub/, experience → experience/<offer id>/', () => {
    expect(landingPhotoFolder({ kind: 'page', hubSlug: 'iceland', slug: 'trips' })).toBe('iceland/trips/')
    expect(landingPhotoFolder({ kind: 'hub', hubSlug: 'norway', slug: null })).toBe('norway/_hub/')
    expect(landingPhotoFolder({ kind: 'experience', hubSlug: 'norway', slug: null, experienceId: OFFER_ID })).toBe(`experience/${OFFER_ID}/`)
  })
  it('red: no folder for a row that breaks its kind’s shape', () => {
    expect(landingPhotoFolder({ kind: 'page', hubSlug: 'iceland', slug: null })).toBeNull()
    expect(landingPhotoFolder({ kind: 'experience', hubSlug: 'norway', slug: null, experienceId: null })).toBeNull()
  })
  it('a row maps to the inputs; an unknown kind reads as page', () => {
    expect(landingPageAddressOf({ kind: 'hub', hub_slug: 'norway', slug: null, experience_id: null })).toEqual({ kind: 'hub', hubSlug: 'norway', slug: null, experienceId: null })
    expect(landingPageAddressOf({ kind: 'bogus', hub_slug: 'iceland', slug: 'trips', experience_id: null }).kind).toBe('page')
  })
  it('a shared section’s photos sit under shared/<id>/', () => {
    expect(sharedSectionPhotoFolder('abc')).toBe('shared/abc/')
  })
})

describe('guideNamesOnPage — FA-7.25', () => {
  const guides = (items: unknown) => [{ type: 'guide_portraits', items }]
  it('takes the name the page gives, by guide id in small letters', () => {
    expect([...guideNamesOnPage(guides([{ guide_id: OFFER_ID.toUpperCase(), name: ' Janne ' }]))]).toEqual([[OFFER_ID, 'Janne']])
  })
  it('red: no name, an empty one, another section type or a broken list leave the profile’s name', () => {
    expect(guideNamesOnPage(guides([{ guide_id: OFFER_ID }, { guide_id: OFFER_ID, name: null }, { guide_id: OFFER_ID, name: ' ' }])).size).toBe(0)
    expect(guideNamesOnPage([{ type: 'trip_cards', items: [{ guide_id: OFFER_ID, name: 'Janne' }] }]).size).toBe(0)
    expect(guideNamesOnPage(guides('broken')).size).toBe(0)
  })
})
