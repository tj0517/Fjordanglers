/**
 * The writes of the water map (FA-7.05, tj D1/D2), shared by both panels (FA-A.30). The calling app has
 * checked the caller (./writer.ts); then the service role — the browser keys have no write path
 * to `map_waters` / `map_water_pages` (RLS: read-only, REVOKE in migration 20261207000000).
 *
 *   searchWaterCatalog   names in the OSM catalog file (packages/db/data/map/iceland-catalog.json) — the
 *                        catalog is read here only, never by a public page
 *   addWaterToPage       a catalog water onto a page: its geometry is copied into `map_waters`
 *                        (one row per OSM water — a water already on another page is reused)
 *   removeWaterFromPage  takes a water off one page; the water row and its description, photos and
 *                        guides stay for the other pages and for adding it back
 *   moveWaterOnPage      one place up or down (one statement — atomic)
 *   saveMapWater         shown name, description, photos, guides — for every page showing it
 *
 * Every change records one `audit_log` row (the landing pattern; geometry is left out of it — it is
 * the catalog's, by `osm_ref`) and is reported through `by.changed` with every page showing the water.
 */

import { z } from 'zod'
import type { CmsWriter } from './writer'
import { createServiceClient } from '../server'
import { invalidLandingReferences } from '../landing-admin'
import type { Json } from '../database.types'
import { landingPageAddressOf, landingPagePath, landingPhotoFolder } from '../shared/landing/page'
import { auditDiff, fieldErrorsOf, photosIn, type FieldErrors } from '../shared/landing/editor'
import { catalogEntry, searchCatalog, type CatalogHit } from './map-catalog'
import { OSM_REF, PAGE_WATERS_MAX, mapWaterPayloadSchema, type MapWaterPayload } from '../shared/map/water'

export type MapWaterActionResult =
  | { success: true; changed: boolean; waterId?: string }
  | { success: false; error: string; fieldErrors?: FieldErrors }

export type CatalogSearchResult =
  | { success: true; hits: (CatalogHit & { onPage: boolean })[] }
  | { success: false; error: string }

const IdSchema = z.uuid()
const AGAIN = 'Try again, and tell a developer if it keeps happening.'

function fail(error: string, fieldErrors?: FieldErrors): MapWaterActionResult {
  return fieldErrors == null ? { success: false, error } : { success: false, error, fieldErrors }
}

/** FA-7.11: the address and the photo folder are built by kind; an experience page's address is its offer's slug. */
type PageRef = { id: string; kind: string; hub_slug: string; slug: string | null; experience_id: string | null; experience_pages: { slug: string } | null }

async function readPage(pageId: string): Promise<PageRef | null | 'error'> {
  const { data, error } = await createServiceClient()
    .from('landing_pages').select('id, kind, hub_slug, slug, experience_id, experience_pages(slug)').eq('id', pageId).maybeSingle()
  if (error != null) {
    console.error('[map waters read page]', error.message)
    return 'error'
  }
  return data
}

/** Every page a water is on (for the cache, and the folders its photos may come from). */
async function pagesOf(waterId: string): Promise<PageRef[] | 'error'> {
  const { data, error } = await createServiceClient()
    .from('map_water_pages').select('landing_pages(id, kind, hub_slug, slug, experience_id, experience_pages(slug))').eq('water_id', waterId)
  if (error != null) {
    console.error('[map waters pages of]', error.message)
    return 'error'
  }
  return (data ?? []).flatMap(l => (l.landing_pages == null ? [] : [l.landing_pages]))
}

async function writeAudit(row: {
  table_name: 'map_waters' | 'map_water_pages'
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  record_id: string
  old_data: Json | null
  new_data: Json | null
  changed_by: string
}): Promise<void> {
  try {
    const { error } = await createServiceClient().from('audit_log').insert(row)
    if (error != null) console.error('[map waters audit] insert failed:', error.message)
  } catch (err) {
    console.error('[map waters audit] failed:', err instanceof Error ? err.message : err)
  }
}

/** The pages showing the water, as the app that called hears about them. */
async function refresh(by: CmsWriter, pages: PageRef[]): Promise<void> {
  await by.changed({
    type: 'waters',
    pages: pages.map(page => ({ id: page.id, path: landingPagePath({ ...landingPageAddressOf(page), experienceSlug: page.experience_pages?.slug ?? null }) })),
  })
}

// ─── Search ────────────────────────────────────────────────────────────────────

export async function searchWaterCatalog(pageId: string, query: string): Promise<CatalogSearchResult> {
  if (!IdSchema.safeParse(pageId).success || typeof query !== 'string' || query.length > 80) {
    return { success: false, error: 'Type a name to search for.' }
  }
  let hits: CatalogHit[]
  try {
    hits = await searchCatalog(query)
  } catch (err) {
    console.error('[searchWaterCatalog]', err instanceof Error ? err.message : err)
    return { success: false, error: `The catalog could not be read. ${AGAIN}` }
  }
  if (hits.length === 0) return { success: true, hits: [] }

  const { data, error } = await createServiceClient()
    .from('map_water_pages').select('map_waters!inner(osm_ref)').eq('page_id', pageId)
  if (error != null) {
    console.error('[searchWaterCatalog on page]', error.message)
    return { success: false, error: `The search could not finish. ${AGAIN}` }
  }
  const onPage = new Set((data ?? []).map(l => l.map_waters.osm_ref))
  return { success: true, hits: hits.map(h => ({ ...h, onPage: onPage.has(h.ref) })) }
}

