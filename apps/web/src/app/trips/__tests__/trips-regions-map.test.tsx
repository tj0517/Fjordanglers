// @vitest-environment jsdom
/**
 * FA-7.24 — what the /trips map gets for a region: its area, its pin and the trip pins left on it.
 * trips-page.test.tsx renders on the server, where the map is not drawn yet; here the desktop layout
 * runs (jsdom's window is 1024 px wide) and the map wrapper is replaced by one that keeps its props.
 * The fake Supabase client applies the `not.in` country filter for real, so a trip that should be
 * hidden is seen in the list or among the pins when the filter is missing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import type { MapRegion } from '../exp-page-map-view'

type Row = Record<string, unknown>
type MapProps = { pages: { id: string }[]; regions: MapRegion[] }

const state = vi.hoisted(() => ({
  cards: {} as Record<string, Record<string, unknown> | null>,
  rows: [] as Record<string, unknown>[],
  map: null as unknown,
}))

vi.mock('@fa/db/server', () => ({
  createServiceClient: () => ({
    from: () => {
      let rows = state.rows
      const q = {
        // Only the map's own query uses `.or` (offers with a place): its rows are marked, so the test can tell them from the list's.
        or: () => { rows = rows.map(r => ({ ...r, id: `map:${r.id}` })); return q },
        select: () => q, eq: () => q, order: () => q, range: () => q, limit: () => q, ilike: () => q,
        not: (col: string, op: string, list: string) => {
          if (op !== 'in') throw new Error(`unexpected filter: not.${op}`)
          const values = [...list.matchAll(/"([^"]*)"/g)].map(m => m[1])
          rows = rows.filter(r => !values.includes(r[col] as string))
          return q
        },
        then: (res: (v: { data: Row[]; count: number; error: null }) => unknown) =>
          Promise.resolve(res({ data: rows, count: rows.length, error: null })),
      }
      return q
    },
  }),
}))
vi.mock('@fa/db/queries', () => ({
  getActiveDestinationCountries: async () => [],
  withOfferPaths: async (pages: { slug: string }[]) => pages.map(p => ({ ...p, path: `/experiences/${p.slug}` })),
}))
vi.mock('@fa/db/landing-queries', () => ({
  getLandingPageCard: async (hubSlug: string, slug: string | null) => state.cards[slug == null ? hubSlug : `${hubSlug}/${slug}`] ?? null,
}))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/components/analytics/WebEventTracker', () => ({ WebEventTracker: () => null }))
vi.mock('../exp-page-map-wrapper', () => ({ default: (props: unknown) => { state.map = props; return null } }))

import TripsPage from '../page'

const trip = (slug: string, country: string): Row => ({
  id: slug, slug, experience_name: slug, country, region: country, price_from: 100, price_type: 'per_person',
  currency: 'EUR', hero_image_url: null, gallery_image_urls: null, difficulty: null, technique: null,
  target_species: null, non_angler_friendly: null, location_lat: 1, location_lng: 1, location_area: null, location_spots: null,
})
const TRIPS = [
  trip('is-trip', 'Iceland'), trip('nz-trip', 'New Zealand'),
  trip('ar-trip', 'Argentina'), trip('cl-trip', 'Chile'), trip('no-trip', 'Norway'),
]
const ALL = TRIPS.map(t => t.slug as string)

const REGIONS = [
  { page: 'iceland/trips', href: '/iceland/trips', label: 'All of Iceland',     hidden: ['is-trip'],            parts: 'Polygon',
    pin: { lat: [63, 67], lng: [-25, -13] } },
  { page: 'new-zealand',   href: '/new-zealand',   label: 'All of New Zealand', hidden: ['nz-trip'],            parts: 'MultiPolygon',
    pin: { lat: [-48, -34], lng: [166, 179] } },
  { page: 'patagonia',     href: '/patagonia',     label: 'All of Patagonia',   hidden: ['ar-trip', 'cl-trip'], parts: 'MultiPolygon',
    pin: { lat: [-56, -38], lng: [-76, -62] } },
] as const

const card = (page: string, showOnTripsMap = true): Row => {
  const [hubSlug, slug = null] = page.split('/')
  return { hubSlug, slug, title: `${page} title`, description: null, photo: null, species: [], price: null, showOnTripsMap }
}

/** Renders /trips on a desktop and waits until the map holds the lazily loaded pins. */
async function open(expected: string[]) {
  render(await TripsPage({ searchParams: Promise.resolve({}) }))
  // The first pins come from the list; the map's own query replaces them (shuffled) once it answers.
  await waitFor(() => expect((state.map as MapProps).pages.every(p => p.id.startsWith('map:'))).toBe(true))
  expect((state.map as MapProps).pages.map(p => p.id).sort()).toEqual(expected.map(slug => `map:${slug}`).sort())
  const links = screen.getAllByRole('link').map(a => a.getAttribute('href'))
  return {
    regions: (state.map as MapProps).regions,
    cards: screen.queryAllByTestId('trips-country-card'),
    listed: ALL.filter(slug => links.includes(`/experiences/${slug}`)),
  }
}

beforeEach(() => { state.cards = {}; state.rows = TRIPS; state.map = null })
afterEach(cleanup)

describe('/trips map — FA-7.24 regions', () => {
  it.each(REGIONS)('$page on: card, area and pin; its trips leave the list and the map, the others stay', async r => {
    state.cards[r.page] = card(r.page)
    const rest = ALL.filter(slug => !(r.hidden as readonly string[]).includes(slug))
    const { regions, cards, listed } = await open(rest)

    expect(cards).toHaveLength(1)
    expect(cards[0]!.querySelector(`a[href="${r.href}"]`)).not.toBeNull()
    expect(cards[0]!.textContent).toContain(r.label)

    expect(regions).toHaveLength(1)
    expect(regions[0]).toMatchObject({ href: r.href, label: r.label, outline: { type: r.parts } })
    expect(regions[0]!.outline.coordinates.length).toBeGreaterThanOrEqual(r.parts === 'MultiPolygon' ? 2 : 1)
    const pin = regions[0]!.pin!
    expect(pin.lat).toBeGreaterThan(r.pin.lat[0])
    expect(pin.lat).toBeLessThan(r.pin.lat[1])
    expect(pin.lng).toBeGreaterThan(r.pin.lng[0])
    expect(pin.lng).toBeLessThan(r.pin.lng[1])

    expect(listed).toEqual(rest)
  })

  it.each(REGIONS)('red: $page visible but switched off → no card, no area, its trips are back', async r => {
    state.cards[r.page] = card(r.page, false)
    const { regions, cards, listed } = await open(ALL)
    expect(cards).toHaveLength(0)
    expect(regions).toEqual([])
    expect(listed).toEqual(ALL)
  })

  it('red: the region pages hidden → no card, no area, every trip in the list and on the map', async () => {
    const { regions, cards, listed } = await open(ALL)
    expect(cards).toHaveLength(0)
    expect(regions).toEqual([])
    expect(listed).toEqual(ALL)
  })
})
