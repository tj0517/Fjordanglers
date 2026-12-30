/**
 * The photo on an offer's card (FA-A.46), on the local stack: its own, else the first one of its visible page,
 * in every read that feeds a card. Each offer here is made up and removed afterwards.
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
      if (cache.down && key === 'offer-photos') throw new Error('simulated outage')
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
