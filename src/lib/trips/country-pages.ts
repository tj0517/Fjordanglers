/**
 * A country that /trips shows as one card and one map area instead of its offers (FA-7.09, tj D2 (a)
 * 2026-12-14): every page move of the form /trips?country=<X> → <page> (src/lib/redirects/page-moves.ts)
 * makes country X such a country, standing for the page it moves to. One list, so the redirect, the
 * card and the area can never disagree. The outline is the map area; a country without one gets the
 * card only.
 */
import type { Polygon } from 'geojson'
import { PAGE_MOVES } from '@/lib/redirects/page-moves'
import icelandOutline from '../../../data/map/iceland-outline.json'

export type CountryPage = {
  /** Lower-case, as the move's query value. */
  country: string
  hubSlug: string
  slug: string
  outline: Polygon | null
}

/** Simplified country outlines, keyed like `CountryPage.country`; the source of each is in its file. */
const OUTLINES: Record<string, Polygon> = {
  iceland: { type: 'Polygon', coordinates: icelandOutline.geometry.coordinates },
}

export function countryPages(): CountryPage[] {
  return PAGE_MOVES.flatMap(m => {
    if (m.from !== '/trips' || m.query?.name !== 'country') return []
    const country = m.query.value
    return [{ country, hubSlug: m.to.hubSlug, slug: m.to.slug, outline: OUTLINES[country] ?? null }]
  })
}
