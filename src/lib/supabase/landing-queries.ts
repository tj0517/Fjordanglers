/**
 * Data layer for pages built from sections (FA-7.01): `landing_pages` + `landing_sections`.
 *
 * A module next to queries.ts, not inside it: queries.ts is imported by src/proxy.ts, and the admin
 * preview read below needs requireAdmin() (→ next/headers), which must not ride into the proxy.
 *
 * Public reads use the anon key with no cookies, so the route stays static/ISR and never reads the
 * session. RLS already returns only visible pages and visible sections of visible pages; the
 * queries filter on `visible` as well, so a policy change alone cannot publish a draft.
 *
 * A failed read throws instead of returning nothing (the destination_hubs pattern): a page built
 * from an empty answer would be a blank page that search engines index, whereas a thrown error
 * keeps the last good page (ISR serves the stale one) and is not cached.
 */
import { unstable_cache } from 'next/cache'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createServiceClient } from './server'
import { getTestimonial } from './testimonials'
import { env } from '@/lib/env'
import { requireAdmin } from '@/lib/auth/guards'
import { getHubCountries, getHubForSlug } from '@/lib/destinations'
import {
  landingPageFromRows,
  type LandingGuideRef,
  type LandingOfferRef,
  type LandingPage,
  type LandingRefs,
} from '@/lib/landing/page'
import { hubSeasonCalendarSchema, referencedIds, type HubSeasonCalendar } from '@/lib/landing/section-types'
import { FORM_SECTION_TYPES, mergeSpecies, speciesNamesOf } from '@/lib/landing/form-species'
import type { NoOfferFormType } from '@/lib/landing/form-rules'
import { toBlogPost, toBlogPostSummary, type BlogPostSummary } from '@/lib/blog/post'
import { guideFirstName } from '@/lib/guide-first-name'
import { CACHE_TAG_LANDING } from '@/lib/landing/cache'
import { loadPageWaters } from './map-waters'
import { parseLandingPhotos, type LandingPhoto } from '@/lib/landing/photo'
import { tripCardsSummary, type TripCardsPrice } from '@/lib/landing/trip-cards-summary'
import { CACHE_TAG_BLOG } from './queries'

export { CACHE_TAG_LANDING } from '@/lib/landing/cache'

/** Same rule as the slug CHECK (landing_pages_slug_format): anything else cannot be a page. */
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

function isPageAddress(hubSlug: string, slug: string): boolean {
  return getHubForSlug(hubSlug) != null && SLUG.test(slug) && slug.length <= 60
}

