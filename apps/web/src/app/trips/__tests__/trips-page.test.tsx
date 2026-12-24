/**
 * /trips keeps its Leaflet map and list (tj, 2026-11-18) and draws the trips on the site's one trip
 * card: region tag, species, the v1 price line, the first gallery photo. `?country=` filters and
 * the page links keep it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

type Row = Record<string, unknown>
const listCalls: { ilike?: [string, string]; range?: [number, number]; not?: [string, string, string] }[] = []
// FA-7.09: the iceland/trips card, as the panel gives it — null = the page is hidden.
let icelandCard: Row | null = null
// FA-7.24: hub cards for NZ and Patagonia; null = page hidden or showOnTripsMap off.
let nzCard: Row | null = null
let patCard: Row | null = null
let rows: Row[] = []
let count = 0

vi.mock('@fa/db/server', () => ({
  createServiceClient: () => ({
    from: () => {
      const call: (typeof listCalls)[number] = {}
      listCalls.push(call)
      const q = {
        select: () => q,
        eq:     () => q,
        order:  () => q,
        range:  (a: number, b: number) => { call.range = [a, b]; return q },
        ilike:  (col: string, v: string) => { call.ilike = [col, v]; return q },
        not:    (col: string, op: string, v: string) => { call.not = [col, op, v]; return q },
        then:   (res: (v: { data: Row[]; count: number }) => unknown) => Promise.resolve(res({ data: rows, count })),
      }
      return q
    },
  }),
}))
vi.mock('@fa/db/queries', () => ({
  getActiveDestinationCountries: async () => ['Iceland'],
  withOfferPaths: async (pages: { slug: string }[]) => pages.map(p => ({ ...p, path: `/experiences/${p.slug}` })),
}))
vi.mock('@fa/db/landing-queries', () => ({
  getLandingPageCard: async (hubSlug: string, slug: string | null) => {
    if (hubSlug === 'iceland'     && slug === 'trips') return icelandCard
    if (hubSlug === 'new-zealand' && slug === null)    return nzCard
    if (hubSlug === 'patagonia'   && slug === null)    return patCard
    return null
  },
}))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/components/analytics/WebEventTracker', () => ({ WebEventTracker: () => null }))
vi.mock('../exp-page-map-wrapper', () => ({ default: () => <div data-testid="trips-map" /> }))
vi.mock('../exp-page-geo-action', () => ({ fetchGeoExpPages: async () => [] }))

import TripsPage from '../page'
import { TRIPS_LIST_PHOTO_SIZES } from '../exp-page-map-section'

const trip = (over: Row = {}): Row => ({
  id: 'e-1', slug: 'salmon-week', experience_name: 'Salmon week', country: 'Iceland', region: 'South-West',
  price_from: 450.5, price_type: 'per_person', currency: 'EUR', hero_image_url: '/hero.jpg',
  gallery_image_urls: ['/iceland.jpg'], difficulty: null, technique: null, target_species: ['Salmon'],
  non_angler_friendly: null, location_lat: 64, location_lng: -20, location_area: null, location_spots: null,
  ...over,
})

const render = async (searchParams: Record<string, string> = {}) =>
  renderToStaticMarkup(await TripsPage({ searchParams: Promise.resolve(searchParams) }))
const decode = (s: string) => s.replace(/&amp;/g, '&')

beforeEach(() => { listCalls.length = 0; rows = [trip()]; count = 1; icelandCard = null; nzCard = null; patCard = null })

describe('/trips', () => {
  it('trips on the site trip card: region tag, species, price, link; the gallery photo first', async () => {
    const html = await render()
    expect(html).toContain('href="/experiences/salmon-week"')
    expect(html).toContain('South-West')
    expect(html).toContain('Salmon')
    expect(html).toMatch(/data-testid="hub-card-price"[^>]*>from €450\.50 \/ person</)
    expect(html).toContain('iceland.jpg')
    expect(html).toContain('View trip')
  })

  it('a page without photos or species still draws its card', async () => {
    rows = [trip({ gallery_image_urls: null, hero_image_url: null, target_species: null })]
    const html = await render()
    expect(html).toContain('Salmon week')
    expect(html).toContain('View trip')
  })

  it('every card is the same height: name cut at two lines, species line kept even when empty (tj)', async () => {
    rows = [trip(), trip({ id: 'e-2', slug: 'no-species', target_species: null })]
    const html = await render()
    const cards = html.split('<article').slice(1)
    for (const card of cards) {
      expect(card).toMatch(/<h3 class="[^"]*line-clamp-2[^"]*"[^>]*height:60px/) // 26 px title, STYLE §5 (FA-7.03)
      expect(card).toMatch(/<p class="[^"]*h-\[22px\] truncate/)
    }
  })

  it('?country= filters the list', async () => {
    await render({ country: 'iceland' })
    expect(listCalls[0]!.ilike).toEqual(['country', 'iceland'])
  })

  it('pages of 12 with the shared pagination; page links keep the country', async () => {
    count = 30
    const html = decode(await render({ country: 'Iceland', page: '2' }))
    expect(listCalls[0]!.range).toEqual([12, 23])
    expect(html).toMatch(/<span[^>]*aria-current="page"[^>]*>2<\/span>/)
    expect(html).toContain('href="/trips?country=Iceland&page=3"')
    expect(html).toContain('href="/trips?country=Iceland&page=1"')
  })

  // tj, 2026-11-29: the list photos were pixelated — the card's default `sizes` (280px on a wide
  // screen) is narrower than the /trips column, and ignores the 8:7 object-cover crop of a landscape photo.
  it('the list photo asks next/image for the /trips column width ×1.6, not the hub card\'s 280px', async () => {
    const html = decode(await render())
    const sizes = /<img[^>]*sizes="([^"]*)"/.exec(html)?.[1]
    expect(sizes).toBe(TRIPS_LIST_PHOTO_SIZES)
    expect(sizes).toContain('(min-width: 1024px) calc((50vw - 112px) * 1.6)')
    expect(sizes).not.toMatch(/(?<!\d)280px/)
  })
})

describe('/trips — FA-7.09 Iceland as one card', () => {
  const CARD = {
    hubSlug: 'iceland', slug: 'trips', title: 'Fly fishing in Iceland with local guides',
    description: 'Brown trout, Arctic char and Atlantic salmon.',
    photo: { path: 'iceland/trips/a.jpg', alt: 'A river', focus: '50% 50%', url: 'https://x.supabase.co/storage/v1/object/public/landing/iceland/trips/a.jpg' },
    species: ['Sea trout', 'Arctic char'],
    price: { cents: 120000, currency: 'USD', unit: '/ 2 anglers' },
    showOnTripsMap: true,  // FA-7.24: region cards require this to be true
    cardLabel: 'All of Iceland',
  }
  const nz = trip({ id: 'e-2', slug: 'nz-day', country: 'New Zealand', region: 'Otago' })

  it('page visible: the card leads the grid on page 1 with the panel title and first hero photo, no description; the label is the only own word', async () => {
    icelandCard = CARD
    rows = [nz]
    const html = await render()
    const card = html.indexOf('data-testid="trips-country-card"')
    expect(card).toBeGreaterThan(-1)
    expect(card).toBeLessThan(html.indexOf('href="/experiences/nz-day"'))
    expect(html).toContain('href="/iceland/trips"')
    expect(html).toContain('Fly fishing in Iceland with local guides')
    // As every other card (tj 2026-12-14): no description under the title.
    expect(html).not.toContain('Brown trout, Arctic char and Atlantic salmon.')
    expect(decode(html)).toContain(encodeURIComponent(CARD.photo.url))
    expect(html).toContain('All of Iceland')
  })

  it('the card carries species and the "from" price, as every trip card (summed up from the page’s trip cards)', async () => {
    icelandCard = CARD
    const card = decode(await render()).split('data-testid="trips-country-card"')[1]!.split('href="/experiences/')[0]!
    expect(card).toContain('Sea trout, Arctic char')
    expect(card).toContain('from $1,200 / 2 anglers')
  })

  it('a page whose trip cards hold no price or species: no price line text, no species', async () => {
    icelandCard = { ...CARD, species: [], price: null }
    const card = decode(await render()).split('data-testid="trips-country-card"')[1]!.split('href="/experiences/')[0]!
    expect(card).not.toContain('from $')
    expect(card).not.toContain('Sea trout')
  })

  it('page visible: Iceland offers are left out of the list query by country (FA-7.24)', async () => {
    icelandCard = CARD
    await render()
    // FA-7.24: exclusion is by country, not slug
    expect(listCalls[0]!.not).toEqual(['country', 'in', '("Iceland")'])
  })

  it('page 2 and a country filter: no card in the grid', async () => {
    icelandCard = CARD
    expect(await render({ page: '2' })).not.toContain('data-testid="trips-country-card"')
    expect(await render({ country: 'Norway' })).not.toContain('data-testid="trips-country-card"')
  })

  it('red: the page hidden → no card, no /iceland/trips link, nothing left out of the list', async () => {
    const html = await render()
    expect(html).not.toContain('data-testid="trips-country-card"')
    expect(html).not.toContain('/iceland/trips')
    expect(listCalls[0]!.not).toBeUndefined()
  })
})

// ─── FA-7.24 NZ and Patagonia as region cards ─────────────────────────────────

/** Minimal LandingPageCard for a hub page; cardLabel / countries / outline come from TRIP_REGIONS. */
const hubCard = (hubSlug: string, over: Row = {}): Row => ({
  hubSlug, slug: null, title: `${hubSlug} title`, description: null,
  photo: null, species: ['Brown trout'], price: null, showOnTripsMap: true, ...over,
})

