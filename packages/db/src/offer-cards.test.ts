/**
 * The photo on an offer's card (FA-A.46), on the local stack: its own, else the first one of its visible page,
 * in every read that feeds a card; and the price on a hub's card: its own, else its page's. Each offer here is
 * made up and removed afterwards.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const cache = vi.hoisted(() => ({ down: false, calls: [] as { key: string; nested: boolean; tags: string[] }[] }))
vi.mock('next/cache', async () => {
  const { AsyncLocalStorage } = await import('node:async_hooks')
  const inside = new AsyncLocalStorage<true>()
  return {
    unstable_cache: (fn: (...a: unknown[]) => Promise<unknown>, [key]: string[], { tags }: { tags: string[] }) => async (...args: unknown[]) => {
      cache.calls.push({ key: key!, nested: inside.getStore() === true, tags })
      if (cache.down && (key === 'offer-photos' || key === 'offer-page-prices')) throw new Error('simulated outage')
      return inside.run(true, () => fn(...args))
    },
  }
})

import { getArticleRelated, getDestinationHub, getGuideExperiencePages, getRelatedExperiencePages } from './queries'
import { createServiceClient } from './server'
import { landingPhotoUrl } from './shared/landing/photo'
import { createTestOfferPage, type TestOfferPage } from './testing/offer-page'
import { getTripsGeoPages, getTripsListing } from './trips-queries'

const db = createServiceClient()
const PAGE_PHOTOS = [{ path: 'test/first.jpg', alt: 'First', focus: '50% 50%' }, { path: 'test/second.jpg', alt: 'Second', focus: '50% 50%' }]
const FIRST = landingPhotoUrl(process.env.NEXT_PUBLIC_SUPABASE_URL!, 'test/first.jpg')
const OWN = 'https://images.example.test/own.jpg'
/** A guide of the seed, only named on the offer for the profile's list. */
const GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04'

/** One offer in a country of its own (the lists with a limit hold it alone) and one in a hub's country. */
let alone: TestOfferPage, inHub: TestOfferPage
let country = ''
beforeAll(async () => {
  country = `Testland ${randomUUID().slice(0, 8)}`
  alone = await createTestOfferPage({ title: 'Card photo test', country, visible: true })
  inHub = await createTestOfferPage({ title: 'Card photo test in a hub', visible: true })
})
afterAll(async () => { await alone.remove(); await inHub.remove() })

type Own = { hero_image_url?: string | null; gallery_image_urls?: string[] }
async function given(own: Own, page: { visible?: boolean; hero_gallery?: typeof PAGE_PHOTOS } = {}) {
  const offers = [alone.offerId, inHub.offerId], pages = [alone.pageId, inHub.pageId]
  await db.from('experience_pages').update({ hero_image_url: null, gallery_image_urls: [], guide_id: GUIDE, location_lat: -45, location_lng: -70, ...own }).in('id', offers).throwOnError()
  await db.from('landing_pages').update({ visible: true, hero_gallery: PAGE_PHOTOS, ...page }).in('id', pages).throwOnError()
}

type Card = { id: string; hero_image_url: string | null; gallery_image_urls?: unknown }
/** The photo each kind of card draws; "no card" when the offer is missing from the list. */
async function photos() {
  const [hub, article, more, listing, map, guide] = await Promise.all([
    getDestinationHub('patagonia'), getArticleRelated({ country }),
    getRelatedExperiencePages({ pageId: inHub.offerId, country, region: 'Test region' }),
    getTripsListing({ country, offset: 0, limit: 10, excludeCountries: [] }), getTripsGeoPages([]), getGuideExperiencePages(GUIDE),
  ])
  const of = (cards: readonly Card[], id = alone.offerId) => {
    const card = cards.find(c => c.id === id)
    return card == null ? 'no card' : (card.gallery_image_urls as string[] | undefined)?.[0] ?? card.hero_image_url
  }
  return {
    hub: of((hub?.offers ?? []).map(o => ({ id: o.id, ...o.page })), inHub.offerId),
    article: of(article.offers.pages), more: of(more.pages), listing: of(listing.pages), map: of(map), guide: of(guide),
  }
}
const everywhere = (photo: string | null) => ({ hub: photo, article: photo, more: photo, listing: photo, map: photo, guide: photo })

