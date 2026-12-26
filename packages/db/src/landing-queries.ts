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
 * FA-7.11: sections are read from the `landing_sections_resolved` view, never from the table: a
 * section that points at a shared section comes back with that section's content, so every read
 * here — page, cards, guide profiles, form species, inquiry target — sees it as the page's own.
 * The reads by address (/<hub>/<slug>) return `kind = 'page'` only; hub and experience pages have
 * their own reads (by hub, by offer) below, and no route uses them yet.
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
import { env } from './env'
import { authorizePreview, type PreviewGrant } from './cms/preview-link'
import { getHubCountries, getHubForSlug } from './shared/destinations'
import {
  guideNamesOnPage,
  landingPageFromRows,
  landingPageAddressOf,
  landingPagePath,
  type LandingGuideRef,
  type LandingPageKind,
  type LandingOfferRef,
  type LandingPage,
  type LandingRefs,
} from './shared/landing/page'
import { hubSeasonCalendarSchema, referencedIds, type HubSeasonCalendar } from './shared/landing/section-types'
import { FORM_SECTION_TYPES, mergeSpecies, speciesNamesOf } from './shared/landing/form-species'
import type { NoOfferFormType } from './shared/landing/form-rules'
import { toBlogPost, toBlogPostSummary, type BlogPostSummary } from './shared/blog/post'
import { guideFirstName } from './shared/guide-first-name'
import { CACHE_TAG_LANDING } from './shared/landing/cache'
import { loadPageWaters } from './map-waters'
import { parseLandingPhotos, type LandingPhoto } from './shared/landing/photo'
import { tripCardsSummary, type TripCardsPrice } from './shared/landing/trip-cards-summary'
import { CACHE_TAG_BLOG, CACHE_TAG_EXPERIENCES } from './queries'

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
        .select('*, experience_pages(slug)')
        .eq('kind', 'page')
        .eq('hub_slug', hubSlug)
        .eq('slug', slug)
        .eq('visible', true)
        .maybeSingle()
      if (error != null) throw new Error(`[getLandingPage] ${error.message}`)
      if (page == null) return null
      return pageWithSections(db, page, page.experience_pages?.slug ?? null, { hiddenSections: false, label: 'getLandingPage' })
    },
    ['landing-page', hubSlug, slug],
    // FA-A.31: and the offers' tag — a linked page is readable only while its offer is active.
    // FA-7.07: the blog tag too — a journal card must go when its article is unpublished.
    { revalidate: 300, tags: [CACHE_TAG_LANDING, CACHE_TAG_BLOG, CACHE_TAG_EXPERIENCES] },
  )()
}

export type VisibleLandingPage = { hubSlug: string; slug: string; updatedAt: string }

/**
 * Every visible page at /<hub>/<slug> (kind `page`) under a hub on the site — for the sitemap and
 * prerendering. Hub and experience pages are not listed (FA-7.11: no route draws them yet). Throws on
 * a failed read.
 */
