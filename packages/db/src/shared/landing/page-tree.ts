/**
 * The new panel's list of pages (FA-A.30): country (hub) → pages. Client-safe, no I/O.
 *
 * Every country of the site is there, also one without pages (its settings are reached from it); its own
 * hub page stands on top, the rest go by title.
 */
import { DESTINATION_HUBS } from '../destinations'
import type { LandingPageKind } from './page'

type Listed = { kind: LandingPageKind; hubSlug: string; h1: string }

export type PageCountry<P> = {
  slug: string
  name: string
  pages: P[]
}

const byText = (a: string, b: string) => a.localeCompare(b, 'en')

export function pageTree<P extends Listed>(pages: readonly P[]): PageCountry<P>[] {
  const hubs = DESTINATION_HUBS.map(h => ({ slug: h.slug, name: h.countries?.[0] ?? h.group as string }))
  // A page of a hub the code does not know is still shown: nobody could find it otherwise.
  const unknown = [...new Set(pages.map(p => p.hubSlug))].filter(slug => !hubs.some(h => h.slug === slug)).sort(byText)

  return [...hubs, ...unknown.map(slug => ({ slug, name: slug }))].map(({ slug, name }) => ({
    slug,
    name,
    pages: pages.filter(p => p.hubSlug === slug)
      .sort((a, b) => Number(b.kind === 'hub') - Number(a.kind === 'hub') || byText(a.h1, b.h1)),
  }))
}

/** What the panel says about an offer's page while the offer has a public page under a hub (FA-A.31). */
export const redirectText = (path: string) => `This address now redirects to ${path}.`

/**
 * What a page's row and header say. An offer's page is never "hidden": clients see its old version until
 * the switch, and neither version while the address redirects.
 */
export function pageStateText(page: { kind?: LandingPageKind; visible: boolean; redirectsTo?: { path: string } | null }): string {
  if (page.redirectsTo != null) return redirectText(page.redirectsTo.path)
  if (page.kind === 'experience') return page.visible ? 'New version on the site' : 'Old version on the site'
  return page.visible ? 'Visible' : 'Hidden'
}
