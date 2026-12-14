/**
 * FA-7.09 — the countries /trips shows as one card and one area come from the page moves alone, so the
 * redirect, the card and the area cannot disagree; the area is the Natural Earth outline in data/map.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/supabase/landing-queries', () => ({ getLandingPageCard: async () => null }))
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: () => ({}) }))

import { countryPages } from './country-pages'
import { slugsCoveredBy, type TripsCountryCard } from '@/lib/supabase/trips-queries'

describe('countryPages', () => {
  it('Iceland only, standing for iceland/trips, with a closed outline over the whole island', () => {
    const pages = countryPages()
    expect(pages.map(p => [p.country, p.hubSlug, p.slug])).toEqual([['iceland', 'iceland', 'trips']])
    const ring = pages[0]!.outline!.coordinates[0]!
    expect(ring[0]).toEqual(ring[ring.length - 1])
    const lngs = ring.map(([lng]) => lng!)
    const lats = ring.map(([, lat]) => lat!)
    // Reykjanes (≈ -22.7) to the East Fjords (≈ -13.6), the south coast (≈ 63.4) to the north (≈ 66.5).
    expect(Math.min(...lngs)).toBeLessThan(-24)
    expect(Math.max(...lngs)).toBeGreaterThan(-14)
    expect(Math.min(...lats)).toBeLessThan(63.6)
    expect(Math.max(...lats)).toBeGreaterThan(66.4)
  })
})

describe('slugsCoveredBy', () => {
  const card = (hubSlug: string, slug: string): TripsCountryCard =>
    ({ hubSlug, slug, title: 't', description: null, photo: null, country: 'iceland', outline: null })

  it('a visible iceland/trips card covers the 4 offers and the alias; no card covers nothing', () => {
    expect(slugsCoveredBy([card('iceland', 'trips')])).toEqual([
      'iceland-guided-fly-fishing-reykjavik',
      'brynjar-arnarsson-iceland-fly-fishing',
      'iceland-fly-fishing-andri-fannberg',
      'magnus-haukur-iceland-fly-fishing',
      'bergur-birgisson-far-away-fishing-iceland',
    ])
    expect(slugsCoveredBy([])).toEqual([])
  })
})
