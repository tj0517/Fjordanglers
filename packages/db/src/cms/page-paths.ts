/**
 * The public addresses of pages by id (FA-A.30) — for the site's refresh route, which is told ids and
 * decides the addresses itself. No access check: the route has checked the shared secret first.
 * Server only.
 */
import { createServiceClient } from '../server'
import { landingPageAddressOf, landingPagePath } from '../shared/landing/page'

/** One entry per page that exists; unknown ids are left out. Throws on a failed read. */
export async function landingPagePathsByIds(ids: readonly string[]): Promise<(string | null)[]> {
  if (ids.length === 0) return []
  const { data, error } = await createServiceClient()
    .from('landing_pages').select('kind, hub_slug, slug, experience_id, experience_pages(slug)').in('id', [...ids])
  if (error != null) throw new Error(`[landingPagePathsByIds] ${error.message}`)
  return (data ?? []).map(p => landingPagePath({ ...landingPageAddressOf(p), experienceSlug: p.experience_pages?.slug ?? null }))
}
