/**
 * The trips on guides' public profiles (FA-A.45): pages built from sections, never the old offers. Which
 * ones is decided in ./shared/guides/trips.ts; here are the reads. Server only; no access check.
 */
import { unstable_cache } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { env } from './env'
import { createPublicClient, readPagesWithGuides } from './landing-queries'
import { CACHE_TAG_GUIDES } from './queries'
import { createServiceClient } from './server'
import { getHubForSlug } from './shared/destinations'
import { formatCents } from './shared/format-price'
import { automaticTrips, canBeTrip, profileTrips, type TripPage } from './shared/guides/trips'
import { CACHE_TAG_LANDING } from './shared/landing/cache'
import { landingPageAddressOf, landingPagePath } from './shared/landing/page'
import { parseLandingPhotos } from './shared/landing/photo'
import { offerSummarySchema } from './shared/landing/section-types'

type Db = SupabaseClient<Database>

/** One trip card on a profile. */
export interface GuideTrip {
  id: string
  path: string
  title: string
  country: string
  description: string | null
  photo: string | null
  /** "From $1,000 / 2 anglers", or "Price on request". */
  priceText: string
}

/** "Norway", or the region for a hub of several countries ("Patagonia"). */
function hubName(slug: string): string {
  const hub = getHubForSlug(slug)
  if (hub == null) return ''
  return hub.countries?.length === 1 ? hub.countries[0]! : hub.group
}

type TripOnSite = GuideTrip & TripPage

function priceOf(items: unknown): string {
  const box = offerSummarySchema.shape.items.safeParse(items).data?.[0]
  if (box?.price_from_cents == null) return 'Price on request'
  return ['From', formatCents(box.price_from_cents, box.currency), box.price_unit].filter(part => part != null && part !== '').join(' ')
}

/** Every visible page that can stand on a profile, in hub/slug order. */
async function readTripPages(db: Db): Promise<TripOnSite[]> {
  const pages = (await readPagesWithGuides(db)).filter(({ page }) => canBeTrip({ kind: page.kind ?? 'page', slug: page.slug }))
  if (pages.length === 0) return []
  const ids = pages.map(p => p.id)
  const [details, boxes] = await Promise.all([
    db.from('landing_pages').select('id, hero_description, hero_gallery').in('id', ids),
    db.from('landing_sections_resolved').select('page_id, items').in('page_id', ids).eq('type', 'offer_summary').eq('visible', true),
  ])
  if (details.error != null) throw new Error(`[guide trips] pages: ${details.error.message}`)
  if (boxes.error != null) throw new Error(`[guide trips] prices: ${boxes.error.message}`)
  const detailOf = new Map(details.data.map(d => [d.id, d]))
  const boxOf = new Map(boxes.data.map(b => [b.page_id, b.items]))

  return pages.flatMap(({ id, page, guideIds }) => {
    const path = landingPagePath(page)
    const detail = detailOf.get(id)
    if (path == null || detail == null) return []
    const description = detail.hero_description?.trim() ?? ''
    return [{
      id, path, guideIds,
      kind: page.kind ?? 'page',
      slug: page.slug,
      sellsTrip: boxOf.has(id),
      title: page.title,
      country: hubName(page.hubSlug),
      description: description === '' ? null : description,
      photo: parseLandingPhotos(detail.hero_gallery, env.NEXT_PUBLIC_SUPABASE_URL, `page ${path} on a profile`)[0]?.url ?? null,
      priceText: priceOf(boxOf.get(id)),
    }]
  })
}

/** Attached page ids by guide, in order. The site is deployed before the table exists: a failed read is logged and counts as nothing attached. */
async function readAttached(db: Db, guideId?: string): Promise<Map<string, string[]>> {
  const all = db.from('guide_profile_pages').select('guide_id, page_id').order('guide_id').order('position')
  const { data, error } = await (guideId == null ? all : all.eq('guide_id', guideId))
  if (error != null) console.error('[guide trips] attached pages unavailable:', error.message)
  const out = new Map<string, string[]>()
  for (const row of data ?? []) out.set(row.guide_id, [...(out.get(row.guide_id) ?? []), row.page_id])
  return out
}

/**
 * The trips of every guide who has any, by guide id. The profile, its noindex rule and the sitemap all
 * read this, so they agree. Throws on a failed read of the pages.
 */
export async function getGuideTrips(): Promise<Record<string, GuideTrip[]>> {
  return unstable_cache(
    async (): Promise<Record<string, GuideTrip[]>> => {
      const db = createPublicClient()
      const [pages, attached] = await Promise.all([readTripPages(db), readAttached(db)])
      const guideIds = new Set([...pages.flatMap(p => [...p.guideIds]), ...attached.keys()])
      return Object.fromEntries([...guideIds].flatMap(guideId => {
        const trips = profileTrips(pages, guideId, attached.get(guideId) ?? [])
          .map(({ id, path, title, country, description, photo, priceText }) => ({ id, path, title, country, description, photo, priceText }))
        return trips.length > 0 ? [[guideId, trips]] : []
      }))
    },
    ['guide-trips'],
    { revalidate: 300, tags: [CACHE_TAG_LANDING, CACHE_TAG_GUIDES] },
  )()
}

// ─── The panel ───────────────────────────────────────────────────────────────

/** A page the panel can attach. A hidden one shows on the profile once it is public. */
interface TripChoice { id: string; title: string; country: string; path: string; visible: boolean }

export interface GuideTripChoices {
  choices: TripChoice[]
  /** The list as the profile has it now, hidden pages included. */
  current: string[]
  /** The list with nothing attached. */
  automatic: string[]
}

/** The attachable pages and what is attached to one guide, read past every cache. */
export async function readGuideTripChoices(guideId: string): Promise<GuideTripChoices> {
  const db = createServiceClient()
  const [all, onSite, attached] = await Promise.all([
    db.from('landing_pages').select('id, kind, hub_slug, slug, experience_id, h1, visible, experience_pages(slug, status)').order('hub_slug').order('h1'),
    readTripPages(db),
    readAttached(db, guideId),
  ])
  if (all.error != null) throw new Error(`[guide trips] choices: ${all.error.message}`)
  const choices = all.data.flatMap(p => {
    const kind = landingPageAddressOf(p).kind
    const path = landingPagePath({ kind, hubSlug: p.hub_slug, slug: p.slug, experienceSlug: p.experience_pages?.slug ?? null })
    if (path == null || getHubForSlug(p.hub_slug) == null || !canBeTrip({ kind, slug: p.slug })) return []
    // The page of an archived offer cannot come back to the site.
    if (kind === 'experience' && p.experience_pages?.status !== 'active') return []
    return [{ id: p.id, title: p.h1, country: hubName(p.hub_slug), path, visible: p.visible }]
  })
  const automatic = automaticTrips(onSite, guideId).map(p => p.id)
  const stored = (attached.get(guideId) ?? []).filter(id => choices.some(c => c.id === id))
  return { choices, current: stored.length > 0 ? stored : automatic, automatic }
}
