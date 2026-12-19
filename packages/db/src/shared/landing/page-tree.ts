/**
 * The new panel's list of pages (FA-A.30): country (hub) → location → pages. Client-safe, no I/O.
 *
 * Every country of the site is there, also one without pages (its settings are reached from it); its own
 * hub page stands on top; pages with no location come last. A location is compared word for word.
 */
import { DESTINATION_HUBS } from '../destinations'
import type { LandingPageKind } from './page'

type Listed = { kind: LandingPageKind; hubSlug: string; h1: string; location: string | null }

export type PageCountry<P> = {
  slug: string
  name: string
  hubPages: P[]
  /** `name` null: the pages without a location, always last. */
  locations: { name: string | null; pages: P[] }[]
  count: number
}

const byText = (a: string, b: string) => a.localeCompare(b, 'en')

export function pageTree<P extends Listed>(pages: readonly P[]): PageCountry<P>[] {
  const hubs = DESTINATION_HUBS.map(h => ({ slug: h.slug, name: h.countries?.[0] ?? h.group as string }))
  // A page of a hub the code does not know is still shown: nobody could find it otherwise.
  const unknown = [...new Set(pages.map(p => p.hubSlug))].filter(slug => !hubs.some(h => h.slug === slug)).sort(byText)

  return [...hubs, ...unknown.map(slug => ({ slug, name: slug }))].map(({ slug, name }) => {
    const own = pages.filter(p => p.hubSlug === slug).sort((a, b) => byText(a.h1, b.h1))
    const rest = own.filter(p => p.kind !== 'hub')
    const named = [...new Set(rest.flatMap(p => p.location ?? []))].sort(byText)
    const locations = [...named, null]
      .map(location => ({ name: location, pages: rest.filter(p => p.location === location) }))
      .filter(l => l.pages.length > 0)
    return { slug, name, hubPages: own.filter(p => p.kind === 'hub'), locations, count: own.length }
  })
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
