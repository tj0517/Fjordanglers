/**
 * FA-1.90 — the acceptance criteria of the link-count script, held by fixtures instead of database
 * rows: the three pages rendered for real with a mocked data layer, links counted the way
 * `.fa-proofs/FA-1.90/link-counts.mjs` counts them — unique internal hrefs inside <main> only.
 *
 *   /blog/<norway post> → ≥ 2 /experiences/, exactly 1 hub link (/norway). The ≥ 1 /guides/ the
 *                         criterion had went with the guides block (FA-1.97, tj T8).
 *   /norway             → ≥ 1 /blog/
 *   /                   → ≥ 1 /blog/
 */
import { vi, describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { prerender } from 'react-dom/static'
import type { LandingPage } from '@fa/db/shared/landing/page'
import type { BlogPost, BlogPostSummary } from '@fa/db/shared/blog/post'
import type { ArticleRelated, FeaturedExperiencePage } from '@fa/db/queries'
import { completeHub } from '@/components/destination-hub/hub.fixture'
import { DESTINATION_HUBS } from '@fa/db/shared/destinations'

const summary = (slug: string, country: string | null): BlogPostSummary => ({
  slug, title: `Title ${slug}`, description: 'Description.', imageUrl: '/fish_catalog/salmon.png', imageAlt: 'Salmon',
  category: 'Planning', country, publishedAt: '2026-03-17T00:00:00.000Z', updatedAt: '2026-03-17T00:00:00.000Z', readMinutes: 3,
})
const POST: BlogPost = { ...summary('fishing-regulations-norway-2026', 'Norway'), seoTitle: 'Fishing in Norway 2026', bodyMd: '## Rules\n\nText.' }

const page = (n: number, country: string): FeaturedExperiencePage => ({
  id: `p${n}`, slug: `fixture-trip-${n}`, path: `/experiences/fixture-trip-${n}`, experience_name: `Trip ${n}`, country, region: '',
  price_from: 100, price_type: 'per_person', currency: 'EUR', hero_image_url: null, guide: null,
})
const RELATED: ArticleRelated = {
  offers: { tier: 'country', pages: [page(1, 'Norway'), page(2, 'Norway'), page(3, 'Norway')] },
  hub:    { slug: 'norway', label: 'Guided Fishing Trips in Norway' },
}

const hubData = () => ({ ...completeHub(), articles: [summary('fishing-regulations-norway-2026', 'Norway')] })

vi.mock('@fa/db/queries', () => ({
  getBlogPost:              async () => POST,
  getArticleRelated:        async () => RELATED,
  getDestinationHub:        async () => hubData(),
  getPrerenderableHubSlugs: async () => [],
  getLatestBlogPosts:       async () => [summary('a', 'Norway'), summary('b', null), summary('c', 'Sweden')],
  getFeaturedGuides:        async () => [],
}))
// FA-7.14: the hub is its page built from sections; its articles block reads the hub's live data.
const HUB_PAGE: LandingPage = {
  id: 'hub-norway', kind: 'hub', hubSlug: 'norway', slug: null, metaTitle: 'Norway', metaDescription: 'Norway.',
  h1: 'Guided Fishing Trips in Norway', heroDescription: null, heroGallery: [], cta: null, visible: true, updatedAt: '',
  sections: [{ id: 's1', type: 'hub_articles', position: 0, visible: true, background: 'cream', eyebrow: 'Journal', heading: 'Read before you go', subtitle: null, body: null, photos: [], items: [] }],
  refs: { guides: {}, offers: {}, testimonial: null, waters: [] },
}
vi.mock('@fa/db/landing-queries', () => ({ getHubLandingPage: async () => HUB_PAGE }))
vi.mock('@fa/db/landing-hub', () => ({
  hubSlugOfPage: async () => 'norway',
  hubLiveData: async () => hubData(),
  hubGuidesByIds: async () => [],
}))
vi.mock('@fa/db/testimonials', () => ({ getTestimonial: async () => null }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_NOT_FOUND') }, useRouter: () => ({ push: () => {} }) }))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null, PLAN_YOUR_TRIP_HREF: '/trips' }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/components/ui/contact-expert-button', () => ({ ContactExpertButton: () => null }))
vi.mock('@/components/analytics/WebEventTracker', () => ({ WebEventTracker: () => null }))

import HomePage from '@/app/page'
import DestinationHubPage from '@/app/(hub)/[destination]/page'
import BlogPostPage from '@/app/(public)/blog/[slug]/page'

const HUB_SLUGS = DESTINATION_HUBS.map(h => h.slug)

/** The script's rule: one <main>; scripts dropped; unique internal paths, grouped by prefix. */
function linksInMain(html: string) {
  expect(html.match(/<main[\s>]/g) ?? []).toHaveLength(1)
  const main = html.slice(html.search(/<main[\s>]/), html.indexOf('</main>')).replace(/<script\b[\s\S]*?<\/script>/g, '')
  const paths = new Set([...main.matchAll(/<a\b[^>]*?\shref="(\/[^/"][^"]*|\/)"/g)].map(m => m[1]!.split(/[?#]/)[0]!.replace(/\/+$/, '') || '/'))
  const all = [...paths]
  return {
    experiences: all.filter(p => p.startsWith('/experiences/')),
    guides:      all.filter(p => p.startsWith('/guides/')),
    blog:        all.filter(p => p.startsWith('/blog/')),
    hubs:        all.filter(p => HUB_SLUGS.includes(p.slice(1))),
  }
}

describe('FA-1.90 link counts inside <main> (fixtures)', () => {
  it('article (Norway): ≥ 2 /experiences/, exactly 1 hub link — /norway (the breadcrumb and the hub block both point at it)', async () => {
    const html = renderToStaticMarkup(await BlogPostPage({ params: Promise.resolve({ slug: POST.slug }) }))
    const links = linksInMain(html)
    expect(links.experiences.length).toBeGreaterThanOrEqual(2)
    expect(links.hubs).toEqual(['/norway'])
  })

  it('hub with articles: ≥ 1 /blog/', async () => {
    const { prelude } = await prerender(await DestinationHubPage({ params: Promise.resolve({ destination: 'norway' }) }))
    const html = await new Response(prelude).text()
    expect(linksInMain(html).blog).toEqual(['/blog/fishing-regulations-norway-2026'])
  })

  it('home: ≥ 1 /blog/ — the three newest posts', async () => {
    const html = renderToStaticMarkup(await HomePage())
    expect(linksInMain(html).blog).toEqual(['/blog/a', '/blog/b', '/blog/c'])
  })
})
