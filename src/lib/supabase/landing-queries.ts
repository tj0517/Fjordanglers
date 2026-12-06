/**
 * Data layer for pages built from sections (FA-7.01): `landing_pages` + `landing_sections`.
 *
 * A module next to queries.ts, not inside it: queries.ts is imported by src/proxy.ts, and the admin
 * preview read below needs requireAdmin() (→ next/headers), which must not ride into the proxy.
 *
 * Public reads use the anon key with no cookies, so the route stays static/ISR and never reads the
 * session. RLS already returns only visible pages and visible sections of visible pages; the
 * queries filter on `visible` as well, so a policy change alone cannot publish a draft.
 *
 * A failed read throws instead of returning nothing (the destination_hubs pattern): a page built
 * from an empty answer would be a blank page that search engines index, whereas a thrown error
 * keeps the last good page (ISR serves the stale one) and is not cached.
 */
import { unstable_cache } from 'next/cache'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createServiceClient } from './server'
import { env } from '@/lib/env'
import { requireAdmin } from '@/lib/auth/guards'
import { getHubForSlug } from '@/lib/destinations'
import { landingPageFromRows, type LandingPage } from '@/lib/landing/page'

/** Cache tag of every landing page read — every save in the panel expires it (src/actions/landing.ts). */
export const CACHE_TAG_LANDING = 'landing'

/** Same rule as the slug CHECK (landing_pages_slug_format): anything else cannot be a page. */
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

function isPageAddress(hubSlug: string, slug: string): boolean {
  return getHubForSlug(hubSlug) != null && SLUG.test(slug) && slug.length <= 60
}

/** Anon client — no cookie handling, enables static / ISR rendering. */
function createPublicClient() {
  return createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * The public page at /<hubSlug>/<slug> with its visible sections in order, or null when the hub is
 * not a hub on the site, or the page does not exist or is hidden — the route answers 404 for all
 * three, the same way.
 */
export async function getLandingPage(hubSlug: string, slug: string): Promise<LandingPage | null> {
  if (!isPageAddress(hubSlug, slug)) return null
  return unstable_cache(
    async (): Promise<LandingPage | null> => {
      const db = createPublicClient()
      const { data: page, error } = await db
        .from('landing_pages')
        .select('*')
        .eq('hub_slug', hubSlug)
        .eq('slug', slug)
        .eq('visible', true)
        .maybeSingle()
      if (error != null) throw new Error(`[getLandingPage] ${error.message}`)
      if (page == null) return null

      const { data: sections, error: sectionsError } = await db
        .from('landing_sections')
        .select('*')
        .eq('page_id', page.id)
        .eq('visible', true)
        .order('position')
      if (sectionsError != null) throw new Error(`[getLandingPage] sections: ${sectionsError.message}`)

      return landingPageFromRows(page, sections ?? [], env.NEXT_PUBLIC_SUPABASE_URL)
    },
    ['landing-page', hubSlug, slug],
    { revalidate: 300, tags: [CACHE_TAG_LANDING] },
  )()
}

export type VisibleLandingPage = { hubSlug: string; slug: string; updatedAt: string }

/** Every visible page under a hub on the site — for the sitemap and prerendering. Throws on a failed read. */
export async function getVisibleLandingPages(): Promise<VisibleLandingPage[]> {
  return unstable_cache(
    async (): Promise<VisibleLandingPage[]> => {
      const { data, error } = await createPublicClient()
        .from('landing_pages')
        .select('hub_slug, slug, updated_at')
        .eq('visible', true)
        .order('hub_slug')
        .order('slug')
      if (error != null) throw new Error(`[getVisibleLandingPages] ${error.message}`)
      return (data ?? [])
        .filter(p => getHubForSlug(p.hub_slug) != null)
        .map(p => ({ hubSlug: p.hub_slug, slug: p.slug, updatedAt: p.updated_at }))
    },
    ['landing-visible-pages'],
    { revalidate: 300, tags: [CACHE_TAG_LANDING] },
  )()
}

/**
 * The pages to prerender at build time (`generateStaticParams`): the visible ones when they can be
 * read now, none when they cannot — a build with no database (CI) or during an outage must neither
 * fail nor bake a blank page; each page then renders on its first request and is cached (ISR).
 */
export async function getPrerenderableLandingParams(): Promise<{ destination: string; page: string }[]> {
  try {
    return (await getVisibleLandingPages()).map(p => ({ destination: p.hubSlug, page: p.slug }))
  } catch (err) {
    console.error('[getPrerenderableLandingParams] pages unavailable, they render on first request:', err instanceof Error ? err.message : err)
    return []
  }
}

/**
 * Admin preview: the page at /<hubSlug>/<slug> whether visible or not, with every section, hidden
 * ones included (each keeps its `visible` flag). requireAdmin() first — it throws for anyone else —
 * then the service role, because RLS hides exactly what an admin must see. Never cached.
 */
export async function getLandingPagePreview(hubSlug: string, slug: string): Promise<LandingPage | null> {
  await requireAdmin()
  if (!isPageAddress(hubSlug, slug)) return null

  const db = createServiceClient()
  const { data: page, error } = await db
    .from('landing_pages')
    .select('*')
    .eq('hub_slug', hubSlug)
    .eq('slug', slug)
    .maybeSingle()
  if (error != null) throw new Error(`[getLandingPagePreview] ${error.message}`)
  if (page == null) return null

  const { data: sections, error: sectionsError } = await db
    .from('landing_sections')
    .select('*')
    .eq('page_id', page.id)
    .order('position')
  if (sectionsError != null) throw new Error(`[getLandingPagePreview] sections: ${sectionsError.message}`)

  return landingPageFromRows(page, sections ?? [], env.NEXT_PUBLIC_SUPABASE_URL)
}