describe('the photo on an offer card', () => {
  const log = vi.spyOn(console, 'error')
  beforeEach(() => { log.mockReset(); log.mockImplementation(() => {}); cache.calls.length = 0 })
  afterEach(() => { cache.down = false })
  afterAll(() => log.mockRestore())
  /** Our reads only: pages other tests are making at the same time may log their own. */
  const logged = () => log.mock.calls.filter(c => c[0] === '[getOfferPhotos]')

  it('no own photo: the first one of its visible page, read outside the other caches', async () => {
    await given({})
    expect(await photos()).toEqual(everywhere(FIRST))
    const reads = cache.calls.filter(c => c.key === 'offer-photos')
    expect(reads.length).toBeGreaterThan(0)
    for (const read of reads) expect(read).toEqual({ key: 'offer-photos', nested: false, tags: ['landing', 'experiences'] })
  })

  it.each<[string, Own]>([['hero', { hero_image_url: OWN }], ['gallery', { gallery_image_urls: [OWN] }]])('its own %s photo stays', async (_name, own) => {
    await given(own)
    expect(await photos()).toEqual(everywhere(OWN))
  })

  it.each<[string, Parameters<typeof given>[1]]>([['a hidden page', { visible: false }], ['a page without photos', { hero_gallery: [] }]])('%s: no photo, no error', async (_name, page) => {
    await given({}, page)
    expect(await photos()).toEqual(everywhere(null))
    expect(logged()).toEqual([])
  })

  it('a page under a hub is the one visitors get: its photo wins over the offer\'s own page', async () => {
    await given({})
    const id = randomUUID()
    await db.from('landing_pages').insert({
      id, kind: 'page', hub_slug: 'patagonia', slug: `t-card-${id.slice(0, 8)}`, experience_id: alone.offerId, visible: true,
      meta_title: 'T', meta_description: 'T', h1: 'T', hero_gallery: [PAGE_PHOTOS[1]!],
    }).throwOnError()
    try {
      expect((await photos()).article).toBe(landingPhotoUrl(process.env.NEXT_PUBLIC_SUPABASE_URL!, 'test/second.jpg'))
    } finally {
      await db.from('landing_pages').delete().eq('id', id).throwOnError()
    }
  })

  it('the photos cannot be read: every card is still there, without one, and it is logged', async () => {
    await given({})
    cache.down = true
    expect(await photos()).toEqual(everywhere(null))
    expect(logged()[0]).toEqual(['[getOfferPhotos]', 'simulated outage'])
  })
})

describe('the price on a hub card', () => {
  // Made here, not while the file is read: the block above restores the same spy when it ends.
  let log = vi.spyOn(console, 'error')
  beforeEach(() => { log = vi.spyOn(console, 'error').mockImplementation(() => {}); log.mockClear(); cache.calls.length = 0 })
  afterEach(async () => {
    cache.down = false
    await db.from('landing_sections').delete().eq('page_id', inHub.pageId).in('type', ['offer_summary', 'trip_cards']).throwOnError()
  })
  afterAll(() => log.mockRestore())

  const priced = (cents: number | null) => [{ title: 'T', currency: 'NZD', price_unit: '/ 2 anglers', price_from_cents: cents }]
  type Section = { type: 'offer_summary' | 'trip_cards'; items: ReturnType<typeof priced>; visible?: boolean }
  async function givenSections(price: { price_from: number; price_type: string }, sections: Section[]) {
    await db.from('experience_pages').update({ page_version: 1, ...price }).eq('id', inHub.offerId).throwOnError()
    await db.from('landing_pages').update({ visible: true }).eq('id', inHub.pageId).throwOnError()
    await db.from('landing_sections').insert(sections.map((s, i) => ({ page_id: inHub.pageId, position: 10 + i, visible: true, background: 'cream', ...s }))).throwOnError()
  }
  const priceText = async () => (await getDestinationHub('patagonia'))?.offers.find(o => o.id === inHub.offerId)?.priceText
  const onRequest = { price_from: 0, price_type: 'request' }

  it('on request: the price box of its page, not a cheaper card, read outside the other caches', async () => {
    await givenSections(onRequest, [{ type: 'offer_summary', items: priced(336_000) }, { type: 'trip_cards', items: priced(132_000) }])
    expect(await priceText()).toBe('from NZ$3,360 / 2 anglers')
    expect(cache.calls.filter(c => c.key === 'offer-page-prices')).toEqual([{ key: 'offer-page-prices', nested: false, tags: ['landing', 'experiences'] }])
  })

  it('a hidden section does not count, and a page without a price stays on request', async () => {
    await givenSections(onRequest, [{ type: 'offer_summary', items: priced(336_000), visible: false }, { type: 'trip_cards', items: priced(null) }])
    expect(await priceText()).toBe('Price on request')
  })

  it('a price of its own stays', async () => {
    await givenSections({ price_from: 450, price_type: 'per_person' }, [{ type: 'offer_summary', items: priced(336_000) }])
    expect(await priceText()).toBe('from $450 / person')
  })

  it('the page prices cannot be read: the card is still there, on request, and it is logged', async () => {
    await givenSections(onRequest, [{ type: 'offer_summary', items: priced(336_000) }])
    cache.down = true
    expect(await priceText()).toBe('Price on request')
    expect(log.mock.calls).toContainEqual(['[getOfferPagePrices]', 'simulated outage'])
  })
})
