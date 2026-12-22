/** The visible pages a guide is drawn on now (FA-A.33), read past every cache. Server only; no access check. */
import { offerShownGuides } from '../landing-experience'
import { readPagesWithGuides } from '../landing-queries'
import { createServiceClient } from '../server'
import { landingPagePath } from '../shared/landing/page'
import type { PageWithGuide } from '../shared/guides/profile'

export async function sitePagesOfGuide(guideId: string): Promise<PageWithGuide[]> {
  const db = createServiceClient()
  const pages = await readPagesWithGuides(db)
  // An empty "Your guides" on an offer's page draws the offer's guides.
  const offerIds = [...new Set(pages.flatMap(p => (p.offerGuidesOf != null ? [p.offerGuidesOf] : [])))]
  const byOffer = new Map(await Promise.all(offerIds.map(async id => [id, (await offerShownGuides(db, id)).map(g => g.id)] as const)))
  return pages
    .filter(p => p.guideIds.has(guideId.toLowerCase()) || (p.offerGuidesOf != null && (byOffer.get(p.offerGuidesOf) ?? []).includes(guideId)))
    .map(p => ({ id: p.id, path: landingPagePath(p.page) ?? '', title: p.page.title }))
}
