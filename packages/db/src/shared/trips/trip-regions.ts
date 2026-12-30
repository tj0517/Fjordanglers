/**
 * The region pages on /trips (FA-7.24): Iceland, New Zealand, Patagonia, and Norway, Sweden, Finland (2026-12-30).
 * One list drives the card, the map area, the hidden offers and the panel field — so
 * they can never disagree. `show_on_trips_map` in `landing_pages` is the switch; the
 * panel field is editable only for pages in this list (server enforces it).
 */
import type { Polygon, MultiPolygon } from 'geojson'
import icelandOutline from '../../../data/map/iceland-outline.json'
import patagoniaOutline from '../../../data/map/patagonia-outline.json'
import newZealandOutline from '../../../data/map/new-zealand-outline.json'
import norwayOutline from '../../../data/map/norway-outline.json'
import swedenOutline from '../../../data/map/sweden-outline.json'
import finlandOutline from '../../../data/map/finland-outline.json'

export type TripRegion = {
  hubSlug: string
  /** null = the hub's own page at /<hubSlug> (kind 'hub'); non-null = /<hubSlug>/<slug> (kind 'page'). */
  slug: string | null
  /** The page's kind — guards against experience pages (kind 'experience', slug null) matching hub regions. */
  kind: 'page' | 'hub'
  /** The tag shown on the card ("All of Iceland"). */
  cardLabel: string
  /** Country values as stored in `experience_pages.country`; offers from these are hidden while the card is shown. */
  countries: readonly string[]
  /** The map area; null = card only, no area. Single Polygon or MultiPolygon (e.g. NZ two islands). */
  outline: Polygon | MultiPolygon | null
}

export const TRIP_REGIONS: readonly TripRegion[] = [
  {
    hubSlug:   'iceland',
    slug:      'trips',
    kind:      'page',
    cardLabel: 'All of Iceland',
    countries: ['Iceland'],
    outline:   { type: 'Polygon', coordinates: (icelandOutline as { geometry: { coordinates: unknown } }).geometry.coordinates as Polygon['coordinates'] },
  },
  {
    hubSlug:   'new-zealand',
    slug:      null,
    kind:      'hub',
    cardLabel: 'All of New Zealand',
    countries: ['New Zealand'],
    outline:   (newZealandOutline as { geometry: MultiPolygon }).geometry,
  },
  {
    hubSlug:   'patagonia',
    slug:      null,
    kind:      'hub',
    cardLabel: 'All of Patagonia',
    countries: ['Argentina', 'Chile'],
    outline:   (patagoniaOutline as { geometry: MultiPolygon }).geometry,
  },
  {
    hubSlug:   'norway',
    slug:      'trips',
    kind:      'page',
    cardLabel: 'All of Norway',
    countries: ['Norway'],
    outline:   (norwayOutline as { geometry: MultiPolygon }).geometry,
  },
  {
    hubSlug:   'sweden',
    slug:      'trips',
    kind:      'page',
    cardLabel: 'All of Sweden',
    countries: ['Sweden'],
    outline:   (swedenOutline as { geometry: MultiPolygon }).geometry,
  },
  {
    hubSlug:   'finland',
    slug:      'trips',
    kind:      'page',
    cardLabel: 'All of Finland',
    countries: ['Finland'],
    outline:   (finlandOutline as { geometry: MultiPolygon }).geometry,
  },
]

/** Is this page one of the region pages that may have the `show_on_trips_map` switch? */
export function isTripRegionPage(hubSlug: string, slug: string | null, kind: string): boolean {
  return TRIP_REGIONS.some(r => r.hubSlug === hubSlug && r.slug === slug && r.kind === kind)
}

/**
 * The centroid of an outline, used as the region's map pin.
 * For a MultiPolygon: the centroid of the polygon with the largest area.
 * For a Polygon: the standard shoelace centroid of the outer ring.
 * Returns null for a degenerate ring with no area.
 */
export function outlineCentre(outline: Polygon | MultiPolygon): { lat: number; lng: number } | null {
  const rings = outline.type === 'Polygon'
    ? [outline.coordinates[0]!]
    : outline.coordinates.map(poly => poly[0]!)
  // Pick the ring with the largest absolute shoelace area.
  let bestRing: [number, number][] | null = null
  let bestArea = 0
  for (const ring of rings) {
    if (!ring) continue
    let area = 0
    for (let i = 0; i + 1 < ring.length; i++) {
      const [x0, y0] = ring[i]!
      const [x1, y1] = ring[i + 1]!
      area += x0 * y1 - x1 * y0
    }
    if (Math.abs(area) > bestArea) { bestArea = Math.abs(area); bestRing = ring as [number, number][] }
  }
  if (bestRing == null || bestArea === 0) return null
  return _ringCentre(bestRing)
}

function _ringCentre(ring: [number, number][]): { lat: number; lng: number } | null {
  let twiceArea = 0, x = 0, y = 0
  for (let i = 0; i + 1 < ring.length; i++) {
    const [x0, y0] = ring[i]!
    const [x1, y1] = ring[i + 1]!
    const cross = x0 * y1 - x1 * y0
    twiceArea += cross
    x += (x0 + x1) * cross
    y += (y0 + y1) * cross
  }
  if (twiceArea === 0) return null
  return { lng: x / (3 * twiceArea), lat: y / (3 * twiceArea) }
}
