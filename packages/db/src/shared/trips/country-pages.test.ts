/**
 * FA-7.09/FA-7.24 — TRIP_REGIONS drives the region cards on /trips; the redirect, the card and the
 * area cannot disagree. `outlineCentre` and `coveredCountries` replace the old `slugsCoveredBy`.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../landing-queries', () => ({ getLandingPageCard: async () => null }))
vi.mock('../../server', () => ({ createServiceClient: () => ({}) }))

import { TRIP_REGIONS, outlineCentre, isTripRegionPage } from './trip-regions'
import { coveredCountries, type TripsCountryCard } from '../../trips-queries'

describe('TRIP_REGIONS', () => {
  it('has Iceland, New Zealand and Patagonia, in that order (FA-7.24 task spec)', () => {
    expect(TRIP_REGIONS.map(r => r.hubSlug)).toEqual(['iceland', 'new-zealand', 'patagonia'])
  })

  it('Iceland entry has a closed Polygon outline covering the whole island', () => {
    const r = TRIP_REGIONS.find(r => r.hubSlug === 'iceland')!
    expect(r.outline?.type).toBe('Polygon')
    const ring = (r.outline as import('geojson').Polygon).coordinates[0]!
    expect(ring[0]).toEqual(ring[ring.length - 1])
    const lngs = ring.map(([lng]) => lng!)
    const lats = ring.map(([, lat]) => lat!)
    expect(Math.min(...lngs)).toBeLessThan(-24)
    expect(Math.max(...lngs)).toBeGreaterThan(-14)
    expect(Math.min(...lats)).toBeLessThan(63.6)
    expect(Math.max(...lats)).toBeGreaterThan(66.4)
  })

  it('Patagonia entry has a MultiPolygon outline south of -38°S', () => {
    const r = TRIP_REGIONS.find(r => r.hubSlug === 'patagonia')!
    expect(r.outline?.type).toBe('MultiPolygon')
    const mp = r.outline as import('geojson').MultiPolygon
    const lats = mp.coordinates.flatMap(poly => poly[0].map(([, lat]) => lat!))
    expect(Math.max(...lats)).toBeLessThanOrEqual(-38)
  })

  it('New Zealand entry has a MultiPolygon outline between -48 and -34', () => {
    const r = TRIP_REGIONS.find(r => r.hubSlug === 'new-zealand')!
    expect(r.outline?.type).toBe('MultiPolygon')
    const mp = r.outline as import('geojson').MultiPolygon
    const lats = mp.coordinates.flatMap(poly => poly[0].map(([, lat]) => lat!))
    expect(Math.min(...lats)).toBeGreaterThan(-48)
    expect(Math.max(...lats)).toBeLessThan(-34)
  })
})

describe('outlineCentre', () => {
  it('puts Iceland\'s pin in the middle of the island', () => {
    const r = TRIP_REGIONS.find(r => r.hubSlug === 'iceland')!
    const c = outlineCentre(r.outline!)!
    expect(c.lat).toBeGreaterThan(64.6)
    expect(c.lat).toBeLessThan(65.2)
    expect(c.lng).toBeGreaterThan(-19.5)
    expect(c.lng).toBeLessThan(-18)
  })

  it('a unit square → its centre; a ring with no area → null', () => {
    expect(outlineCentre({ type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] })).toEqual({ lng: 1, lat: 1 })
    expect(outlineCentre({ type: 'Polygon', coordinates: [[[0, 0], [1, 1], [0, 0]]] })).toBeNull()
  })

  it('MultiPolygon → picks the largest part', () => {
    const mp: import('geojson').MultiPolygon = {
      type: 'MultiPolygon',
      coordinates: [
        [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]],
        [[[10, 10], [11, 10], [11, 11], [10, 11], [10, 10]]],
      ],
    }
    const c = outlineCentre(mp)!
    expect(c.lng).toBeCloseTo(2, 0)
    expect(c.lat).toBeCloseTo(2, 0)
  })
})

describe('isTripRegionPage', () => {
  it('recognises the three region pages', () => {
    expect(isTripRegionPage('iceland', 'trips', 'page')).toBe(true)
    expect(isTripRegionPage('patagonia', null, 'hub')).toBe(true)
    expect(isTripRegionPage('new-zealand', null, 'hub')).toBe(true)
  })

  it('rejects other pages', () => {
    expect(isTripRegionPage('iceland', null, 'hub')).toBe(false)
    expect(isTripRegionPage('patagonia', 'trips', 'page')).toBe(false)
    expect(isTripRegionPage('norway', null, 'hub')).toBe(false)
    // experience pages (kind='experience', slug=null) under patagonia/new-zealand must not match
    expect(isTripRegionPage('patagonia', null, 'experience')).toBe(false)
    expect(isTripRegionPage('new-zealand', null, 'experience')).toBe(false)
  })
})

describe('coveredCountries', () => {
  const card = (countries: string[]): TripsCountryCard =>
    ({ hubSlug: 'iceland', slug: 'trips', title: 't', description: null, photo: null, species: [], price: null, country: countries[0]!, countries, cardLabel: 'All', outline: null, pin: null, showOnTripsMap: true })

  it('flattens all countries from all cards; no card covers nothing', () => {
    expect(coveredCountries([card(['Iceland'])])).toEqual(['Iceland'])
    expect(coveredCountries([card(['Argentina', 'Chile'])])).toEqual(['Argentina', 'Chile'])
    expect(coveredCountries([])).toEqual([])
  })
})
