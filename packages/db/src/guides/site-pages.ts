/** The visible pages a guide is drawn on now (FA-A.33), read past every cache. Server only; no access check. */
import { offerShownGuides } from '../landing-experience'
import { readPagesWithGuides } from '../landing-queries'
import { createServiceClient } from '../server'
import { getHubSlugForCountry } from '../shared/destinations'
import { landingPagePath } from '../shared/landing/page'
import type { PageWithGuide } from '../shared/guides/profile'

type Db = ReturnType<typeof createServiceClient>

/** The hubs with an active offer that shows the guide: an automatic hub guides section draws them there (`getDestinationHub`). */
async function hubsOfGuide(db: Db, guideId: string): Promise<Set<string | null>> {
  const { data, error } = await db.from('experience_guides').select('experience_pages!inner(country)')
    .eq('guide_id', guideId).eq('status', 'active').eq('show_on_page', true).eq('experience_pages.status', 'active')
  if (error != null) throw new Error(`[sitePagesOfGuide] offers: ${error.message}`)
  return new Set(data.map(row => getHubSlugForCountry(row.experience_pages.country)))
}

export async function sitePagesOfGuide(guideId: string): Promise<PageWithGuide[]> {
  const db = createServiceClient()
  const [pages, hubs] = await Promise.all([readPagesWithGuides(db), hubsOfGuide(db, guideId)])
  // An empty "Your guides" on an offer's page draws the offer's guides.
  const offerIds = [...new Set(pages.flatMap(p => (p.offerGuidesOf != null ? [p.offerGuidesOf] : [])))]
  const byOffer = new Map(await Promise.all(offerIds.map(async id => [id, (await offerShownGuides(db, id)).map(g => g.id)] as const)))
  return pages
    .filter(p => p.guideIds.has(guideId.toLowerCase())
      || (p.offerGuidesOf != null && (byOffer.get(p.offerGuidesOf) ?? []).includes(guideId))
      || (p.hubGuidesOf != null && hubs.has(p.hubGuidesOf)))
    .map(p => ({ id: p.id, path: landingPagePath(p.page) ?? '', title: p.page.title }))
    .sort((a, b) => a.path.localeCompare(b.path))
}
