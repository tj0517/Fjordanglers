/**
 * Data layer for the water map (FA-7.05): `map_waters` + `map_water_pages` (migration 20261207000000).
 *
 *   loadPageWaters             a page's waters for its cards and markers — no geometry (it would
 *                              ride in the page's HTML); called by landing-queries `withRefs` with
 *                              the page's own client (anon for the public page, service for preview)
 *   getLandingPageWaterFeatures  the geometry of a visible page's waters — the map fetches it from
 *                              /<hub>/<page>/waters once it scrolls near; cached like the page
 *   getPreviewWaterFeatures    the same for the admin preview, hidden page included (an admin or a preview link)
 *   listPageWatersForAdmin     the panel's list: every water of a page, with where else it is shown
 *   getMapWaterForAdmin        one water for its edit screen
 *
 * RLS lets the browser keys read only waters linked to a visible page; the public reads still filter
 * on `visible` through the page they start from, so a policy change alone cannot publish a draft.
 * A failed read throws (the landing pattern): a page built from half its data must not be cached.
 */
import { unstable_cache } from 'next/cache'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createServiceClient } from './server'
import { env } from './env'
import { requireStaff } from './auth/guards'
import { authorizePreview, type PreviewGrant } from './cms/preview-link'
import { getHubForSlug } from './shared/destinations'
import { CACHE_TAG_LANDING } from './shared/landing/cache'
import { parseLandingPhotos } from './shared/landing/photo'
import { landingPageAddressOf, landingPagePath } from './shared/landing/page'
import {
  MAP_WATER_KINDS,
  waterFeatures,
  waterGeometrySchema,
  type MapWaterKind,
  type PageWater,
  type WaterFeatureCollection,
  type WaterGeometry,
} from './shared/map/water'

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

type Db = SupabaseClient<Database>

function asKind(kind: string): MapWaterKind {
  return (MAP_WATER_KINDS as readonly string[]).includes(kind) ? (kind as MapWaterKind) : 'river'
}

/** The page's waters in position order — name, marker, description, photos, guides; no geometry. */
export async function loadPageWaters(db: Db, pageId: string, supabaseUrl: string): Promise<PageWater[]> {
  const { data, error } = await db
    .from('map_water_pages')
    .select('position, map_waters(id, name, kind, marker_lng, marker_lat, description, photos, guide_ids)')
    .eq('page_id', pageId)
    .order('position')
  if (error != null) throw new Error(`[loadPageWaters] ${error.message}`)
  return (data ?? []).flatMap(link => {
    const w = link.map_waters
    if (w == null) return []
    const description = w.description?.trim() ?? ''
    return [{
      id: w.id,
      name: w.name,
      kind: asKind(w.kind),
      marker: [w.marker_lng, w.marker_lat] as [number, number],
      description: description === '' ? null : description,
      photos: parseLandingPhotos(w.photos, supabaseUrl, `map water ${w.id}`),
      guideIds: w.guide_ids.map(id => id.toLowerCase()),
    }]
  })
}

/** Geometry of the waters of one page, through `db` — a water whose geometry fails the schema is left out and logged. */
async function pageWaterFeatures(db: Db, pageId: string): Promise<WaterFeatureCollection> {
  const { data, error } = await db
    .from('map_water_pages')
    .select('position, map_waters(id, kind, geometry)')
    .eq('page_id', pageId)
    .order('position')
  if (error != null) throw new Error(`[pageWaterFeatures] ${error.message}`)
  const waters: { id: string; kind: MapWaterKind; geometry: WaterGeometry }[] = []
  for (const link of data ?? []) {
    const w = link.map_waters
    if (w == null) continue
    const geometry = waterGeometrySchema.safeParse(w.geometry)
    if (!geometry.success) {
      console.error(`[pageWaterFeatures] water ${w.id}: geometry dropped — ${geometry.error.issues[0]?.message ?? 'invalid'}`)
      continue
    }
    waters.push({ id: w.id, kind: asKind(w.kind), geometry: geometry.data })
  }
  return waterFeatures(waters)
}