describe('/trips — FA-7.24 NZ and Patagonia region cards', () => {
  it('NZ card: link to /new-zealand, "All of New Zealand" label, NZ offers excluded from query', async () => {
    nzCard = hubCard('new-zealand')
    const html = await render()
    expect(html).toContain('data-testid="trips-country-card"')
    expect(html).toContain('href="/new-zealand"')
    expect(html).toContain('All of New Zealand')
    // The area and pin come from trip-regions.ts (MultiPolygon outline loaded in production code).
    expect(listCalls[0]!.not).toEqual(['country', 'in', '("New Zealand")'])
  })

  it('Patagonia card: link to /patagonia, "All of Patagonia" label, Argentina and Chile excluded', async () => {
    patCard = hubCard('patagonia')
    const html = await render()
    expect(html).toContain('data-testid="trips-country-card"')
    expect(html).toContain('href="/patagonia"')
    expect(html).toContain('All of Patagonia')
    expect(listCalls[0]!.not).toEqual(['country', 'in', '("Argentina","Chile")'])
  })

  it('red: showOnTripsMap = false → no card, country not excluded', async () => {
    nzCard = hubCard('new-zealand', { showOnTripsMap: false })
    const html = await render()
    expect(html).not.toContain('href="/new-zealand"')
    expect(html).not.toContain('All of New Zealand')
    expect(listCalls[0]!.not).toBeUndefined()
  })

  it('all three regions active: three cards in order, all four countries excluded', async () => {
    icelandCard = { ...hubCard('iceland'), slug: 'trips', showOnTripsMap: true }
    nzCard = hubCard('new-zealand')
    patCard = hubCard('patagonia')
    const html = await render()
    const cards = html.split('data-testid="trips-country-card"')
    expect(cards.length - 1).toBe(3)
    // Order: Iceland first, then NZ, then Patagonia — from TRIP_REGIONS order.
    const idx = (s: string) => html.indexOf(s)
    expect(idx('href="/iceland/trips"')).toBeLessThan(idx('href="/new-zealand"'))
    expect(idx('href="/new-zealand"')).toBeLessThan(idx('href="/patagonia"'))
    expect(listCalls[0]!.not).toEqual(['country', 'in', '("Iceland","New Zealand","Argentina","Chile")'])
  })
})
