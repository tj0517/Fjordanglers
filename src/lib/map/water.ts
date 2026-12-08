/**
 * Waters on the water map (FA-7.05) — the shapes shared by the data layer, the panel and the map.
 * Client-safe and pure: zod only, no client, no env.
 *
 * A water is picked in /admin from the OSM catalog (data/map/iceland-catalog.json, tj D1) and its
 * geometry is copied into `map_waters`; a page shows the waters linked in `map_water_pages`. Every
 * water is drawn in one orange (tj, 2026-12-07) — colour is the map's, not data.
 */
import { z } from 'zod'
import { landingPhotoInputSchema } from '@/lib/landing/photo'

export const MAP_WATER_KINDS = ['lake', 'river', 'stream'] as const
export type MapWaterKind = (typeof MAP_WATER_KINDS)[number]

/** Limits mirror the CHECK constraints of migration 20261207000000. */
export const WATER_NAME_MAX = 80
export const WATER_DESCRIPTION_MAX = 600
export const WATER_PHOTOS_MAX = 12
export const WATER_GUIDES_MAX = 12
/** map_water_pages_position_range: 0…999. */
export const PAGE_WATERS_MAX = 100

/** "way/123" or "relation/456" — the catalog key (map_waters_osm_ref_format). */
export const OSM_REF = /^(way|relation)\/[1-9][0-9]{0,15}$/

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
const ring = z.array(position).min(4)

/**
 * The geometry as the catalog writes it and the database stores it: a GeoJSON GeometryCollection of
 * at most one MultiPolygon (lakes, river areas) and one MultiLineString (river and stream lines).
 */
export const waterGeometrySchema = z.object({
  type: z.literal('GeometryCollection'),
  geometries: z.array(z.discriminatedUnion('type', [
    z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(ring).min(1)) }),
    z.object({ type: z.literal('MultiLineString'), coordinates: z.array(z.array(position).min(2)) }),
  ])).min(1).max(2),
})
export type WaterGeometry = z.infer<typeof waterGeometrySchema>

/** One water on one page, as the public page draws it (cards, markers). Geometry is fetched by the map. */
export type PageWater = {
  id: string
  name: string
  kind: MapWaterKind
  /** [lng, lat] — the marker: inside a lake, half-way along a river. */
  marker: [number, number]
  description: string | null
  photos: { path: string; alt: string; focus: string; url: string }[]
  /** guides.id in the order the panel set them; unresolved ones are dropped at render. */
  guideIds: string[]
}

/** The map's own data: per water its geometry, served by the page's `waters` route. */
export type WaterFeatureCollection = {
  type: 'FeatureCollection'
  features: {
    type: 'Feature'
    properties: { id: string; kind: MapWaterKind; part: 'area' | 'line' }
    geometry: WaterGeometry['geometries'][number]
  }[]
}

/** Geometry of the page's waters → one feature per area set and per line set, tagged for the layers. */
export function waterFeatures(waters: { id: string; kind: MapWaterKind; geometry: WaterGeometry }[]): WaterFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: waters.flatMap(w => w.geometry.geometries.map(g => ({
      type: 'Feature' as const,
      properties: { id: w.id, kind: w.kind, part: g.type === 'MultiPolygon' ? 'area' as const : 'line' as const },
      geometry: g,
    }))),
  }
}

/** What the panel saves for one water: shown name, description, photos, guides. */
export const mapWaterPayloadSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(WATER_NAME_MAX, `Name: at most ${WATER_NAME_MAX} characters`),
  description: z.string().trim().max(WATER_DESCRIPTION_MAX, `Description: at most ${WATER_DESCRIPTION_MAX} characters`),
  photos: z.array(landingPhotoInputSchema).max(WATER_PHOTOS_MAX, `At most ${WATER_PHOTOS_MAX} photos`),
  guideIds: z.array(z.uuid()).max(WATER_GUIDES_MAX, `At most ${WATER_GUIDES_MAX} guides`)
    .refine(ids => new Set(ids).size === ids.length, 'A guide is listed twice'),
})
export type MapWaterPayload = z.input<typeof mapWaterPayloadSchema>

/**
 * A name folded for search: lower case, accents off, and the Icelandic letters spelled as an English
 * keyboard types them (þ → th, ð → d, æ → ae), so "thingvalla" finds Þingvallavatn.
 */
export function foldName(name: string): string {
  return name
    .toLowerCase()
    .replace(/þ/g, 'th').replace(/ð/g, 'd').replace(/æ/g, 'ae').replace(/ø/g, 'o')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * A small SVG path of a water inside a `w`×`h` box (the search result's preview), north up, with the
 * longitude scaled by cos(latitude) so a lake keeps its shape. Areas and lines are returned apart:
 * areas are filled, lines stroked.
 */
export function previewPaths(geometry: WaterGeometry, w = 64, h = 48, pad = 3): { area: string; line: string } {
  const points = geometry.geometries.flatMap(g => (g.type === 'MultiPolygon' ? g.coordinates.flat(2) : g.coordinates.flat()))
  if (points.length === 0) return { area: '', line: '' }
  const lats = points.map(p => p[1])
  const k = Math.cos(((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI / 180)
  const xs = points.map(p => p[0] * k)
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...lats), maxY = Math.max(...lats)
  const scale = Math.min((w - 2 * pad) / Math.max(maxX - minX, 1e-9), (h - 2 * pad) / Math.max(maxY - minY, 1e-9))
  const ox = (w - (maxX - minX) * scale) / 2, oy = (h - (maxY - minY) * scale) / 2
  const pt = (p: [number, number]) => `${(ox + (p[0] * k - minX) * scale).toFixed(1)} ${(oy + (maxY - p[1]) * scale).toFixed(1)}`
  // At most ~120 points per part: enough for a 64 px picture.
  const thin = <T,>(list: T[]): T[] => (list.length <= 120 ? list : list.filter((_, i) => i % Math.ceil(list.length / 120) === 0 || i === list.length - 1))
  let area = ''
  let line = ''
  for (const g of geometry.geometries) {
    if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates) for (const r of poly) area += `M${thin(r).map(pt).join('L')}Z`
    } else {
      for (const l of g.coordinates) line += `M${thin(l).map(pt).join('L')}`
    }
  }
  return { area, line }
}
