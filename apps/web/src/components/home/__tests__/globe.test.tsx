/**
 * The home globe (FA-A.46): every country with a page is on it, also one without an active offer, and
 * the names never lie on each other, so each can be read and clicked.
 */
import { geoDistance, geoOrthographic } from 'd3-geo'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { DestinationHubData } from '@fa/db/queries'
import { completeHub, offer } from '@/components/destination-hub/hub.fixture'
import { placeLabels, type Label } from '@/components/site/globe-labels'

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: () => {} }) }))

import { GlobeHero } from '../globe-hero'
import { globeDestinations } from '../home-view'

type Country = NonNullable<DestinationHubData['hub']['countries']>[number]
const hub = (slug: string, name: Country, over: Partial<DestinationHubData> = {}): [string, DestinationHubData] => {
  const base = completeHub()
  return [slug, { ...base, offers: [], priceFrom: null, ...over, hub: { ...base.hub, slug, countries: [name] } }]
}
const HUBS = new Map([
  hub('iceland', 'Iceland'), hub('norway', 'Norway'), hub('sweden', 'Sweden'), hub('finland', 'Finland'),
  hub('new-zealand', 'New Zealand', { offers: [offer({ id: 'a', locationLat: -45, locationLng: 168 })], priceFrom: completeHub().priceFrom }),
])
const hero = (slug: string) => renderToStaticMarkup(<GlobeHero destinations={globeDestinations(HUBS)} initial={slug}>x</GlobeHero>)

describe('countries on the globe', () => {
  it('a country with no active offer is there, without pins; one that could not be read is not', () => {
    expect(globeDestinations(HUBS).map(d => [d.slug, d.pins.length])).toEqual([['iceland', 0], ['norway', 0], ['sweden', 0], ['finland', 0], ['new-zealand', 1]])
  })

  it('without offers: the name and "See trips", no count and no price', () => {
    const html = hero('norway')
    expect(html).toContain('>Norway</span>')
    expect(html).toMatch(/<a[^>]*href="\/norway"[^>]*>See trips/)
    expect(html).not.toMatch(/\d+ trips?</)
    expect(html).not.toContain('from ')
    expect(hero('new-zealand')).toContain('>1 trip</span>')
  })
})

describe('names on the globe', () => {
  const overlap = (a: Label, b: Label) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 0.001

  // 232: the globe at 1440 px; 145: at 390 px.
  it.each([232, 145])('never overlap, however the globe is turned (radius %i)', radius => {
    const places = globeDestinations(HUBS)
    let moved = 0
    for (let lng = -180; lng < 180; lng += 3) for (let lat = -85; lat <= 85; lat += 5) {
      const proj = geoOrthographic().scale(radius).translate([radius, radius]).rotate([-lng, -lat, 0])
      const labels = places.filter(d => geoDistance(d.center, [lng, lat]) <= 1.3).map((d): Label => {
        const [x, y] = proj(d.center)!
        return { slug: d.slug, x, y, w: d.name.length * 9 + 8, h: 24 }
      })
      const placed = placeLabels(labels)
      expect(placed.map(l => l.slug)).toEqual(labels.map(l => l.slug))
      if (labels.length > 0) expect(placed[0]).toEqual(labels[0])
      for (const [i, a] of placed.entries()) for (const b of placed.slice(i + 1)) expect(overlap(a, b), `${a.slug} on ${b.slug} at ${lng}, ${lat}`).toBe(false)
      if (placed.some((l, i) => l.y !== labels[i].y)) moved++
    }
    expect(moved).toBeGreaterThan(0)
  })
})
