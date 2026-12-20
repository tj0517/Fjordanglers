/**
 * Data layer of the CMS page of an offer (FA-7.13): the page built from sections at
 * /experiences/<slug> when the switch is on "new", its admin preview, and the panel's view of it.
 *
 * Lane B's own module (docs/tasks/_cms-tory.md): the page itself is read through FA-7.11's
 * `getExperienceLandingPage` / `…Preview` (landing-queries.ts); the offer through `getExperienceV2`
 * (queries.ts) — the same read, the same effective price rows and the same caches as the v2 page and
 * the hub cards — plus the few columns v2 does not read (v1's legacy price, the guides' city).
 * What the page shows of the offer is filled in by `pageWithOffer` (lib/landing/experience-cms) at
 * render; nothing of the offer is ever copied into `landing_sections`.
 *
 * Public reads use the anon key with no cookies (the route stays ISR); the admin reads call
 * requireAdmin() first and use the service role. A failed read of the offer throws, like the page
 * read: a page drawn from half its data must not be cached.
 */
import { unstable_cache } from 'next/cache'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createServiceClient } from './server'
import { CACHE_TAG_EXPERIENCES, getExperienceV2, rendersAsV2, type ExperienceV2 } from './queries'
import { getExperienceLandingPage, getExperienceLandingPagePreview } from './landing-queries'
import { env } from './env'
import { requireAdmin, requireStaff } from './auth/guards'
import type { PreviewGrant } from './cms/preview-link'
import { guideFirstName } from './shared/guide-first-name'
import { landingPageFromRows, type LandingPage } from './shared/landing/page'
import { cmsGoLiveProblems, hasUsableInquiryForm, pageWithOffer, type CmsOffer } from './shared/landing/experience-cms'

/** queries.ts's tag for guide rows (not exported there); a guide's save expires it. */
const CACHE_TAG_GUIDES = 'guides'

