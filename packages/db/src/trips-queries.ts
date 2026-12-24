/**
 * Data layer for the /trips listing and its map (moved out of the page in FA-7.09, CLAUDE.md rule 3).
 *
 * FA-7.24: a landing page shown as one region card and one map area on /trips (Iceland, Patagonia,
 * New Zealand). The region is on while `show_on_trips_map` is true in `landing_pages`; its offers
 * hide from the listing and the map by country while the region card is shown. TRIP_REGIONS in
 * packages/db/src/shared/trips/trip-regions.ts is the single source of truth for which pages may
 * use this switch.
 */
import type { Polygon, MultiPolygon } from 'geojson'
import { createServiceClient } from './server'
import { getLandingPageCard, type LandingPageCard } from './landing-queries'
import type { ExpPage } from './shared/trips/exp-page'
import { TRIP_REGIONS, outlineCentre } from './shared/trips/trip-regions'
import { withOfferPaths } from './queries'

const EXP_PAGE_COLUMNS =
  'id, slug, experience_name, country, region, price_from, price_type, currency, hero_image_url, gallery_image_urls, difficulty, technique, target_species, non_angler_friendly, location_lat, location_lng, location_area, location_spots'

/**
 * A region's card on /trips: its page's card (all from the panel) plus the map area and countries.
 * `pin`: the outline's centre, where the region's map pin stands; null without an outline.
 */
export type TripsCountryCard = LandingPageCard & {
  country: string
  /** The countries whose offers are hidden while this card is shown (matches `experience_pages.country`). */
  countries: readonly string[]
  /** The tag shown on the card ("All of Iceland"). */
  cardLabel: string
  outline: Polygon | MultiPolygon | null
  pin: { lat: number; lng: number } | null
}

/**
 * The cards of the region pages whose `show_on_trips_map` is true; a hidden page, a page that is
 * not in TRIP_REGIONS, or one that cannot be read gives no card (logged).
 */
export async function getTripsCountryCards(): Promise<TripsCountryCard[]> {
  const cards = await Promise.all(TRIP_REGIONS.map(async r => {
    try {
      const card = await getLandingPageCard(r.hubSlug, r.slug)
      if (card == null || !card.showOnTripsMap) return null
      return {
        ...card,
        country: r.countries[0]!,
        countries: r.countries,
        cardLabel: r.cardLabel,
        outline: r.outline,
        pin: r.outline == null ? null : outlineCentre(r.outline),
      }
    } catch (err) {
      console.error(`[getTripsCountryCards] ${r.hubSlug}/${r.slug ?? ''}:`, err instanceof Error ? err.message : err)
      return null
    }
  }))
  return cards.filter(c => c != null)
}

/** The countries the listing leaves out: those shown as a region card. */
export function coveredCountries(cards: readonly TripsCountryCard[]): string[] {
  return cards.flatMap(c => [...c.countries])
}

/** PostgREST's list syntax for `not.in`; values are double-quoted. */
function inList(values: readonly string[]): string {
  return `(${values.map(v => `"${v}"`).join(',')})`
}

/** One page of active offers, newest first, optionally in one country (case-insensitive), without `excludeCountries`. */
export async function getTripsListing(opts: {
  country?: string
  offset: number
  limit: number
  excludeCountries: readonly string[]
}): Promise<{ pages: ExpPage[]; total: number }> {
  let query = createServiceClient()
    .from('experience_pages')
    .select(EXP_PAGE_COLUMNS, { count: 'exact' })
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .range(opts.offset, opts.offset + opts.limit - 1)
  if (opts.country) query = query.ilike('country', opts.country)
  if (opts.excludeCountries.length > 0) query = query.not('country', 'in', inList(opts.excludeCountries))

  const { data, count } = await query
  return { pages: await withOfferPaths((data ?? []) as Omit<ExpPage, 'path'>[]), total: count ?? 0 }
}

/** Every active offer with a place on the map (pin, area or spots), without `excludeCountries` — the map's pins. */
export async function getTripsGeoPages(excludeCountries: readonly string[]): Promise<ExpPage[]> {
  let query = createServiceClient()
    .from('experience_pages')
    .select(EXP_PAGE_COLUMNS)
    .eq('status', 'active')
    .or('location_lat.not.is.null,location_area.not.is.null,location_spots.not.is.null')
    .order('created_at', { ascending: false })
    .limit(1000)
  if (excludeCountries.length > 0) query = query.not('country', 'in', inList(excludeCountries))

  const { data, error } = await query
  if (error) {
    console.error('[getTripsGeoPages]', error.message)
    return []
  }
  return withOfferPaths((data ?? []) as Omit<ExpPage, 'path'>[])
}
