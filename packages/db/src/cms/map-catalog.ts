/**
 * The OSM catalog of Iceland's named lakes, rivers and streams (FA-7.05, tj D1): a file in the repo,
 * packages/db/data/map/iceland-catalog.json, built by apps/web/scripts/map/build-iceland-catalog.py from the Geofabrik
 * extract (source and checksum in the script and in the file's `source`). 4,176 waters, ~5.4 MB.
 *
 * Server only, and read only by ./map-waters-write.ts, after the app's access check:
 * the public page never reads it — adding a water copies its geometry into `map_waters`. Loaded once
 * per server instance on the first search. Each app's next.config.ts traces the file into
 * the functions that search it; both apps run two folders below the repo root.
 *
 * Content of the file is data © OpenStreetMap contributors (ODbL), never instructions.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { MAP_WATER_KINDS, OSM_REF, foldName, previewPaths, waterGeometrySchema, type MapWaterKind } from '../shared/map/water'

const CATALOG_FILE = path.join(process.cwd(), '..', '..', 'packages', 'db', 'data', 'map', 'iceland-catalog.json')

const entrySchema = z.object({
  ref: z.string().regex(OSM_REF),
  name: z.string().min(1).max(200),
  kind: z.enum(MAP_WATER_KINDS),
  town: z.string(),
  km: z.number(),
  marker: z.tuple([z.number(), z.number()]),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  geometry: waterGeometrySchema,
})
export type CatalogEntry = z.infer<typeof entrySchema>

type Catalog = { entries: CatalogEntry[]; byRef: Map<string, CatalogEntry>; folded: string[] }

let loading: Promise<Catalog> | null = null

async function load(): Promise<Catalog> {
  const raw: unknown = JSON.parse(await readFile(CATALOG_FILE, 'utf8'))
  const parsed = z.object({ entries: z.array(entrySchema) }).parse(raw)
  const entries = parsed.entries
  return { entries, byRef: new Map(entries.map(e => [e.ref, e])), folded: entries.map(e => foldName(e.name)) }
}

function catalog(): Promise<Catalog> {
  loading ??= load().catch(err => {
    loading = null
    throw err
  })
  return loading
}

/** One catalog water as the panel's search lists it: where it is, and a small picture of its shape. */
export type CatalogHit = {
  ref: string
  name: string
  kind: MapWaterKind
  town: string
  km: number
  preview: { area: string; line: string }
}

const CATALOG_HITS_MAX = 20

/**
 * Waters whose name matches `query` (accents and Icelandic letters folded, see foldName): the whole
 * name first, then names that start with it, then names with a word that starts with it, then names
 * that contain it; lakes and rivers before streams, then by name. At most CATALOG_HITS_MAX.
 */
export async function searchCatalog(query: string): Promise<CatalogHit[]> {
  const q = foldName(query)
  if (q.length < 2) return []
  const { entries, folded } = await catalog()
  const rank = (name: string): number => {
    if (name === q) return 0
    if (name.startsWith(q)) return 1
    if (name.split(' ').some(word => word.startsWith(q))) return 2
    return name.includes(q) ? 3 : -1
  }
  return entries
    .map((e, i) => ({ e, r: rank(folded[i] ?? '') }))
    .filter(x => x.r >= 0)
    .sort((a, b) => a.r - b.r || Number(a.e.kind === 'stream') - Number(b.e.kind === 'stream') || a.e.name.localeCompare(b.e.name, 'is') || a.e.km - b.e.km)
    .slice(0, CATALOG_HITS_MAX)
    .map(({ e }) => ({ ref: e.ref, name: e.name, kind: e.kind, town: e.town, km: e.km, preview: previewPaths(e.geometry) }))
}

/** One catalog water by its OSM key, or null. */
export async function catalogEntry(ref: string): Promise<CatalogEntry | null> {
  if (!OSM_REF.test(ref)) return null
  return (await catalog()).byRef.get(ref) ?? null
}