function createPublicClient() {
  return createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

type OfferExtras = {
  pageVersion: number
  v1PriceFrom: number
  v1PriceType: string
  guides: CmsOffer['guides']
}

type RawGuideRow = {
  role: string
  status: string
  show_on_page: boolean
  sort_order: number
  guide: { id: string; full_name: string; city: string | null; avatar_url: string | null; status: string; is_hidden: boolean } | null
}

/** The guides an offer's page shows, in their order. */
export async function offerShownGuides(db: SupabaseClient<Database>, offerId: string): Promise<CmsOffer['guides']> {
  const guidesResult = await db.from('experience_guides')
    .select('role, status, show_on_page, sort_order, guide:guides!guide_id ( id, full_name, city, avatar_url, status, is_hidden )')
    .eq('experience_id', offerId)
  if (guidesResult.error != null) throw new Error(`[landing-experience] guides: ${guidesResult.error.message}`)

  // The v2 page's rule for "shown" (active row, show_on_page) and the landing pages' rule for a
  // guide that may appear at all (active, not hidden) — both apply.
  const rows = (guidesResult.data ?? []) as unknown as RawGuideRow[]
  return rows
    .filter(r => r.status === 'active' && r.show_on_page && r.guide != null && r.guide.status === 'active' && !r.guide.is_hidden)
    .sort((a, b) => a.sort_order - b.sort_order)
    .flatMap(r => {
      const g = r.guide
      if (g == null) return []
      const city = g.city?.trim() ?? ''
      return [{ id: g.id, firstName: guideFirstName(g.full_name), base: city === '' ? null : city, photo: g.avatar_url, isPrimary: r.role === 'primary' }]
    })
}

/** v1's price columns and the shown guides with their city — what `getExperienceV2` does not read. */
async function offerExtras(db: SupabaseClient<Database>, offerId: string): Promise<OfferExtras | null> {
  const [pageResult, guides] = await Promise.all([
    db.from('experience_pages').select('page_version, price_from, price_type').eq('id', offerId).eq('status', 'active').maybeSingle(),
    offerShownGuides(db, offerId),
  ])
  if (pageResult.error != null) throw new Error(`[landing-experience] offer: ${pageResult.error.message}`)
  if (pageResult.data == null) return null
  return {
    pageVersion: pageResult.data.page_version,
    v1PriceFrom: Number(pageResult.data.price_from),
    v1PriceType: pageResult.data.price_type,
    guides,
  }
}

function cmsOffer(v2: ExperienceV2, extras: OfferExtras): CmsOffer {
  return {
    id: v2.id,
    slug: v2.slug,
    name: v2.experienceName,
    country: v2.country,
    rendersAsV2: rendersAsV2(extras.pageVersion),
    offerMode: v2.offerMode,
    prices: v2.prices,
    feePct: v2.feePct,
    currency: v2.currency,
    priceFromCents: v2.priceFromCents,
    priceToCents: v2.priceToCents,
    v1PriceFrom: extras.v1PriceFrom,
    v1PriceType: extras.v1PriceType,
    minDays: v2.minDays,
    maxDays: v2.maxDays,
    maxAnglersPerGuide: v2.maxAnglersPerGuide,
    responseSlaHours: v2.responseSlaHours,
    guides: extras.guides,
  }
}

/** An active offer as the CMS page needs it, or null when the slug names no active offer. */
async function getCmsOffer(slug: string): Promise<{ offer: CmsOffer; v2: ExperienceV2 } | null> {
  const v2 = await getExperienceV2(slug)
  if (v2 == null) return null
  const extras = await unstable_cache(
    async () => offerExtras(createPublicClient(), v2.id),
    ['landing-experience-offer', v2.id],
    { revalidate: 300, tags: [CACHE_TAG_EXPERIENCES, CACHE_TAG_GUIDES] },
  )()
  if (extras == null) return null
  return { offer: cmsOffer(v2, extras), v2 }
}

export type ExperienceCmsPage = {
  /** The page with the offer's price, guides and price rows filled in (never stored). */
  page: LandingPage
  offer: CmsOffer
  /** The v2 read of the offer — what the offer's JSON-LD is built from. */
  v2: ExperienceV2
}

/**
 * The live CMS page of the active offer at `slug` (`experienceId` = its id, from the routing read), or
 * null when the offer has none, it is hidden, or the offer is not active.
 */
export async function getExperienceCmsPage(slug: string, experienceId: string): Promise<ExperienceCmsPage | null> {
  const page = await getExperienceLandingPage(experienceId)
  if (page == null) return null
  const read = await getCmsOffer(slug)
  if (read == null || read.offer.id !== page.experienceId) return null
  return { page: pageWithOffer(page, read.offer), offer: read.offer, v2: read.v2 }
}

/** Preview: the offer's CMS page, hidden or live, every section. The page read checks the caller: an admin or a preview link for it. */
export async function getExperienceCmsPagePreview(slug: string, experienceId: string, grant?: PreviewGrant): Promise<ExperienceCmsPage | null> {
  const page = await getExperienceLandingPagePreview(experienceId, grant)
  if (page == null) return null
  const read = await getCmsOffer(slug)
  if (read == null || read.offer.id !== page.experienceId) return null
  return { page: pageWithOffer(page, read.offer), offer: read.offer, v2: read.v2 }
}

/**
 * A page under a hub with the offer it is linked to (FA-A.31): the offer's price rows filled in, its form
 * rules and structured data. Null when the page has no offer or the offer is not active. The caller has
 * read the page already, as the public or through a checked preview.
 */
export async function getLinkedPageOffer(page: LandingPage): Promise<ExperienceCmsPage | null> {
  if (page.experienceId == null || page.experienceSlug == null) return null
  const read = await getCmsOffer(page.experienceSlug)
  if (read == null || read.offer.id !== page.experienceId) return null
  return { page: pageWithOffer(page, read.offer), offer: read.offer, v2: read.v2 }
}

// ─── The panel ───────────────────────────────────────────────────────────────

/** none = no CMS page; hidden = there is one, the old page is on the site; live = the CMS page is. */
export type ExperienceCmsState = 'none' | 'hidden' | 'live'

export type ExperienceCmsAdmin = {
  offer: { id: string; slug: string; name: string; status: string }
  page: { id: string; visible: boolean } | null
  /** Why the switch to "new" would be refused now; empty = it would go through. */
  problems: string[]
  /** FA-A.31: the public page under a hub that the offer's address leads to; the switch is refused meanwhile. */
  redirectsTo: OfferRedirect | null
}

export type OfferRedirect = { id: string; path: string }

/** Where /experiences/<slug> of this offer redirects now, by the proxy's own rule (`getOfferRedirect`): its public page under a hub, while the offer is active. */
export async function offerRedirectTarget(db: SupabaseClient<Database>, experienceId: string): Promise<OfferRedirect | null> {
  const { data, error } = await db
    .from('landing_pages').select('id, hub_slug, slug, experience_pages!inner(status)')
    .eq('kind', 'page').eq('experience_id', experienceId).eq('visible', true).eq('experience_pages.status', 'active')
    .maybeSingle()
  if (error != null) throw new Error(`[offerRedirectTarget] ${error.message}`)
  return data == null ? null : { id: data.id, path: `/${data.hub_slug}/${data.slug}` }
}

/** The CMS state of every offer that has a page, by offer id (absent = none). requireAdmin() first. */
export async function getExperienceCmsStates(): Promise<Record<string, Exclude<ExperienceCmsState, 'none'>>> {
  await requireAdmin()
  const { data, error } = await createServiceClient()
    .from('landing_pages').select('experience_id, visible').eq('kind', 'experience')
  if (error != null) throw new Error(`[getExperienceCmsStates] ${error.message}`)
  const out: Record<string, Exclude<ExperienceCmsState, 'none'>> = {}
  for (const row of data ?? []) if (row.experience_id != null) out[row.experience_id] = row.visible ? 'live' : 'hidden'
  return out
}

/**
 * What the switch decides on, read now with the service role: the offer, its page and that page's
 * sections. Shared by the panel and the switch action, so the panel shows exactly the reasons the
 * action would give. Null when the offer does not exist. No auth here — every caller checks
 * first.
 */
export async function readExperienceCmsState(db: SupabaseClient<Database>, experienceId: string): Promise<ExperienceCmsAdmin | null> {
  const { data: offer, error } = await db
    .from('experience_pages').select('id, slug, experience_name, status').eq('id', experienceId).maybeSingle()
  if (error != null) throw new Error(`[readExperienceCmsState] offer: ${error.message}`)
  if (offer == null) return null

  const { data: page, error: pageError } = await db
    .from('landing_pages').select('*').eq('kind', 'experience').eq('experience_id', experienceId).maybeSingle()
  if (pageError != null) throw new Error(`[readExperienceCmsState] page: ${pageError.message}`)

  let problems: string[] = []
  if (page != null) {
    const { data: sections, error: sectionsError } = await db
      .from('landing_sections_resolved').select('*').eq('page_id', page.id).order('position')
    if (sectionsError != null) throw new Error(`[readExperienceCmsState] sections: ${sectionsError.message}`)
    const parsed = landingPageFromRows(page, sections ?? [], env.NEXT_PUBLIC_SUPABASE_URL, offer.slug)
    problems = cmsGoLiveProblems({ offerStatus: offer.status, h1: parsed.h1, sections: parsed.sections })
  }
  return {
    offer: { id: offer.id, slug: offer.slug, name: offer.experience_name, status: offer.status },
    page: page == null ? null : { id: page.id, visible: page.visible },
    problems,
    redirectsTo: await offerRedirectTarget(db, experienceId),
  }
}

/** The panels' view of an offer's CMS page: staff switch the version too (FA-A.30). requireStaff() first. */
export async function getExperienceCmsAdmin(experienceId: string): Promise<ExperienceCmsAdmin | null> {
  await requireStaff()
  return readExperienceCmsState(createServiceClient(), experienceId)
}

// ─── The form of a live offer page (tj 2026-12-16) ────────────────────────────

/** The refusal shown when a change would take the inquiry form off a live offer page. */
export const LIVE_OFFER_FORM_REFUSAL =
  'This is the inquiry form of an offer’s page that visitors see now. Hide the page (or switch the offer back to the old page) first, then hide or delete the form.'

/**
 * Would hiding or deleting this section leave a LIVE offer page without a visible, valid
 * inquiry form? True only when the section is such a form and no other one remains. An offer page is
 * kind `experience`, or kind `page` linked to an offer (FA-A.31); hidden ones and all others are never
 * refused (false). The caller has already
 * checked who is asking; the read uses the service client. 'error' = the state could not be read.
 */
export async function liveOfferFormLoss(pageId: string, sectionId: string): Promise<boolean | 'error'> {
  const db = createServiceClient()
  const { data: page, error } = await db.from('landing_pages').select('*').eq('id', pageId).maybeSingle()
  if (error != null) {
    console.error('[liveOfferFormLoss page]', error.message)
    return 'error'
  }
  if (page == null || page.experience_id == null || !page.visible) return false
  const { data: rows, error: sectionsError } = await db
    .from('landing_sections_resolved').select('*').eq('page_id', pageId).order('position')
  if (sectionsError != null) {
    console.error('[liveOfferFormLoss sections]', sectionsError.message)
    return 'error'
  }
  const { sections } = landingPageFromRows(page, rows ?? [], env.NEXT_PUBLIC_SUPABASE_URL)
  const target = sections.filter(s => s.id === sectionId)
  return hasUsableInquiryForm(target) && !hasUsableInquiryForm(sections.filter(s => s.id !== sectionId))
}