/** Anon client — no cookie handling, enables static / ISR rendering. */
function createPublicClient() {
  return createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * The public page at /<hubSlug>/<slug> with its visible sections in order, or null when the hub is
 * not a hub on the site, or the page does not exist or is hidden — the route answers 404 for all
 * three, the same way.
 */
export async function getLandingPage(hubSlug: string, slug: string): Promise<LandingPage | null> {
  if (!isPageAddress(hubSlug, slug)) return null
  return unstable_cache(
    async (): Promise<LandingPage | null> => {
      const db = createPublicClient()
      const { data: page, error } = await db
        .from('landing_pages')
        .select('*')
        .eq('hub_slug', hubSlug)
        .eq('slug', slug)
        .eq('visible', true)
        .maybeSingle()
      if (error != null) throw new Error(`[getLandingPage] ${error.message}`)
      if (page == null) return null

      const { data: sections, error: sectionsError } = await db
        .from('landing_sections')
        .select('*')
        .eq('page_id', page.id)
        .eq('visible', true)
        .order('position')
      if (sectionsError != null) throw new Error(`[getLandingPage] sections: ${sectionsError.message}`)

      return withRefs(db, landingPageFromRows(page, sections ?? [], env.NEXT_PUBLIC_SUPABASE_URL))
    },
    ['landing-page', hubSlug, slug],
    // FA-7.07: the blog tag too — a journal card must go when its article is unpublished.
    { revalidate: 300, tags: [CACHE_TAG_LANDING, CACHE_TAG_BLOG] },
  )()
}

export type VisibleLandingPage = { hubSlug: string; slug: string; updatedAt: string }

/** Every visible page under a hub on the site — for the sitemap and prerendering. Throws on a failed read. */
export async function getVisibleLandingPages(): Promise<VisibleLandingPage[]> {
  return unstable_cache(
    async (): Promise<VisibleLandingPage[]> => {
      const { data, error } = await createPublicClient()
        .from('landing_pages')
        .select('hub_slug, slug, updated_at')
        .eq('visible', true)
        .order('hub_slug')
        .order('slug')
      if (error != null) throw new Error(`[getVisibleLandingPages] ${error.message}`)
      return (data ?? [])
        .filter(p => getHubForSlug(p.hub_slug) != null)
        .map(p => ({ hubSlug: p.hub_slug, slug: p.slug, updatedAt: p.updated_at }))
    },
    ['landing-visible-pages'],
    { revalidate: 300, tags: [CACHE_TAG_LANDING] },
  )()
}

/**
 * The pages to prerender at build time (`generateStaticParams`): the visible ones when they can be
 * read now, none when they cannot — a build with no database (CI) or during an outage must neither
 * fail nor bake a blank page; each page then renders on its first request and is cached (ISR).
 */
export async function getPrerenderableLandingParams(): Promise<{ destination: string; page: string }[]> {
  try {
    return (await getVisibleLandingPages()).map(p => ({ destination: p.hubSlug, page: p.slug }))
  } catch (err) {
    console.error('[getPrerenderableLandingParams] pages unavailable, they render on first request:', err instanceof Error ? err.message : err)
    return []
  }
}

/**
 * Admin preview: the page at /<hubSlug>/<slug> whether visible or not, with every section, hidden
 * ones included (each keeps its `visible` flag). requireAdmin() first — it throws for anyone else —
 * then the service role, because RLS hides exactly what an admin must see. Never cached.
 */
export async function getLandingPagePreview(hubSlug: string, slug: string): Promise<LandingPage | null> {
  await requireAdmin()
  if (!isPageAddress(hubSlug, slug)) return null

  const db = createServiceClient()
  const { data: page, error } = await db
    .from('landing_pages')
    .select('*')
    .eq('hub_slug', hubSlug)
    .eq('slug', slug)
    .maybeSingle()
  if (error != null) throw new Error(`[getLandingPagePreview] ${error.message}`)
  if (page == null) return null

  const { data: sections, error: sectionsError } = await db
    .from('landing_sections')
    .select('*')
    .eq('page_id', page.id)
    .order('position')
  if (sectionsError != null) throw new Error(`[getLandingPagePreview] sections: ${sectionsError.message}`)

  return withRefs(db, landingPageFromRows(page, sections ?? [], env.NEXT_PUBLIC_SUPABASE_URL))
}

/** What an inquiry filed from a page's "Plan your trip" or "Get my suggestion" form, with no offer, is about. */
export type LandingInquiryTarget = {
  /** The page's H1 — the trip title in the e-mails and the AI context ("Multi-day fishing trips in Iceland"). */
  title: string
  /** `trip_country` in the column's format (a country name, e.g. "Iceland"): the hub's one country; null for a hub of several. */
  country: string | null
}

/**
 * FA-7.08 (tj, 2026-12-08, option A): the one case where the inquiry API takes an inquiry with no
 * offer. `pageSlug` (`iceland/multi-day`) must name a page that is visible AND carries a visible
 * form that takes one (tj decision 2: the page and its form) — so a hidden page (404 to the public,
 * shown only in the admin preview) takes no inquiries without an offer. FA-7.07 (tj decision 1): a
 * visible "Get my suggestion" section (`suggestion`, /iceland/trips) counts the same; design pass 2
 * (tj 2026-12-09): so does the "Inquiry form" (`inquiry_form`, day-trips / salmon-day / multi-day),
 * whose options no longer need an offer — NO_OFFER_FORM_TYPES. The page must carry a visible
 * section of the very type the request names (`formType`), so the type's rules (its day minimum)
 * cannot be borrowed from another form.
 * The service role reads it, server-side only.
 *
 * The country comes from the page's hub, never from the request (the rule of route.ts for offers).
 * Null when the slug names no such page; throws on a failed read (the route answers 500).
 */
export async function getLandingInquiryTarget(db: SupabaseClient<Database>, pageSlug: string, formType: NoOfferFormType): Promise<LandingInquiryTarget | null> {
  const cut = pageSlug.indexOf('/')
  if (cut < 0) return null
  const hubSlug = pageSlug.slice(0, cut)
  const slug = pageSlug.slice(cut + 1)
  if (!isPageAddress(hubSlug, slug)) return null

  const { data: page, error } = await db
    .from('landing_pages')
    .select('id, h1')
    .eq('hub_slug', hubSlug)
    .eq('slug', slug)
    .eq('visible', true)
    .maybeSingle()
  if (error != null) throw new Error(`[getLandingInquiryTarget] ${error.message}`)
  if (page == null) return null

  const { data: forms, error: formError } = await db
    .from('landing_sections')
    .select('id')
    .eq('page_id', page.id)
    .eq('type', formType)
    .eq('visible', true)
    .limit(1)
  if (formError != null) throw new Error(`[getLandingInquiryTarget] sections: ${formError.message}`)
  if ((forms ?? []).length === 0) return null

  const hub = getHubForSlug(hubSlug)
  const countries = hub == null ? [] : getHubCountries(hub)
  return { title: page.h1, country: countries.length === 1 ? countries[0]! : null }
}

/**
 * The guides, offers, testimonial and (FA-7.07) blog posts a page's sections point at (FA-7.04), loaded with the page's
 * own client (anon for the public page, service role for the preview) and filtered the same way for
 * both, so the preview shows what the public will see:
 *   - a guide resolves when it is active and not hidden (the "Public reads active guides" rule —
 *     the anon read policy on `guides` is wider, so the filter is here, not left to RLS);
 *   - an offer resolves when it is active (the inquiry API refuses anything else);
 *   - the testimonial only when the page has a `testimonial` section (the hub's countries, O-46 a).
 * Only the first name of a guide leaves this function (PAGES.md rule 3). A failed read throws, like
 * the page read itself: a page built from half its data must not be cached.
 */
/**
 * The hub's season calendar (tj 2026-12-13, `hub_season_calendars`), read with the page's own client
 * (the table is public: anon and the preview's service role see the same row). Null when the hub has
 * none. A row that fails the schema is logged and treated as none — one bad save in the panel must
 * not take the hub's pages down; a failed read throws, like the page read itself.
 */
async function loadSeasonCalendar(db: SupabaseClient<Database>, hubSlug: string): Promise<HubSeasonCalendar | null> {
  const { data, error } = await db.from('hub_season_calendars').select('months, species').eq('hub_slug', hubSlug).maybeSingle()
  if (error != null) throw new Error(`[landing refs] season calendar: ${error.message}`)
  if (data == null) return null
  const parsed = hubSeasonCalendarSchema.safeParse(data)
  if (!parsed.success) {
    console.error(`[landing] ${hubSlug}: season calendar skipped — ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
    return null
  }
  return parsed.data
}

/**
 * The species a page's forms offer ("What would you like to catch?"), first source that has any:
 *   1. the page's own visible "What you fish for" cards (`species_cards`);
 *   2. the species of the hub's season calendar (tj 2026-12-13), in the calendar's order;
 *   3. every visible `species_cards` section of the hub's pages (design pass 2, batch 10).
 * RLS decides which pages a public read sees (visible ones); the preview's service role sees hidden
 * ones too, as it does the page.
 */
async function formSpecies(db: SupabaseClient<Database>, page: LandingPage, calendar: HubSeasonCalendar | null): Promise<string[]> {
  const own = page.sections.filter(s => s.type === 'species_cards' && s.visible).map(s => speciesNamesOf(s.items))
  if (own.some(list => list.length > 0)) return mergeSpecies(own)

  const fromCalendar = speciesNamesOf(calendar?.species ?? [])
  if (fromCalendar.length > 0) return mergeSpecies([fromCalendar])

  const { data, error } = await db
    .from('landing_sections')
    .select('items, position, landing_pages!inner(slug, hub_slug)')
    .eq('type', 'species_cards')
    .eq('visible', true)
    .eq('landing_pages.hub_slug', page.hubSlug)
  if (error != null) throw new Error(`[landing refs] species: ${error.message}`)
  const rows = [...(data ?? [])].sort((a, b) => a.landing_pages.slug.localeCompare(b.landing_pages.slug) || a.position - b.position)
  return mergeSpecies(rows.map(r => speciesNamesOf(r.items)))
}

async function withRefs(db: SupabaseClient<Database>, page: LandingPage): Promise<LandingPage> {
  const guideIds = new Set<string>()
  const offerIds = new Set<string>()
  const postIds = new Set<string>()
  for (const section of page.sections) {
    const ids = referencedIds(section.items)
    ids.guideIds.forEach(id => guideIds.add(id))
    ids.offerIds.forEach(id => offerIds.add(id))
    ids.postIds.forEach(id => postIds.add(id))
  }

  // FA-7.05: the water map and its cards live in "Your guides"; a water's guides resolve like the portraits'.
  const waters = page.sections.some(s => s.type === 'guide_portraits')
    ? await loadPageWaters(db, page.id, env.NEXT_PUBLIC_SUPABASE_URL)
    : []
  for (const w of waters) w.guideIds.forEach(id => guideIds.add(id))

  const offers: Record<string, LandingOfferRef> = {}
  const offerGuide = new Map<string, string>()
  if (offerIds.size > 0) {
    const { data, error } = await db
      .from('experience_pages')
      .select('id, guide_id, country, offer_mode, currency, price_from_cents, price_to_cents, min_days, max_days, max_anglers_per_guide, response_sla_hours')
      .in('id', [...offerIds])
      .eq('status', 'active')
    if (error != null) throw new Error(`[landing refs] offers: ${error.message}`)
    for (const o of data ?? []) {
      offers[o.id] = {
        id: o.id,
        guideFirstName: null,
        country: o.country,
        offerMode: o.offer_mode === 'fixed' ? 'fixed' : 'custom',
        currency: o.currency,
        priceFromCents: o.price_from_cents,
        priceToCents: o.price_to_cents,
        minDays: o.min_days,
        maxDays: o.max_days,
        maxAnglersPerGuide: o.max_anglers_per_guide,
        responseSlaHours: o.response_sla_hours,
      }
      if (o.guide_id != null) offerGuide.set(o.id, o.guide_id)
    }
  }

  const guides: Record<string, LandingGuideRef> = {}
  const wanted = [...new Set([...guideIds, ...offerGuide.values()])]
  if (wanted.length > 0) {
    const { data, error } = await db
      .from('guides')
      .select('id, full_name, city, avatar_url')
      .in('id', wanted)
      .eq('status', 'active')
      .eq('is_hidden', false)
    if (error != null) throw new Error(`[landing refs] guides: ${error.message}`)
    const byId = new Map((data ?? []).map(g => [g.id, g]))
    for (const id of guideIds) {
      const g = byId.get(id)
      if (g == null) continue
      const city = g.city?.trim() ?? ''
      guides[id] = { id, firstName: guideFirstName(g.full_name), base: city === '' ? null : city, photo: g.avatar_url }
    }
    for (const [offerId, guideId] of offerGuide) {
      const g = byId.get(guideId)
      const offer = offers[offerId]
      if (g != null && offer != null) offer.guideFirstName = guideFirstName(g.full_name)
    }
  }

  const hub = getHubForSlug(page.hubSlug)
  const testimonial = hub != null && page.sections.some(s => s.type === 'testimonial')
    ? await getTestimonial(getHubCountries(hub))
    : null

  // FA-7.07: journal cards — published posts only, filtered here for both clients (the anon policy
  // returns published rows anyway; the preview's service role would return drafts too).
  const posts: Record<string, BlogPostSummary> = {}
  if (postIds.size > 0) {
    const { data, error } = await db
      .from('blog_posts')
      .select('*')
      .in('id', [...postIds])
      .eq('status', 'published')
    if (error != null) throw new Error(`[landing refs] posts: ${error.message}`)
    for (const row of data ?? []) {
      const post = toBlogPost(row)
      if (post != null) posts[row.id] = toBlogPostSummary(post)
    }
  }

  const hasForm = page.sections.some(s => FORM_SECTION_TYPES.includes(s.type))
  const seasonCalendar = hasForm || page.sections.some(s => s.type === 'where_when')
    ? await loadSeasonCalendar(db, page.hubSlug)
    : null
  const species = hasForm ? await formSpecies(db, page, seasonCalendar) : []

  const refs: LandingRefs = { guides, offers, testimonial, waters, posts, species, seasonCalendar }
  return { ...page, refs }
}

// ─── FA-7.09: a page as a card on /trips, and the guides the visible pages show ─────────────────

/** A visible page as one card on a listing (/trips): its title, description and first hero photo, all from the panel. */
export type LandingPageCard = {
  hubSlug: string
  slug: string
  title: string
  description: string | null
  photo: LandingPhoto | null
  /** From the page's visible trip cards (`tripCardsSummary`): their species, once each, and lowest price. */
  species: string[]
  price: TripCardsPrice | null
}

/**
 * The card for the page at /<hubSlug>/<slug>, or null when it is hidden or missing — the card is not
 * drawn then (FA-7.09). Title = the page's h1, description = its hero description, photo = the first
 * hero_gallery item; species and price from the page's visible trip cards (`tripCardsSummary`). Throws on
 * a failed read (the listing catches it and shows no card).
 */
export async function getLandingPageCard(hubSlug: string, slug: string): Promise<LandingPageCard | null> {
  if (!isPageAddress(hubSlug, slug)) return null
  return unstable_cache(
    async (): Promise<LandingPageCard | null> => {
      const db = createPublicClient()
      const { data, error } = await db
        .from('landing_pages')
        .select('id, hub_slug, slug, h1, hero_description, hero_gallery')
        .eq('hub_slug', hubSlug)
        .eq('slug', slug)
        .eq('visible', true)
        .maybeSingle()
      if (error != null) throw new Error(`[getLandingPageCard] ${error.message}`)
      if (data == null) return null
      const { data: sections, error: sectionsError } = await db
        .from('landing_sections')
        .select('items')
        .eq('page_id', data.id)
        .eq('type', 'trip_cards')
        .eq('visible', true)
        .order('position')
      if (sectionsError != null) throw new Error(`[getLandingPageCard] ${sectionsError.message}`)
      const { species, price } = tripCardsSummary((sections ?? []).map(s => s.items))
      const description = data.hero_description?.trim() ?? ''
      return {
        hubSlug: data.hub_slug,
        slug: data.slug,
        title: data.h1,
        description: description === '' ? null : description,
        photo: parseLandingPhotos(data.hero_gallery, env.NEXT_PUBLIC_SUPABASE_URL, `page ${hubSlug}/${slug} card`)[0] ?? null,
        species,
        price,
      }
    },
    ['landing-page-card-v2', hubSlug, slug],
    { revalidate: 300, tags: [CACHE_TAG_LANDING] },
  )()
}

/** A visible page a guide appears on — for the guide's profile. */
export type GuideLandingPage = { hubSlug: string; slug: string; title: string }

/**
 * For every guide a visible page points at, the visible pages that show them (FA-7.09, tj
 * 2026-12-14): such a guide counts as "has an offer" for the profile's noindex rule and the sitemap.
 * A guide counts when a visible section of a visible page names them (`guide_id` anywhere in its
 * items, as the page itself resolves them), or a water of that page names them and the page has a
 * visible "Your guides" section (where the waters are drawn). Keys are lower-case guide ids; pages
 * in hub/slug order. Throws on a failed read.
 */
export async function getGuideLandingPages(): Promise<Record<string, GuideLandingPage[]>> {
  return unstable_cache(
    async (): Promise<Record<string, GuideLandingPage[]>> => {
      const db = createPublicClient()
      const { data: pages, error } = await db
        .from('landing_pages')
        .select('id, hub_slug, slug, h1')
        .eq('visible', true)
        .order('hub_slug')
        .order('slug')
      if (error != null) throw new Error(`[getGuideLandingPages] ${error.message}`)
      const live = (pages ?? []).filter(p => getHubForSlug(p.hub_slug) != null)
      if (live.length === 0) return {}

      const pageIds = live.map(p => p.id)
      const [sectionsRes, watersRes] = await Promise.all([
        db.from('landing_sections').select('page_id, type, items').in('page_id', pageIds).eq('visible', true),
        db.from('map_water_pages').select('page_id, map_waters(guide_ids)').in('page_id', pageIds),
      ])
      if (sectionsRes.error != null) throw new Error(`[getGuideLandingPages] sections: ${sectionsRes.error.message}`)
      if (watersRes.error != null) throw new Error(`[getGuideLandingPages] waters: ${watersRes.error.message}`)

      const guidesByPage = new Map<string, Set<string>>(pageIds.map(id => [id, new Set<string>()]))
      const withPortraits = new Set<string>()
      for (const s of sectionsRes.data ?? []) {
        if (s.type === 'guide_portraits') withPortraits.add(s.page_id)
        referencedIds(s.items).guideIds.forEach(id => guidesByPage.get(s.page_id)?.add(id))
      }
      for (const link of watersRes.data ?? []) {
        if (!withPortraits.has(link.page_id)) continue
        for (const id of link.map_waters?.guide_ids ?? []) guidesByPage.get(link.page_id)?.add(id.toLowerCase())
      }

      const out: Record<string, GuideLandingPage[]> = {}
      for (const page of live) {
        for (const guideId of guidesByPage.get(page.id) ?? []) {
          (out[guideId] ??= []).push({ hubSlug: page.hub_slug, slug: page.slug, title: page.h1 })
        }
      }
      return out
    },
    ['landing-guide-pages'],
    { revalidate: 300, tags: [CACHE_TAG_LANDING] },
  )()
}
