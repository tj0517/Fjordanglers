/**
 * Reads behind creating and publishing pages at /<hub>/<slug> in the new panel (FA-A.31). Service role,
 * `requireStaff()` first, like landing-admin.ts; the writes are cms/hub-page-write.ts.
 */
import { requireStaff } from './auth/guards'
import { publicPageOfOffer, publishProblems } from './cms/hub-page-write'
import { createServiceClient } from './server'
import { getHubCountries, getHubForSlug } from './shared/destinations'
import { landingPageAddressOf, landingPagePath, type LandingPage } from './shared/landing/page'
import { pageTree } from './shared/landing/page-tree'

type OfferChoice = { id: string; name: string; slug: string; region: string; draft: boolean }
type SourceChoice = {
  id: string
  h1: string
  path: string
  country: string
  /** The page's offer; `here` = it belongs to the country of the new page and can be linked again. */
  offer: { name: string; here: boolean } | null
}
export type NewPageChoices = { hubSlug: string; country: string; offers: OfferChoice[]; sources: SourceChoice[] }

/** What a new page of this country can be made from: its offers that are not archived, and every page. Null for an unknown country. */
export async function getNewPageChoices(hubSlug: string): Promise<NewPageChoices | null> {
  await requireStaff()
  const hub = getHubForSlug(hubSlug)
  if (hub == null) return null
  const db = createServiceClient()
  const [offers, pages] = await Promise.all([
    db.from('experience_pages').select('id, experience_name, slug, region, status').in('country', getHubCountries(hub)).neq('status', 'archived').order('experience_name'),
    db.from('landing_pages').select('id, kind, hub_slug, slug, experience_id, h1, location, experience_pages(slug, experience_name)'),
  ])
  if (offers.error != null) throw new Error(`[getNewPageChoices] offers: ${offers.error.message}`)
  if (pages.error != null) throw new Error(`[getNewPageChoices] pages: ${pages.error.message}`)

  const here = new Set(offers.data.map(o => o.id))
  // In the order of the list the person knows: by country, then by title.
  const countries = pageTree(pages.data.map(p => ({ ...p, ...landingPageAddressOf(p) })))
  return {
    hubSlug,
    country: countries.find(c => c.slug === hubSlug)?.name ?? hubSlug,
    offers: offers.data.map(o => ({ id: o.id, name: o.experience_name, slug: o.slug, region: o.region, draft: o.status !== 'active' })),
    sources: countries.flatMap(c => [...c.hubPages, ...c.locations.flatMap(l => l.pages)].sort((a, b) => a.h1.localeCompare(b.h1, 'en')).map(p => ({
      id: p.id,
      h1: p.h1,
      path: landingPagePath({ ...p, experienceSlug: p.experience_pages?.slug ?? null }) ?? '',
      country: c.name,
      offer: p.experience_id == null ? null : { name: p.experience_pages?.experience_name ?? '', here: here.has(p.experience_id) },
    }))),
  }
}

/** Why a page under a country may not be published now (empty = it may), and where an offer's old address leads instead of its own page. */
export async function getPagePublication(page: LandingPage): Promise<{ problems: string[]; redirectsTo: { id: string; path: string } | null }> {
  await requireStaff()
  const db = createServiceClient()
  const [problems, linked] = await Promise.all([
    page.kind === 'page' && !page.visible ? publishProblems(db, page.id) : [],
    page.kind === 'experience' && page.experienceId != null ? publicPageOfOffer(db, page.experienceId, page.id) : null,
  ])
  return { problems, redirectsTo: linked }
}
