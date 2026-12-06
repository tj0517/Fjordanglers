/**
 * Pages built from sections, for the admin panel (FA-7.02) — the reads behind /admin/pages.
 *
 * The public reads (landing-queries.ts) are cached and return visible content only; the panel needs
 * every page and every section as they are now, so these go through the service role, on the
 * server, and check the caller themselves (`requireAdmin()` first) — the hubs-admin.ts shape.
 *
 * Import only in Server Components or Server Actions — never in Client Components.
 */
import { createServiceClient } from './server'
import { env } from '@/lib/env'
import { requireAdmin } from '@/lib/auth/guards'
import { landingPageFromRows, type LandingPage } from '@/lib/landing/page'

export type LandingPageListItem = {
  id: string
  hubSlug: string
  slug: string
  h1: string
  visible: boolean
  sectionCount: number
  /** The later of the page's and its sections' `updated_at`: a section edit is a change to the page. */
  lastChange: string
}

/** Every page, by hub and slug. */
export async function listLandingPagesForAdmin(): Promise<LandingPageListItem[]> {
  await requireAdmin()
  const db = createServiceClient()

  const { data: pages, error } = await db
    .from('landing_pages')
    .select('id, hub_slug, slug, h1, visible, updated_at')
    .order('hub_slug')
    .order('slug')
  if (error != null) throw new Error(`[listLandingPagesForAdmin] ${error.message}`)

  const { data: sections, error: sectionsError } = await db.from('landing_sections').select('page_id, updated_at')
  if (sectionsError != null) throw new Error(`[listLandingPagesForAdmin] sections: ${sectionsError.message}`)

  return (pages ?? []).map(p => {
    const own = (sections ?? []).filter(s => s.page_id === p.id)
    const lastChange = own.reduce((latest, s) => (s.updated_at > latest ? s.updated_at : latest), p.updated_at)
    return { id: p.id, hubSlug: p.hub_slug, slug: p.slug, h1: p.h1, visible: p.visible, sectionCount: own.length, lastChange }
  })
}

/** One page with all its sections (hidden ones included), or null for an unknown id. */
export async function getLandingPageForAdmin(id: string): Promise<LandingPage | null> {
  await requireAdmin()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const db = createServiceClient()

  const { data: page, error } = await db.from('landing_pages').select('*').eq('id', id).maybeSingle()
  if (error != null) throw new Error(`[getLandingPageForAdmin] ${error.message}`)
  if (page == null) return null

  const { data: sections, error: sectionsError } = await db
    .from('landing_sections')
    .select('*')
    .eq('page_id', page.id)
    .order('position')
  if (sectionsError != null) throw new Error(`[getLandingPageForAdmin] sections: ${sectionsError.message}`)

  return landingPageFromRows(page, sections ?? [], env.NEXT_PUBLIC_SUPABASE_URL)
}