// ─── Add / remove / move ───────────────────────────────────────────────────────

export async function addWaterToPage(by: CmsWriter, pageId: string, osmRef: string): Promise<MapWaterActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  if (typeof osmRef !== 'string' || !OSM_REF.test(osmRef)) return fail('Unknown water')

  const page = await readPage(pageId)
  if (page === 'error') return fail(`The water could not be added. ${AGAIN}`)
  if (page == null) return fail('The page was not found. Reload and try again.')

  let entry
  try {
    entry = await catalogEntry(osmRef)
  } catch (err) {
    console.error('[addWaterToPage catalog]', err instanceof Error ? err.message : err)
    return fail(`The catalog could not be read. ${AGAIN}`)
  }
  if (entry == null) return fail('That water is not in the catalog.')

  const db = createServiceClient()
  const { data: links, error: linksError } = await db
    .from('map_water_pages').select('water_id, position, map_waters!inner(osm_ref)').eq('page_id', pageId)
  if (linksError != null) {
    console.error('[addWaterToPage links]', linksError.message)
    return fail(`The water could not be added. ${AGAIN}`)
  }
  const already = (links ?? []).find(l => l.map_waters.osm_ref === osmRef)
  if (already != null) return { success: true, changed: false, waterId: already.water_id }
  if ((links ?? []).length >= PAGE_WATERS_MAX) return fail(`A page shows at most ${PAGE_WATERS_MAX} waters.`)

  // One row per OSM water: reuse it when another page shows it already (its description, photos, guides come along).
  const { data: existing, error: existingError } = await db.from('map_waters').select('id').eq('osm_ref', osmRef).maybeSingle()
  if (existingError != null) {
    console.error('[addWaterToPage existing]', existingError.message)
    return fail(`The water could not be added. ${AGAIN}`)
  }
  let waterId = existing?.id
  if (waterId == null) {
    const row = {
      osm_ref: entry.ref, osm_name: entry.name, name: entry.name.slice(0, 80), kind: entry.kind,
      marker_lng: entry.marker[0], marker_lat: entry.marker[1], geometry: entry.geometry as Json,
    }
    const { data: created, error } = await db.from('map_waters').insert(row).select('id').single()
    if (error != null || created == null) {
      console.error('[addWaterToPage insert water]', error?.message)
      return fail(`The water could not be added. ${AGAIN}`)
    }
    waterId = created.id
    await writeAudit({
      table_name: 'map_waters', operation: 'INSERT', record_id: waterId,
      old_data: null, new_data: { osm_ref: row.osm_ref, osm_name: row.osm_name, name: row.name, kind: row.kind, source: 'data/map/iceland-catalog.json' },
      changed_by: by.userId,
    })
  }

  const position = (links ?? []).reduce((max, l) => Math.max(max, l.position), -1) + 1
  const { error } = await db.from('map_water_pages').insert({ page_id: pageId, water_id: waterId, position })
  if (error != null) {
    console.error('[addWaterToPage link]', error.message)
    return fail(`The water could not be added. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'map_water_pages', operation: 'INSERT', record_id: waterId,
    old_data: null, new_data: { page_id: pageId, water_id: waterId, osm_ref: osmRef, position }, changed_by: by.userId,
  })
  await refresh(by, [page])
  return { success: true, changed: true, waterId }
}

export async function removeWaterFromPage(by: CmsWriter, pageId: string, waterId: string): Promise<MapWaterActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  if (!IdSchema.safeParse(waterId).success) return fail('Unknown water')

  const page = await readPage(pageId)
  if (page === 'error') return fail(`The water could not be removed. ${AGAIN}`)
  if (page == null) return fail('The page was not found. Reload and try again.')

  const { data, error } = await createServiceClient()
    .from('map_water_pages').delete().eq('page_id', pageId).eq('water_id', waterId).select('position, map_waters(osm_ref, name)')
  if (error != null) {
    console.error('[removeWaterFromPage]', error.message)
    return fail(`The water could not be removed. ${AGAIN}`)
  }
  const removed = (data ?? [])[0]
  if (removed == null) return { success: true, changed: false }

  await writeAudit({
    table_name: 'map_water_pages', operation: 'DELETE', record_id: waterId,
    old_data: { page_id: pageId, water_id: waterId, position: removed.position, osm_ref: removed.map_waters?.osm_ref ?? null, name: removed.map_waters?.name ?? null },
    new_data: null, changed_by: by.userId,
  })
  await refresh(by, [page])
  return { success: true, changed: true }
}

/**
 * One place up or down on the page. Written as one upsert on the primary key: the (page, position)
 * unique key is DEFERRABLE, so two waters can swap places in one statement, and a failure leaves the
 * old order. One audit row: the page's order before and after.
 */
export async function moveWaterOnPage(by: CmsWriter, pageId: string, waterId: string, direction: 'up' | 'down'): Promise<MapWaterActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  if (!IdSchema.safeParse(waterId).success) return fail('Unknown water')
  if (direction !== 'up' && direction !== 'down') return fail('Unknown direction')

  const page = await readPage(pageId)
  if (page === 'error') return fail(`The order could not be saved. ${AGAIN}`)
  if (page == null) return fail('The page was not found. Reload and try again.')

  const db = createServiceClient()
  const { data, error: readError } = await db.from('map_water_pages').select('water_id, position').eq('page_id', pageId).order('position')
  if (readError != null) {
    console.error('[moveWaterOnPage read]', readError.message)
    return fail(`The order could not be saved. ${AGAIN}`)
  }
  const order = (data ?? []).map(l => l.water_id)
  const at = order.indexOf(waterId)
  if (at === -1) return fail('The water is no longer on this page. Reload and try again.')
  const to = direction === 'up' ? at - 1 : at + 1
  if (to < 0 || to >= order.length) return { success: true, changed: false }

  const next = [...order]
  next[at] = order[to] ?? waterId
  next[to] = waterId
  const { error } = await db
    .from('map_water_pages')
    .upsert(next.map((id, position) => ({ page_id: pageId, water_id: id, position })), { onConflict: 'page_id,water_id' })
  if (error != null) {
    console.error('[moveWaterOnPage upsert]', error.message)
    return fail(`The order could not be saved. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'map_water_pages', operation: 'UPDATE', record_id: waterId,
    old_data: { page_id: pageId, water_order: order }, new_data: { page_id: pageId, water_order: next }, changed_by: by.userId,
  })
  await refresh(by, [page])
  return { success: true, changed: true, waterId }
}

