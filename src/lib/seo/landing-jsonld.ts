/**
 * Structured data of a page built from sections (/iceland/day-trips…), the hub's pattern
 * (`hub-jsonld.ts`, tj 2026-12-14): a `BreadcrumbList` (Home → hub → page) on every page and a
 * `FAQPage` from the page's visible FAQ sections — none when it has no FAQ (an empty FAQPage is
 * invalid markup).
 *
 * The hub crumb never points at a redirecting URL (tj 2026-12-14, round 2): a hub moved to a page
 * built from sections (`PAGE_MOVES`: /iceland → /iceland/trips, a 301 in src/proxy.ts while that page
 * is visible) is linked at that page; on that page itself the crumbs are two levels, Home → the page.
 *
 * Pure: the page in, plain objects out. A section the FAQ schema rejects is left out, as the page
 * leaves it out. Serialise with `serializeJsonLd` (FAQ text is editorial copy from the database).
 */

import { getHubForSlug } from '@/lib/destinations'
import { faqSchema } from '@/lib/landing/section-types'
import { landingPagePath, type LandingPage } from '@/lib/landing/page'
import { buildFaqPageJsonLd, type FaqPageEntry } from './faq-jsonld'
import { hubCrumbName } from './hub-jsonld'
import { pageMoveFor } from '@/lib/redirects/page-moves'

export interface LandingJsonLd {
  breadcrumb: Record<string, unknown>
  /** Null when the page has no visible FAQ. */
  faq:        Record<string, unknown> | null
}

export function landingFaqEntries(page: Pick<LandingPage, 'sections'>): FaqPageEntry[] {
  return page.sections.flatMap(section => {
    if (section.type !== 'faq' || !section.visible) return []
    const items = faqSchema.shape.items.safeParse(section.items)
    return items.success ? items.data.map(q => ({ question: q.question, answer: q.answer })) : []
  })
}

export function buildLandingJsonLd(
  page: Pick<LandingPage, 'hubSlug' | 'slug' | 'h1' | 'sections'>,
  siteUrl: string,
): LandingJsonLd {
  const hub = getHubForSlug(page.hubSlug)
  const pagePath = landingPagePath(page.hubSlug, page.slug)
  const move = pageMoveFor(`/${page.hubSlug}`)
  const hubPath = move != null ? landingPagePath(move.to.hubSlug, move.to.slug) : `/${page.hubSlug}`
  const crumbs = [
    { name: 'Home', item: siteUrl },
    // The hub's own landing page is the hub crumb's target: on that page the crumb would repeat it.
    ...(hubPath === pagePath ? [] : [{ name: hub != null ? hubCrumbName(hub) : page.hubSlug, item: `${siteUrl}${hubPath}` }]),
    { name: page.h1, item: `${siteUrl}${pagePath}` },
  ]
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.item })),
  }
  return { breadcrumb, faq: buildFaqPageJsonLd(landingFaqEntries(page)) }
}
