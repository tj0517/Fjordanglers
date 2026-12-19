/**
 * A country that /trips shows as one card and one map area instead of its offers (FA-7.09, tj D2 (a)
 * 2026-12-14): every page move of the form /trips?country=<X> → <page> (packages/db/src/shared/redirects/page-moves.ts)
 * makes country X such a country, standing for the page it moves to. One list, so the redirect, the
 * card and the area can never disagree. The outline is the map area; a country without one gets the
 * card only.
 */
import type { Polygon } from 'geojson'
import { PAGE_MOVES } from '../redirects/page-moves'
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
    if (m.from !== '/trips' || m.query?.name !== 'country' || m.to.slug == null) return []
    const country = m.query.value
    return [{ country, hubSlug: m.to.hubSlug, slug: m.to.slug, outline: OUTLINES[country] ?? null }]
  })
}

/**
 * Where the country's pin stands (tj 2026-12-14: "Iceland should have the pin, as other trips"): the
 * centroid of its outline's outer ring (shoelace formula, lng/lat as plane coordinates — fine at the
 * size of one country). Null for a ring with no area.
 */
export function outlineCentre(outline: Polygon): { lat: number; lng: number } | null {
  const ring = outline.coordinates[0] ?? []
  let twiceArea = 0
  let x = 0
  let y = 0
  for (let i = 0; i + 1 < ring.length; i++) {
    const [x0, y0] = ring[i]
    const [x1, y1] = ring[i + 1]
    const cross = x0 * y1 - x1 * y0
    twiceArea += cross
    x += (x0 + x1) * cross
    y += (y0 + y1) * cross
  }
  if (twiceArea === 0) return null
  return { lng: x / (3 * twiceArea), lat: y / (3 * twiceArea) }
}