// ─── Edit ──────────────────────────────────────────────────────────────────────

/**
 * Name, description, photos and guides of one water, edited from page `pageId` (the water must be
 * on it). A photo may sit in the folder of any page the water is on — its library (O-41) — and new
 * ones are uploaded into this page's folder. Guides must be active and not hidden, as everywhere.
 */
export async function saveMapWater(by: CmsWriter, pageId: string, waterId: string, payload: MapWaterPayload): Promise<MapWaterActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  if (!IdSchema.safeParse(waterId).success) return fail('Unknown water')
  const parsed = mapWaterPayloadSchema.safeParse(payload)
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error))

  const pages = await pagesOf(waterId)
  if (pages === 'error') return fail(`The water could not be saved. ${AGAIN}`)
  if (!pages.some(p => p.id === pageId)) return fail('The water is no longer on this page. Reload and try again.')

  const db = createServiceClient()
  const { data: current, error: readError } = await db
    .from('map_waters').select('name, description, photos, guide_ids').eq('id', waterId).maybeSingle()
  if (readError != null) {
    console.error('[saveMapWater read]', readError.message)
    return fail(`The water could not be saved. ${AGAIN}`)
  }
  if (current == null) return fail('The water was not found. Reload and try again.')

  // A photo already on the water stays good when its page's address, and so the folder, changed (FA-A.33):
  // no file is ever deleted. The same rule as the page's own photos (landing-write.ts).
  const folders = pages.flatMap(p => landingPhotoFolder(landingPageAddressOf(p)) ?? [])
  const onWater = new Set(photosIn(current.photos).map(p => p.path))
  const foreign: FieldErrors = {}
  parsed.data.photos.forEach((p, i) => {
    if (!onWater.has(p.path) && !folders.some(f => p.path.startsWith(f))) foreign[`photos.${i}`] = 'This photo is not in this page’s library — use “Replace” to upload it here.'
  })
  if (Object.keys(foreign).length > 0) return fail('Some fields need fixing.', foreign)

  const guideIds = parsed.data.guideIds.map(id => id.toLowerCase())
  let badGuides: FieldErrors
  try {
    badGuides = await invalidLandingReferences(guideIds.map((id, i) => ({ kind: 'guide' as const, id, at: `guideIds.${i}` })))
  } catch (err) {
    console.error('[saveMapWater guides]', err instanceof Error ? err.message : err)
    return fail(`The water could not be saved. ${AGAIN}`)
  }
  if (Object.keys(badGuides).length > 0) return fail('Some fields need fixing.', badGuides)

  const columns = {
    name: parsed.data.name,
    description: parsed.data.description === '' ? null : parsed.data.description,
    photos: parsed.data.photos as Json,
    guide_ids: guideIds,
  }
  const diff = auditDiff<keyof typeof columns>(
    { name: current.name, description: current.description, photos: current.photos, guide_ids: current.guide_ids },
    columns,
  )
  if (diff == null) return { success: true, changed: false, waterId }

  const { error } = await db.from('map_waters').update(columns).eq('id', waterId)
  if (error != null) {
    console.error('[saveMapWater update]', error.message)
    return fail(`The water could not be saved. ${AGAIN}`)
  }
  await writeAudit({ table_name: 'map_waters', operation: 'UPDATE', record_id: waterId, ...diff, changed_by: by.userId })
  await refresh(by, pages)
  return { success: true, changed: true, waterId }
}
