/**
 * Structured data of a page built from sections (/iceland/day-trips…), the hub's pattern
 * (`hub-jsonld.ts`, tj 2026-12-14): a `BreadcrumbList` (Home → hub → page) on every page and a
 * `FAQPage` from the page's visible FAQ sections — none when it has no FAQ (an empty FAQPage is
 * invalid markup).
 *
 * Pure: the page in, plain objects out. A section the FAQ schema rejects is left out, as the page
 * leaves it out. Serialise with `serializeJsonLd` (FAQ text is editorial copy from the database).
 */

import { getHubForSlug } from '@/lib/destinations'
import { faqSchema } from '@/lib/landing/section-types'
import { landingPagePath, type LandingPage } from '@/lib/landing/page'
import { buildFaqPageJsonLd, type FaqPageEntry } from './faq-jsonld'
import { hubCrumbName } from './hub-jsonld'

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
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl },
      { '@type': 'ListItem', position: 2, name: hub != null ? hubCrumbName(hub) : page.hubSlug, item: `${siteUrl}/${page.hubSlug}` },
      { '@type': 'ListItem', position: 3, name: page.h1, item: `${siteUrl}${landingPagePath(page.hubSlug, page.slug)}` },
    ],
  }
  return { breadcrumb, faq: buildFaqPageJsonLd(landingFaqEntries(page)) }
}
