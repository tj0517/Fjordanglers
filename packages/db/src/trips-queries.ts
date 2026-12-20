/**
 * Data layer for the /trips listing and its map (moved out of the page in FA-7.09, CLAUDE.md rule 3).
 *
 * FA-7.09: a country with its own page (packages/db/src/shared/trips/country-pages.ts) is shown as one card and one
 * map area while that page is visible, and its moved offers (the old /experiences/<slug> addresses that
 * now redirect there) leave the listing and the map — whether they are still active or already
 * archived, so the listing is right before and after the archiving migration.
 */
import type { Polygon } from 'geojson'
import { createServiceClient } from './server'
import { getLandingPageCard, type LandingPageCard } from './landing-queries'
import type { ExpPage } from './shared/trips/exp-page'
import { countryPages, outlineCentre } from './shared/trips/country-pages'
import { movedOfferSlugs } from './shared/redirects/page-moves'
import { withOfferPaths } from './queries'

const EXP_PAGE_COLUMNS =
  'id, slug, experience_name, country, region, price_from, price_type, currency, hero_image_url, gallery_image_urls, difficulty, technique, target_species, non_angler_friendly, location_lat, location_lng, location_area, location_spots'

/** A country's card on /trips: its page's card (all from the panel) plus the map area. */
/** `pin`: the outline's centre (`outlineCentre`), where the country's map pin stands; null without an outline. */
export type TripsCountryCard = LandingPageCard & { country: string; outline: Polygon | null; pin: { lat: number; lng: number } | null }

/**
 * The cards of the countries whose page is visible now; a hidden page, or one that cannot be read,
 * gives no card (logged) — the listing then shows what it showed before.
 */
export async function getTripsCountryCards(): Promise<TripsCountryCard[]> {
  const cards = await Promise.all(countryPages().map(async c => {
    try {
      const card = await getLandingPageCard(c.hubSlug, c.slug)
      return card == null ? null : { ...card, country: c.country, outline: c.outline, pin: c.outline == null ? null : outlineCentre(c.outline) }
    } catch (err) {
      console.error(`[getTripsCountryCards] ${c.hubSlug}/${c.slug}:`, err instanceof Error ? err.message : err)
      return null
    }
  }))
  return cards.filter(c => c != null)
}

/** The offer slugs the listing leaves out: the ones that moved onto a page shown as a card. */
export function slugsCoveredBy(cards: readonly TripsCountryCard[]): string[] {
  return cards.flatMap(c => movedOfferSlugs(c.hubSlug, c.slug))
}

/** PostgREST's list syntax for `not.in`; slugs are [a-z0-9-] from the code's own list. */
function inList(slugs: readonly string[]): string {
  return `(${slugs.map(s => `"${s}"`).join(',')})`
}

/** One page of active offers, newest first, optionally in one country (case-insensitive), without `excludeSlugs`. */
export async function getTripsListing(opts: {
  country?: string
  offset: number
  limit: number
  excludeSlugs: readonly string[]
}): Promise<{ pages: ExpPage[]; total: number }> {
  let query = createServiceClient()
    .from('experience_pages')
    .select(EXP_PAGE_COLUMNS, { count: 'exact' })
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .range(opts.offset, opts.offset + opts.limit - 1)
  if (opts.country) query = query.ilike('country', opts.country)
  if (opts.excludeSlugs.length > 0) query = query.not('slug', 'in', inList(opts.excludeSlugs))

  const { data, count } = await query
  return { pages: await withOfferPaths((data ?? []) as Omit<ExpPage, 'path'>[]), total: count ?? 0 }
}

/** Every active offer with a place on the map (pin, area or spots), without `excludeSlugs` — the map's pins. */
export async function getTripsGeoPages(excludeSlugs: readonly string[]): Promise<ExpPage[]> {
  let query = createServiceClient()
    .from('experience_pages')
    .select(EXP_PAGE_COLUMNS)
    .eq('status', 'active')
    .or('location_lat.not.is.null,location_area.not.is.null,location_spots.not.is.null')
    .order('created_at', { ascending: false })
    .limit(1000)
  if (excludeSlugs.length > 0) query = query.not('slug', 'in', inList(excludeSlugs))

  const { data, error } = await query
  if (error) {
    console.error('[getTripsGeoPages]', error.message)
    return []
  }
  return withOfferPaths((data ?? []) as Omit<ExpPage, 'path'>[])
}
