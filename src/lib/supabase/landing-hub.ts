/**
 * Lane C's reads for hub sections (FA-7.14, docs/tasks/_cms-tory.md: new reads go to their own
 * module). The hub section types draw live data — the hub's offers, guides, reviews, articles, other
 * destinations, season — and read it here when the page renders, never from the section.
 *
 * Public data only, with the anon key: active offers, guides whose profile is public (active and not
 * hidden), published articles. No contact details leave this module.
 */
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { env } from '@/lib/env'
import { getHubForSlug, getHubSlugForCountry } from '@/lib/destinations'
import { getDestinationHub, type DestinationHubData } from './queries'

const GUIDES_TAG = 'guides'
const EXPERIENCES_TAG = 'experiences'

function createPublicClient() {
  return createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * The hub a page belongs to, from the address its sections see (`SectionContext.pageSlug`):
 * `norway` (a hub page), `iceland/day-trips` (a page under a hub), `experiences/<offer slug>` (an
 * offer's page: the hub of the offer's country). Null when none can be told.
 */
export const hubSlugOfPage = cache(async (pageSlug: string): Promise<string | null> => {
  const [first, second] = pageSlug.split('/')
  if (first != null && getHubForSlug(first) != null) return first
  if (first !== 'experiences' || second == null || second === '') return null
  const country = await unstable_cache(
    async (): Promise<string | null> => {
      const { data, error } = await createPublicClient()
        .from('experience_pages').select('country').eq('slug', second).maybeSingle()
      if (error != null) throw new Error(`[hubSlugOfPage] ${error.message}`)
      return data?.country ?? null
    },
    ['hub-of-experience', second],
    { revalidate: 300, tags: [EXPERIENCES_TAG] },
  )()
  return country == null ? null : getHubSlugForCountry(country)
})

/** Everything live a hub shows — `getDestinationHub`, read once per request however many sections ask. */
export const hubLiveData = cache(async (hubSlug: string): Promise<DestinationHubData | null> => getDestinationHub(hubSlug))

/** A guide a `hub_guides` section picked by hand, as its portrait links it. */
export type HubPickedGuide = { id: string; slug: string | null; name: string; avatarUrl: string | null; tagline: string | null }

/**
 * Guides picked by hand, in the order given. A guide whose profile is not public (inactive or hidden —
 * its profile would 404) is left out, like on the automatic list.
 */
export const hubGuidesByIds = cache(async (ids: readonly string[]): Promise<HubPickedGuide[]> => {
  if (ids.length === 0) return []
  const rows = await unstable_cache(
    async () => {
      const { data, error } = await createPublicClient()
        .from('guides')
        .select('id, slug, full_name, avatar_url, tagline, status, is_hidden')
        .in('id', [...ids])
      if (error != null) throw new Error(`[hubGuidesByIds] ${error.message}`)
      return data ?? []
    },
    ['hub-picked-guides', [...ids].sort().join(',')],
    { revalidate: 300, tags: [GUIDES_TAG] },
  )()
  const byId = new Map(rows.filter(g => g.status === 'active' && !g.is_hidden).map(g => [g.id, g]))
  return ids.flatMap(id => {
    const g = byId.get(id)
    return g == null ? [] : [{ id: g.id, slug: g.slug, name: g.full_name, avatarUrl: g.avatar_url, tagline: g.tagline }]
  })
})
