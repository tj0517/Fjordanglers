/**
 * Hubs for the admin editor (FA-1.85) — the reader behind /admin/hubs.
 *
 * The public read (`getHubContents` in queries.ts) is cached and serves the pages; the editor needs
 * the row as it is now, so these go through the service role, on the server, and check the caller
 * themselves — the same shape as `blog-admin.ts`.
 *
 * Import only in Server Components or Server Actions — never in Client Components.
 */

import { createServiceClient } from './server'
import { requireAdmin } from '@/lib/auth/guards'
import { DESTINATION_HUBS, getHubCountries, getHubForSlug, type DestinationHubSkeleton } from '@/lib/destinations'
import type { Database } from './database.types'
import { landingPageAddressOf, landingPagePath } from '@/lib/landing/page'

type HubAdminRow = Database['public']['Tables']['destination_hubs']['Row']

export type HubListItem = {
  slug: string
  /** Null when the table has no row for a hub that exists in code (a data bug the list shows). */
  row: Pick<HubAdminRow, 'h1' | 'updated_at'> | null
  countries: string[]
}

/** The six hubs of `destinations.ts`, in their order, each with what the table says now. */
export async function listHubsForAdmin(): Promise<HubListItem[]> {
  await requireAdmin()

  const { data, error } = await createServiceClient().from('destination_hubs').select('slug, h1, updated_at')
  if (error != null) throw new Error(`[listHubsForAdmin] ${error.message}`)

  const bySlug = new Map((data ?? []).map(r => [r.slug, r]))
  return DESTINATION_HUBS.map(hub => ({
    slug: hub.slug,
    row: bySlug.get(hub.slug) ?? null,
    countries: getHubCountries(hub),
  }))
}

/** The columns /admin/hubs still edits (FA-7.14, tj D1 2026-12-16). */
type HubAdminFields = Pick<HubAdminRow, 'slug' | 'h1' | 'season_months' | 'peak_months' | 'species'>

/** One hub's editable fields and skeleton; null for a slug that is not one of the hubs, or has no row. */
export async function getHubForAdmin(slug: string): Promise<{ skeleton: DestinationHubSkeleton; row: HubAdminFields } | null> {
  await requireAdmin()

  const skeleton = getHubForSlug(slug)
  if (skeleton == null) return null

  const { data, error } = await createServiceClient().from('destination_hubs').select('slug, h1, season_months, peak_months, species').eq('slug', slug).maybeSingle()
  if (error != null) throw new Error(`[getHubForAdmin] ${error.message}`)
  return data == null ? null : { skeleton, row: data }
}

export type HubSeasonCalendarAdmin = {
  /** The stored calendar as it is now (raw JSON, for the form); empty lists when the hub has none. */
  months: unknown
  species: unknown
  /** The paths of the hub's pages with a `where_when` section — the pages that draw the calendar. */
  pages: string[]
}

/**
 * One hub's default season calendar for /admin/hubs/<slug> (tj 2026-12-13, `hub_season_calendars`;
 * FA-7.11: a hub may have several, this screen edits the default), with the pages that show it: the
 * hub's pages with a `where_when` section that chose no other calendar. Null for a slug that is not
 * one of the hubs. Throws on a failed read.
 */
export async function getHubSeasonCalendarForAdmin(slug: string): Promise<HubSeasonCalendarAdmin | null> {
  await requireAdmin()
  if (getHubForSlug(slug) == null) return null

  const db = createServiceClient()
  const { data, error } = await db
    .from('hub_season_calendars').select('months, species').eq('hub_slug', slug).eq('is_default', true).maybeSingle()
  if (error != null) throw new Error(`[getHubSeasonCalendarForAdmin] ${error.message}`)

  const { data: sections, error: sectionsError } = await db
    .from('landing_sections_resolved')
    .select('landing_pages!inner(kind, hub_slug, slug, experience_id, season_calendar_id, experience_pages(slug))')
    .eq('type', 'where_when')
    .eq('landing_pages.hub_slug', slug)
    .is('landing_pages.season_calendar_id', null)
  if (sectionsError != null) throw new Error(`[getHubSeasonCalendarForAdmin] pages: ${sectionsError.message}`)
  const paths = (sections ?? []).flatMap(s => {
    const p = s.landing_pages
    return landingPagePath({ ...landingPageAddressOf(p), experienceSlug: p.experience_pages?.slug ?? null }) ?? []
  })
  const pages = [...new Set(paths)].sort()

  return { months: data?.months ?? [], species: data?.species ?? [], pages }
}