export async function getVisibleLandingPages(): Promise<VisibleLandingPage[]> {
  return unstable_cache(
    async (): Promise<VisibleLandingPage[]> => {
      const { data, error } = await createPublicClient()
        .from('landing_pages')
        .select('hub_slug, slug, updated_at')
        .eq('kind', 'page')
        .eq('visible', true)
        .order('hub_slug')
        .order('slug')
      if (error != null) throw new Error(`[getVisibleLandingPages] ${error.message}`)
      return (data ?? []).flatMap(p =>
        p.slug != null && getHubForSlug(p.hub_slug) != null ? [{ hubSlug: p.hub_slug, slug: p.slug, updatedAt: p.updated_at }] : [],
      )
    },
    ['landing-visible-pages'],
    { revalidate: 300, tags: [CACHE_TAG_LANDING, CACHE_TAG_EXPERIENCES] },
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
 * ones included (each keeps its `visible` flag). `authorizePreview` first — requireAdmin(), which throws
 * for anyone else, or a preview link from the panel, which opens its own page only — then the service
 * role, because RLS hides exactly what a preview must show. Never cached.
 */
export async function getLandingPagePreview(hubSlug: string, slug: string, grant?: PreviewGrant): Promise<LandingPage | null> {
  const allows = await authorizePreview(grant)
  if (!isPageAddress(hubSlug, slug)) return null

  const db = createServiceClient()
  const { data: page, error } = await db
    .from('landing_pages')
    .select('*, experience_pages(slug)')
    .eq('kind', 'page')
    .eq('hub_slug', hubSlug)
    .eq('slug', slug)
    .maybeSingle()
  if (error != null) throw new Error(`[getLandingPagePreview] ${error.message}`)
  if (page == null || !allows(page.id)) return null
  return pageWithSections(db, page, page.experience_pages?.slug ?? null, { hiddenSections: true, label: 'getLandingPagePreview' })
}

type PageRow = Database['public']['Tables']['landing_pages']['Row']

/**
 * A page row with its sections from the resolved view (FA-7.11) and what they point at. The public
 * read takes visible sections only; the preview every section, each with its `visible` flag.
 */
async function pageWithSections(
  db: SupabaseClient<Database>,
  page: PageRow,
  experienceSlug: string | null,
  opts: { hiddenSections: boolean; label: string },
): Promise<LandingPage> {
  let query = db.from('landing_sections_resolved').select('*').eq('page_id', page.id)
  if (!opts.hiddenSections) query = query.eq('visible', true)
  const { data: sections, error } = await query.order('position')
  if (error != null) throw new Error(`[${opts.label}] sections: ${error.message}`)
  return withRefs(db, landingPageFromRows(page, sections ?? [], env.NEXT_PUBLIC_SUPABASE_URL, experienceSlug))
}

// ─── FA-7.11: pages by kind — an offer's page and a hub's page, public and preview ────────────────
// No route uses them yet: FA-7.13 draws /experiences/<slug> from the first two, FA-7.14 /<hub> from
// the last two. Same rules as the reads by address above: the public read is anon, cached, visible
// rows only; the preview is `authorizePreview` + the service role, hidden rows included, never cached.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function experiencePage(db: SupabaseClient<Database>, experienceId: string, visibleOnly: boolean, label: string): Promise<LandingPage | null> {
  let query = db.from('landing_pages').select('*, experience_pages(slug)').eq('kind', 'experience').eq('experience_id', experienceId)
  if (visibleOnly) query = query.eq('visible', true)
  const { data: page, error } = await query.maybeSingle()
  if (error != null) throw new Error(`[${label}] ${error.message}`)
  if (page == null) return null
  return pageWithSections(db, page, page.experience_pages?.slug ?? null, { hiddenSections: !visibleOnly, label })
}

async function hubPage(db: SupabaseClient<Database>, hubSlug: string, visibleOnly: boolean, label: string): Promise<LandingPage | null> {
  let query = db.from('landing_pages').select('*').eq('kind', 'hub').eq('hub_slug', hubSlug)
  if (visibleOnly) query = query.eq('visible', true)
  const { data: page, error } = await query.maybeSingle()
  if (error != null) throw new Error(`[${label}] ${error.message}`)
  if (page == null) return null
  return pageWithSections(db, page, null, { hiddenSections: !visibleOnly, label })
}

/** The visible CMS page of an offer (`experience_pages.id`), or null when it has none or it is hidden. */
export async function getExperienceLandingPage(experienceId: string): Promise<LandingPage | null> {
  if (!UUID.test(experienceId)) return null
  return unstable_cache(
    async () => experiencePage(createPublicClient(), experienceId, true, 'getExperienceLandingPage'),
    ['landing-experience-page', experienceId.toLowerCase()],
    { revalidate: 300, tags: [CACHE_TAG_LANDING, CACHE_TAG_BLOG] },
  )()
}

/** Admin preview of an offer's CMS page, hidden or not, with every section. An admin or a preview link for this page. */
export async function getExperienceLandingPagePreview(experienceId: string, grant?: PreviewGrant): Promise<LandingPage | null> {
  const allows = await authorizePreview(grant)
  if (!UUID.test(experienceId)) return null
  const page = await experiencePage(createServiceClient(), experienceId, false, 'getExperienceLandingPagePreview')
  return page != null && allows(page.id) ? page : null
}

/** The visible page of a hub on the site (kind `hub`, at most one per hub), or null. */
export async function getHubLandingPage(hubSlug: string): Promise<LandingPage | null> {
  if (getHubForSlug(hubSlug) == null) return null
  return unstable_cache(
    async () => hubPage(createPublicClient(), hubSlug, true, 'getHubLandingPage'),
    ['landing-hub-page', hubSlug],
    { revalidate: 300, tags: [CACHE_TAG_LANDING, CACHE_TAG_BLOG] },
  )()
}

/** Admin preview of a hub's page, hidden or not, with every section. An admin or a preview link for this page. */
export async function getHubLandingPagePreview(hubSlug: string, grant?: PreviewGrant): Promise<LandingPage | null> {
  const allows = await authorizePreview(grant)
  if (getHubForSlug(hubSlug) == null) return null
  const page = await hubPage(createServiceClient(), hubSlug, false, 'getHubLandingPagePreview')
  return page != null && allows(page.id) ? page : null
}

/** What an inquiry filed from a page's "Plan your trip" or "Get my suggestion" form, with no offer, is about. */
export type LandingInquiryTarget = {
  /** The page's H1 — the trip title in the e-mails and the AI context ("Multi-day fishing trips in Iceland"). */
  title: string
  /** `trip_country` in the column's format (a country name, e.g. "Iceland"): the hub's one country; null for a hub of several. */
  country: string | null
  /** FA-A.31: the offer the page is linked to (`experience_pages.id`), whatever the request says; null for a page with none. */
  experienceId: string | null
}

/** The page at an inquiry's `page_slug`: `iceland`, `iceland/multi-day` or `experiences/<offer slug>`, visible or not. */
async function pageAtAddress(db: SupabaseClient<Database>, pageSlug: string) {
  const [first = '', second, ...rest] = pageSlug.split('/')
  if (rest.length > 0) return null
  const pages = () => db.from('landing_pages').select('id, h1, hub_slug, experience_id, visible')
  let read
  if (second == null) {
    if (getHubForSlug(first) == null) return null
    read = pages().eq('kind', 'hub').eq('hub_slug', first)
  } else if (first === 'experiences') {
    const offer = await db.from('experience_pages').select('id').eq('slug', second).maybeSingle()
    if (offer.error != null) throw new Error(`[pageAtAddress] offer: ${offer.error.message}`)
    if (offer.data == null) return null
    read = pages().eq('kind', 'experience').eq('experience_id', offer.data.id)
  } else {
    if (!isPageAddress(first, second)) return null
    read = pages().eq('kind', 'page').eq('hub_slug', first).eq('slug', second)
  }
  const { data, error } = await read.maybeSingle()
  if (error != null) throw new Error(`[pageAtAddress] ${error.message}`)
  return data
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
 * FA-A.33: a country's page (`new-zealand`) and an offer's page (`experiences/<slug>`) count the same.
 * An offer's page returns its offer, which the route then requires to be active.
 *
 * The country comes from the page's hub, never from the request (the rule of route.ts for offers).
 * Null when the slug names no such page; throws on a failed read (the route answers 500).
 */
export async function getLandingInquiryTarget(db: SupabaseClient<Database>, pageSlug: string, formType: NoOfferFormType): Promise<LandingInquiryTarget | null> {
  const page = await pageAtAddress(db, pageSlug)
  if (page?.visible !== true) return null

  const { data: forms, error: formError } = await db
    .from('landing_sections_resolved')
    .select('id')
    .eq('page_id', page.id)
    .eq('type', formType)
    .eq('visible', true)
    .limit(1)
  if (formError != null) throw new Error(`[getLandingInquiryTarget] sections: ${formError.message}`)
  if ((forms ?? []).length === 0) return null

  const hub = getHubForSlug(page.hub_slug)
  const countries = hub == null ? [] : getHubCountries(hub)
  return { title: page.h1, country: countries.length === 1 ? countries[0]! : null, experienceId: page.experience_id }
}

/** FA-A.31: the offer a page is linked to, for an inquiry sent from that page; null when it is not active. */
export async function getActiveOfferOfPage(db: SupabaseClient<Database>, experienceId: string) {
  const { data, error } = await db
    .from('experience_pages').select('id, guide_id, experience_name, country, page_version')
    .eq('id', experienceId).eq('status', 'active').maybeSingle()
  if (error != null) throw new Error(`[getActiveOfferOfPage] ${error.message}`)
  return data
}

/**
 * FA-A.31: is `pageSlug` (`patagonia/trout-week`) the public page linked to this offer? Then an inquiry
 * for the offer keeps it as the page it came from; any other value is the request's word only.
 */
export async function isPublicPageOfOffer(db: SupabaseClient<Database>, pageSlug: string, experienceId: string): Promise<boolean> {
  const [hubSlug, slug, ...rest] = pageSlug.split('/')
  if (hubSlug == null || slug == null || rest.length > 0 || !isPageAddress(hubSlug, slug)) return false
  const { data, error } = await db
    .from('landing_pages').select('id')
    .eq('kind', 'page').eq('hub_slug', hubSlug).eq('slug', slug).eq('experience_id', experienceId).eq('visible', true)
    .maybeSingle()
  if (error != null) throw new Error(`[isPublicPageOfOffer] ${error.message}`)
  return data != null
}

/**
 * FA-7.18 — the heading (`h1`) of the landing page an inquiry came from, by the inquiry's `page_slug`
 * ("iceland/multi-day"), for the e-mail agent of an inquiry with no offer. Visible or not: the page
 * may have been hidden after the inquiry came in, and its title is still what the client saw. Null
 * when the slug names no page. A failed read throws; the caller decides what a missing title costs.
 */
export async function getLandingPageTitle(db: SupabaseClient<Database>, pageSlug: string): Promise<string | null> {
  return (await pageAtAddress(db, pageSlug))?.h1 ?? null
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
 * The page's season calendar (tj 2026-12-13, `hub_season_calendars`; FA-7.11): the one the page chose
 * (`season_calendar_id`, always one of its own hub's — key landing_pages_season_calendar_fkey), else
 * the hub's default. Read with the page's own client (the table is public: anon and the preview's
 * service role see the same rows). Null when there is none. A row that fails the schema is logged
 * and treated as none — one bad save in the panel must not take the hub's pages down; a failed read
 * throws, like the page read itself.
 */
async function loadSeasonCalendar(db: SupabaseClient<Database>, page: Pick<LandingPage, 'hubSlug' | 'seasonCalendarId'>): Promise<HubSeasonCalendar | null> {
  const query = db.from('hub_season_calendars').select('months, species').eq('hub_slug', page.hubSlug)
  const { data, error } = await (page.seasonCalendarId != null ? query.eq('id', page.seasonCalendarId) : query.eq('is_default', true)).maybeSingle()
  if (error != null) throw new Error(`[landing refs] season calendar: ${error.message}`)
  if (data == null) return null
  const parsed = hubSeasonCalendarSchema.safeParse(data)
  if (!parsed.success) {
    console.error(`[landing] ${page.hubSlug}: season calendar skipped — ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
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
    .from('landing_sections_resolved')
    .select('items, position, landing_pages!inner(slug, hub_slug)')
    .eq('type', 'species_cards')
    .eq('visible', true)
    .eq('landing_pages.hub_slug', page.hubSlug)
  if (error != null) throw new Error(`[landing refs] species: ${error.message}`)
  const rows = [...(data ?? [])].sort((a, b) =>
    (a.landing_pages.slug ?? '').localeCompare(b.landing_pages.slug ?? '') || (a.position ?? 0) - (b.position ?? 0))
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
    const ownNames = guideNamesOnPage(page.sections)
    for (const id of guideIds) {
      const g = byId.get(id)
      if (g == null) continue
      const city = g.city?.trim() ?? ''
      guides[id] = { id, firstName: ownNames.get(id) ?? guideFirstName(g.full_name), base: city === '' ? null : city, photo: g.avatar_url }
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
    ? await loadSeasonCalendar(db, page)
    : null
  const species = hasForm ? await formSpecies(db, page, seasonCalendar) : []

  const refs: LandingRefs = { guides, offers, testimonial, waters, posts, species, seasonCalendar }
  return { ...page, refs }
}

// ─── FA-7.09: a page as a card on /trips, and the guides the visible pages show ─────────────────

/** A visible page as one card on a listing (/trips): its title, description and first hero photo, all from the panel. */
export type LandingPageCard = {
  hubSlug: string
  /** `null` for a hub page (kind 'hub') at /<hubSlug>; non-null for /<hubSlug>/<slug>. */
  slug: string | null
  title: string
  description: string | null
  photo: LandingPhoto | null
  /** From the page's visible trip cards (`tripCardsSummary`): their species, once each, and lowest price. */
  species: string[]
  price: TripCardsPrice | null
  /** FA-7.24: when true the page is shown as one region card and map area on /trips. */
  showOnTripsMap: boolean
}

/**
 * The card for the page at /<hubSlug>/<slug> (kind 'page') or /<hubSlug> (kind 'hub', slug null),
 * or null when it is hidden or missing (FA-7.09/FA-7.24). Title = the page's h1, description = its
 * hero description, photo = the first hero_gallery item; species and price from the page's visible
 * trip cards (`tripCardsSummary`). Throws on a failed read.
 */
export async function getLandingPageCard(hubSlug: string, slug: string | null): Promise<LandingPageCard | null> {
  if (slug === null) {
    if (getHubForSlug(hubSlug) == null) return null
  } else {
    if (!isPageAddress(hubSlug, slug)) return null
  }
  const cacheKey = slug == null ? `hub-${hubSlug}` : slug
  return unstable_cache(
    async (): Promise<LandingPageCard | null> => {
      const db = createPublicClient()
      let query = db
        .from('landing_pages')
        .select('id, hub_slug, slug, h1, hero_description, hero_gallery, show_on_trips_map')
        .eq('hub_slug', hubSlug)
        .eq('visible', true)
      if (slug === null) {
        query = query.eq('kind', 'hub').is('slug', null)
      } else {
        query = query.eq('kind', 'page').eq('slug', slug)
      }
      const { data, error } = await query.maybeSingle()
      if (error != null) throw new Error(`[getLandingPageCard] ${error.message}`)
      if (data == null) return null
      const { data: sections, error: sectionsError } = await db
        .from('landing_sections_resolved')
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
        photo: parseLandingPhotos(data.hero_gallery, env.NEXT_PUBLIC_SUPABASE_URL, `page ${hubSlug}/${slug ?? ''} card`)[0] ?? null,
        species,
        price,
        showOnTripsMap: data.show_on_trips_map,
      }
    },
    ['landing-page-card-v3', hubSlug, cacheKey],
    { revalidate: 300, tags: [CACHE_TAG_LANDING] },
  )()
}

/**
 * A visible page a guide appears on — for the guide's profile, which links it with `landingPagePath`
 * (FA-7.11: by kind; `kind` absent = a page at /<hub>/<slug>).
 */
export type GuideLandingPage = { kind?: LandingPageKind; hubSlug: string; slug: string | null; experienceSlug?: string | null; title: string }

/** A visible page with the guides its sections and waters name. */
export interface PageWithGuides {
  id: string
  page: GuideLandingPage
  /** Lower-case ids, as stored: a guide who is not on the site is still here. */
  guideIds: Set<string>
  /** An offer's page whose "Your guides" names nobody: that offer's guides are drawn (FA-A.33). */
  offerGuidesOf: string | null
  /** A page whose hub guides section names nobody: the guides of the hub's active offers are drawn. */
  hubGuidesOf: string | null
}

/** Every visible page whose address can be built, in hub/slug order. Throws on a failed read. */
export async function readPagesWithGuides(db: SupabaseClient<Database>): Promise<PageWithGuides[]> {
  const { data: pages, error } = await db
    .from('landing_pages')
    .select('id, kind, hub_slug, slug, experience_id, h1, experience_pages(slug)')
    .eq('visible', true)
    .order('hub_slug')
    .order('slug')
  if (error != null) throw new Error(`[readPagesWithGuides] ${error.message}`)
  // FA-7.11: every kind; a page whose address cannot be built is not listed.
  const live = (pages ?? []).flatMap(p => {
    if (getHubForSlug(p.hub_slug) == null) return []
    const page: GuideLandingPage = {
      kind: landingPageAddressOf(p).kind,
      hubSlug: p.hub_slug,
      slug: p.slug,
      experienceSlug: p.experience_pages?.slug ?? null,
      title: p.h1,
    }
    return landingPagePath(page) == null ? [] : [{ id: p.id, offerId: p.experience_id, page }]
  })
  if (live.length === 0) return []

  const pageIds = live.map(p => p.id)
  const [sectionsRes, watersRes] = await Promise.all([
    db.from('landing_sections_resolved').select('page_id, type, items').in('page_id', pageIds).eq('visible', true),
    db.from('map_water_pages').select('page_id, map_waters(guide_ids)').in('page_id', pageIds),
  ])
  if (sectionsRes.error != null) throw new Error(`[readPagesWithGuides] sections: ${sectionsRes.error.message}`)
  if (watersRes.error != null) throw new Error(`[readPagesWithGuides] waters: ${watersRes.error.message}`)

  const guidesByPage = new Map<string, Set<string>>(pageIds.map(id => [id, new Set<string>()]))
  const withPortraits = new Set<string>()
  const emptyPortraits = new Set<string>()
  const emptyHubGuides = new Set<string>()
  for (const s of sectionsRes.data ?? []) {
    const pageId = s.page_id
    if (pageId == null) continue
    const { guideIds } = referencedIds(s.items)
    if (s.type === 'guide_portraits') {
      withPortraits.add(pageId)
      if (guideIds.length === 0) emptyPortraits.add(pageId)
    }
    if (s.type === 'hub_guides' && guideIds.length === 0) emptyHubGuides.add(pageId)
    guideIds.forEach(id => guidesByPage.get(pageId)?.add(id))
  }
  for (const link of watersRes.data ?? []) {
    if (!withPortraits.has(link.page_id)) continue
    for (const id of link.map_waters?.guide_ids ?? []) guidesByPage.get(link.page_id)?.add(id.toLowerCase())
  }
  return live.map(({ id, offerId, page }) => ({
    id, page, guideIds: guidesByPage.get(id) ?? new Set(),
    // A page under a country draws only who is chosen on it, also when it is linked to an offer.
    offerGuidesOf: page.kind === 'experience' && emptyPortraits.has(id) ? offerId : null,
    hubGuidesOf: emptyHubGuides.has(id) ? page.hubSlug : null,
  }))
}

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
      const out: Record<string, GuideLandingPage[]> = {}
      for (const { page, guideIds } of await readPagesWithGuides(createPublicClient())) {
        for (const guideId of guideIds) (out[guideId] ??= []).push(page)
      }
      return out
    },
    ['landing-guide-pages'],
    { revalidate: 300, tags: [CACHE_TAG_LANDING] },
  )()
}
