/**
 * The refresh route the new panel calls (FA-A.30), against the local database: what it expires, and
 * that nobody without the secret — and no input outside the closed set — expires anything.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'

const h = vi.hoisted(() => ({ path: vi.fn(), tag: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: h.path, revalidateTag: h.tag, unstable_cache: <T,>(fn: T) => fn }))

import { env } from '@fa/db/env'
import { signPreviewToken } from '@fa/db/cms/preview-link'
import { POST } from '../route'

const SECRET = 'test-secret-for-the-refresh-route-0001'
const ICELAND_EXAMPLE = async () => (await import('@fa/db/server')).createServiceClient()
  .from('landing_pages').select('id').eq('hub_slug', 'iceland').eq('slug', 'example').single()

let offer: TestOfferPage
beforeAll(async () => { offer = await createTestOfferPage({ title: 'FA-A.30 refresh' }) })
afterAll(() => offer.remove())
beforeEach(() => { vi.clearAllMocks(); env.PANEL_SITE_SECRET = SECRET })

const call = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) => POST(new Request('http://localhost/api/cms-refresh', {
  method: 'POST',
  headers: authorization == null ? {} : { authorization },
  body: typeof body === 'string' ? body : JSON.stringify(body),
}))
const paths = () => h.path.mock.calls.map(([path]) => path as string)
const nothingExpired = () => { expect(h.path).not.toHaveBeenCalled(); expect(h.tag).not.toHaveBeenCalled() }

describe('with the secret', () => {
  it('pages: the landing tag at once, each page, its preview and the sitemap', async () => {
    const { data: example } = await ICELAND_EXAMPLE()
    expect((await call({ type: 'pages', pageIds: [offer.pageId, example!.id] })).status).toBe(200)
    expect(h.tag.mock.calls).toEqual([['landing', { expire: 0 }]])
    expect(paths().sort()).toEqual([offer.path, `${offer.path}/preview`, '/iceland/example', '/iceland/example/preview', '/sitemap.xml'].sort())
  })

  it('waters: the map’s own address too; a calendar: no sitemap', async () => {
    await call({ type: 'waters', pageIds: [offer.pageId] })
    expect(paths()).toContain(`${offer.path}/waters`)
    h.path.mockClear()
    await call({ type: 'calendar', pageIds: [offer.pageId] })
    expect(paths()).toEqual([offer.path, `${offer.path}/preview`])
  })

  it('hubs: the hubs tag at once and every country', async () => {
    expect((await call({ type: 'hubs' })).status).toBe(200)
    expect(h.tag.mock.calls).toEqual([['hubs', { expire: 0 }]])
    expect(paths()).toEqual(['/patagonia', '/iceland', '/norway', '/sweden', '/finland', '/new-zealand'])
  })

  it('guide: every read of guides at once, the profile, the list and the sitemap; one without an address still expires the rest', async () => {
    const db = (await import('@fa/db/server')).createServiceClient()
    const { data: jon } = await db.from('guides').select('id, slug').eq('id', '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03').single()
    expect((await call({ type: 'guide', guideId: jon!.id })).status).toBe(200)
    expect(h.tag.mock.calls.map(([tag]) => tag).sort()).toEqual(['experiences', 'guides', 'landing'])
    expect(h.tag.mock.calls.every(([, life]) => life.expire === 0)).toBe(true)
    expect(paths()).toEqual(['/guides', `/guides/${jon!.slug}`, '/sitemap.xml'])
    h.path.mockClear()
    expect((await call({ type: 'guide', guideId: 'a1300000-0000-4000-8000-000000000001' })).status).toBe(200)
    expect(paths()).toEqual(['/guides', '/sitemap.xml'])
  })

  it('blog-post: the blog at once, the list, the article, the sitemap and the hubs; one without an address still expires the rest', async () => {
    expect((await call({ type: 'blog-post', postId: 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b701' })).status).toBe(200)
    expect(h.tag.mock.calls).toEqual([['blog', { expire: 0 }]])
    expect(paths()).toEqual(['/blog', '/blog/seed-iceland-month-by-month', '/sitemap.xml', '/patagonia', '/iceland', '/norway', '/sweden', '/finland', '/new-zealand'])
    vi.clearAllMocks()
    expect((await call({ type: 'blog-post', postId: 'a1300000-0000-4000-8000-000000000001' })).status).toBe(200)
    expect(h.tag.mock.calls).toEqual([['blog', { expire: 0 }]])
    expect(paths()).not.toContain('/blog/null')
  })

  it('testimonials: the pages built from sections at once, home, every hub and every offer', async () => {
    expect((await call({ type: 'testimonials' })).status).toBe(200)
    expect(h.tag.mock.calls).toEqual([['landing', { expire: 0 }]])
    expect(h.path.mock.calls).toEqual([['/'], ['/patagonia'], ['/iceland'], ['/norway'], ['/sweden'], ['/finland'], ['/new-zealand'], ['/experiences/[slug]', 'page']])
  })
})

describe('RED: refused, and nothing expires', () => {
  const good = { type: 'hubs' }

  it.each<[string, string | null]>([
    ['no secret', null],
    ['an empty secret', 'Bearer '],
    ['a wrong secret', `Bearer ${SECRET}x`],
    ['the secret without Bearer', SECRET],
    ['a preview link', `Bearer ${signPreviewToken(SECRET, 'a1300000-0000-4000-8000-000000000001')}`],
  ])('%s → 401', async (_name, authorization) => {
    expect((await call(good, authorization)).status).toBe(401)
    nothingExpired()
  })

  it.each([undefined, '', 'short'])('the site has no usable secret (%s) → 401, even for a caller sending the same', async (configured) => {
    env.PANEL_SITE_SECRET = configured
    for (const auth of [`Bearer ${configured}`, `Bearer ${SECRET}`, null]) expect((await call(good, auth)).status).toBe(401)
    nothingExpired()
  })

  it.each<[string, unknown]>([
    ['not JSON', 'hello'],
    ['an unknown change', { type: 'everything' }],
    ['an address', { type: 'pages', pageIds: ['/admin'] }],
    ['an extra path', { type: 'pages', pageIds: [], path: '/' }],
    ['an address as a guide', { type: 'guide', guideId: '/guides/x' }],
    ['a guide with a path', { type: 'guide', guideId: 'a1300000-0000-4000-8000-000000000001', path: '/admin' }],
    ['an address as an article', { type: 'blog-post', postId: 'fishing-in-norway' }],
    ['an article with its address', { type: 'blog-post', postId: 'a1300000-0000-4000-8000-000000000001', slug: 'x' }],
    ['a client with reviews', { type: 'testimonials', inquiryId: 'a1300000-0000-4000-8000-000000000001' }],
    ['a path with hubs', { type: 'hubs', paths: ['/'] }],
    ['too many pages', { type: 'pages', pageIds: Array.from({ length: 501 }, () => 'a1300000-0000-4000-8000-000000000001') }],
  ])('%s → 400', async (_name, body) => {
    expect((await call(body)).status).toBe(400)
    nothingExpired()
  })

  it('an unknown page id expires no address of its own', async () => {
    expect((await call({ type: 'calendar', pageIds: ['a1300000-0000-4000-8000-000000000001'] })).status).toBe(200)
    expect(h.path).not.toHaveBeenCalled()
  })
})