function createPublicClient(): Db {
  return createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function isPageAddress(hubSlug: string, slug: string): boolean {
  return getHubForSlug(hubSlug) != null && SLUG.test(slug) && slug.length <= 60
}

/** Geometry of a visible page's waters, or null when there is no such visible page. Anon key, cached. */
export async function getLandingPageWaterFeatures(hubSlug: string, slug: string): Promise<WaterFeatureCollection | null> {
  if (!isPageAddress(hubSlug, slug)) return null
  return unstable_cache(
    async (): Promise<WaterFeatureCollection | null> => {
      const db = createPublicClient()
      const { data: page, error } = await db
        .from('landing_pages').select('id').eq('hub_slug', hubSlug).eq('slug', slug).eq('visible', true).maybeSingle()
      if (error != null) throw new Error(`[getLandingPageWaterFeatures] ${error.message}`)
      return page == null ? null : pageWaterFeatures(db, page.id)
    },
    ['landing-page-waters', hubSlug, slug],
    { revalidate: 300, tags: [CACHE_TAG_LANDING] },
  )()
}

/** The preview's geometry: the page whether visible or not. An admin or a preview link for this page; never cached. */
export async function getPreviewWaterFeatures(hubSlug: string, slug: string, grant?: PreviewGrant): Promise<WaterFeatureCollection | null> {
  const allows = await authorizePreview(grant)
  if (!isPageAddress(hubSlug, slug)) return null
  const db = createServiceClient()
  const { data: page, error } = await db.from('landing_pages').select('id').eq('hub_slug', hubSlug).eq('slug', slug).maybeSingle()
  if (error != null) throw new Error(`[getPreviewWaterFeatures] ${error.message}`)
  return page == null || !allows(page.id) ? null : pageWaterFeatures(db, page.id)
}

// ─── Panel ─────────────────────────────────────────────────────────────────────

export type AdminPageWater = {
  id: string
  osmRef: string
  osmName: string
  name: string
  kind: MapWaterKind
  description: string | null
  photoCount: number
  guideCount: number
  /** Other pages showing the same water ("iceland/salmon-day") — an edit changes them too. */
  alsoOn: string[]
}

/** Every water of a page, in order, for /admin/pages/<id>/waters. */
export async function listPageWatersForAdmin(pageId: string): Promise<AdminPageWater[]> {
  await requireStaff()
  const db = createServiceClient()
  const { data, error } = await db
    .from('map_water_pages')
    .select('position, map_waters(id, osm_ref, osm_name, name, kind, description, photos, guide_ids)')
    .eq('page_id', pageId)
    .order('position')
  if (error != null) throw new Error(`[listPageWatersForAdmin] ${error.message}`)
  const waters = (data ?? []).flatMap(link => (link.map_waters == null ? [] : [link.map_waters]))

  const alsoOn = new Map<string, string[]>()
  if (waters.length > 0) {
    const { data: links, error: linksError } = await db
      .from('map_water_pages')
      .select('water_id, landing_pages(kind, hub_slug, slug, experience_id, h1, experience_pages(slug))')
      .in('water_id', waters.map(w => w.id))
      .neq('page_id', pageId)
    if (linksError != null) throw new Error(`[listPageWatersForAdmin] other pages: ${linksError.message}`)
    for (const l of links ?? []) {
      const p = l.landing_pages
      if (p == null) continue
      // The page's address without its leading slash (`iceland/trips`), by kind (FA-7.11); its H1 when it has none.
      const path = landingPagePath({ ...landingPageAddressOf(p), experienceSlug: p.experience_pages?.slug ?? null })
      alsoOn.set(l.water_id, [...(alsoOn.get(l.water_id) ?? []), path?.slice(1) ?? p.h1])
    }
  }

  return waters.map(w => ({
    id: w.id,
    osmRef: w.osm_ref,
    osmName: w.osm_name,
    name: w.name,
    kind: asKind(w.kind),
    description: w.description,
    photoCount: Array.isArray(w.photos) ? w.photos.length : 0,
    guideCount: w.guide_ids.length,
    alsoOn: alsoOn.get(w.id) ?? [],
  }))
}

export type AdminMapWater = {
  id: string
  osmRef: string
  osmName: string
  name: string
  kind: MapWaterKind
  description: string
  photos: { path: string; alt: string; focus: string }[]
  guideIds: string[]
  /** The water is linked to this page (the edit screen is reached from a page). */
  onPage: boolean
}

/** One water for its edit screen, reached from page `pageId`; null for an unknown id. */
export async function getMapWaterForAdmin(pageId: string, waterId: string): Promise<AdminMapWater | null> {
  await requireStaff()
  const db = createServiceClient()
  const { data: w, error } = await db
    .from('map_waters')
    .select('id, osm_ref, osm_name, name, kind, description, photos, guide_ids, map_water_pages(page_id)')
    .eq('id', waterId)
    .maybeSingle()
  if (error != null) throw new Error(`[getMapWaterForAdmin] ${error.message}`)
  if (w == null) return null
  return {
    id: w.id,
    osmRef: w.osm_ref,
    osmName: w.osm_name,
    name: w.name,
    kind: asKind(w.kind),
    description: w.description ?? '',
    photos: parseLandingPhotos(w.photos, env.NEXT_PUBLIC_SUPABASE_URL, `map water ${w.id}`).map(p => ({ path: p.path, alt: p.alt, focus: p.focus })),
    guideIds: w.guide_ids,
    onPage: w.map_water_pages.some(l => l.page_id === pageId),
  }
}
