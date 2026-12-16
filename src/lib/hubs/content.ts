/**
 * What a country hub still keeps in `destination_hubs` (FA-1.85; FA-7.14, tj D1 2026-12-16): its name
 * on breadcrumbs and links, its season months and its species — the fields the home page, the offer
 * breadcrumbs and the hub's own season bar and hero facts read. Pure: no I/O.
 *
 * Everything else a hub shows is its page built from sections (`landing_pages` kind 'hub', edited in
 * /admin/pages). The table's other columns (intro, meta, season note, FAQ, quote, proof note, contact,
 * hero image) are kept but no longer read (docs/deferred-tasks.md, FA-7.14).
 */
import type { Database } from '@/lib/supabase/database.types'

export type HubContentRow = Database['public']['Tables']['destination_hubs']['Row']

export type HubContent = {
  /** The hub's name on offer breadcrumbs and links ("Guided Fishing Trips in Norway"). */
  h1: string
  /** Month numbers (1–12) the season is open. Empty = no season bar. */
  seasonMonths: number[]
  /** Month numbers of the best weeks; drawn darker in the season bar. */
  peakMonths: number[]
  /** Species chips. Non-empty overrides the list derived from the hub's offers (tj D2, 2026-10-23). */
  species: string[]
}

/** A table row → what the site reads from it. */
export function hubContentFromRow(row: Pick<HubContentRow, 'h1' | 'season_months' | 'peak_months' | 'species'>): HubContent {
  return {
    h1: row.h1,
    seasonMonths: row.season_months,
    peakMonths: row.peak_months,
    species: row.species,
  }
}
