/**
 * The new panel's signed preview links on the public site (FA-A.30): every preview route, for a caller
 * with no session here. The reads are real, against the local database.
 */
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'

vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }), headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: <T,>(fn: T) => fn }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/', useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import { env } from '@fa/db/env'
import { createServiceClient } from '@fa/db/server'
import { PREVIEW_LINK_MINUTES, signPreviewToken } from '@fa/db/cms/preview-link'
import { thirdPartyScriptsAllowed } from '@/lib/analytics/third-party-free-routes'
import * as offerPreview from '@/app/experiences/[slug]/preview/page'
import * as pagePreview from '@/app/(hub)/[destination]/[page]/preview/page'
import * as hubPreview from '@/app/(hub)/[destination]/preview/page'
import { GET as previewWaters } from '@/app/(hub)/[destination]/[page]/preview/waters/route'

const SECRET = 'test-secret-for-preview-links-00000001'
let offer: TestOfferPage
let hidden = ''
let withWaters = ''

beforeAll(async () => {
  offer = await createTestOfferPage({ title: 'FA-A.30 preview of an offer' })
  const idOf = async (slug: string) => {
    const { data, error } = await createServiceClient().from('landing_pages').select('id').eq('hub_slug', 'iceland').eq('slug', slug).single()
    if (error != null) throw new Error(error.message)
    return data.id
  }
  hidden = await idOf('example-hidden')
  withWaters = await idOf('day-trips')
})
afterAll(() => offer.remove())
beforeEach(() => { env.PANEL_SITE_SECRET = SECRET })

/** Two async server components deep is enough for these routes. */
async function html(element: ReactElement): Promise<string> {
  const type = element.type as unknown
  if (typeof type === 'function' && type.constructor.name === 'AsyncFunction') return html(await (type as (p: unknown) => Promise<ReactElement>)(element.props))
  return renderToStaticMarkup(element)
}

const query = (link?: string) => ({ searchParams: Promise.resolve(link == null ? {} : { link }) })
const openOffer = async (link?: string) => html(await offerPreview.default({ params: Promise.resolve({ slug: offer.slug }), ...query(link) }))
const openPage = async (link?: string) => html(await pagePreview.default({ params: Promise.resolve({ destination: 'iceland', page: 'example-hidden' }), ...query(link) }))
const openHub = async (link?: string) => html(await hubPreview.default({ params: Promise.resolve({ destination: 'norway' }), ...query(link) }))
const waters = (link?: string) => previewWaters(
  new Request(`http://localhost/iceland/day-trips/preview/waters${link == null ? '' : `?link=${encodeURIComponent(link)}`}`),
  { params: Promise.resolve({ destination: 'iceland', page: 'day-trips' }) },
)

describe('without a session here', () => {
  it('the link opens its page, which clients cannot see', async () => {
    expect(await openOffer(signPreviewToken(SECRET, offer.pageId))).toContain('FA-A.30 preview of an offer')
    expect(await openPage(signPreviewToken(SECRET, hidden))).toContain('Section of a hidden page')
  })

  it('the water map of the preview takes the same link, and is never stored', async () => {
    const answer = await waters(signPreviewToken(SECRET, withWaters))
    expect(answer.status).toBe(200)
    expect(answer.headers.get('cache-control')).toContain('no-store')
    for (const refused of [undefined, signPreviewToken(SECRET, hidden)]) expect((await waters(refused)).status).toBe(404)
  })

  it.each<[string, () => string | undefined]>([
    ['no signature', () => undefined],
    ['a changed signature', () => `${signPreviewToken(SECRET, offer.pageId).slice(0, -4)}AAAA`],
    ['an expired link', () => signPreviewToken(SECRET, offer.pageId, new Date(Date.now() - (PREVIEW_LINK_MINUTES + 1) * 60_000))],
    ['a link issued for another page', () => signPreviewToken(SECRET, hidden)],
  ])('RED: %s → not found', async (_name, link) => {
    await expect(openOffer(link())).rejects.toThrow('NOT_FOUND')
  })

  it('RED: the offer’s link opens no page and no country', async () => {
    const link = signPreviewToken(SECRET, offer.pageId)
    await expect(openPage(link)).rejects.toThrow('NOT_FOUND')
    await expect(openHub(link)).rejects.toThrow('NOT_FOUND')
    expect((await waters(link)).status).toBe(404)
  })

  it('RED: a site without the secret accepts no link', async () => {
    const link = signPreviewToken(SECRET, offer.pageId)
    env.PANEL_SITE_SECRET = undefined
    await expect(openOffer(link)).rejects.toThrow('NOT_FOUND')
  })
})

it('a preview is drawn per request, not indexed, and its address goes to no other site', () => {
  for (const route of [offerPreview, pagePreview, hubPreview]) {
    expect(route.dynamic).toBe('force-dynamic')
    expect(route.metadata).toMatchObject({ robots: { index: false, follow: false }, referrer: 'no-referrer' })
  }
  expect(thirdPartyScriptsAllowed(`${offer.path}/preview`)).toBe(false)
  expect(thirdPartyScriptsAllowed(offer.path)).toBe(true)
})
