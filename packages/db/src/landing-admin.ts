/**
 * Pages built from sections, for the admin panel (FA-7.02) — the reads behind /admin/pages.
 *
 * The public reads (landing-queries.ts) are cached and return visible content only; the panel needs
 * every page and every section as they are now, so these go through the service role, on the
 * server, and check the caller themselves (`requireStaff()` first) — the hubs-admin.ts shape.
 *
 * Import only in Server Components or Server Actions — never in Client Components.
 */
import { createServiceClient } from './server'
import { env } from './env'
import { requireStaff } from './auth/guards'
import { offerRedirectTarget, offerShownGuides, type OfferRedirect } from './landing-experience'
import { landingPageAddressOf, landingPageFromRows, landingPagePath, type LandingPage, type LandingPageKind } from './shared/landing/page'
import { referencedIds } from './shared/landing/section-types'
import { guideFirstName } from './shared/guide-first-name'

export type LandingPageListItem = {
  id: string
  /** FA-7.11: the list is grouped by kind. */
  kind: LandingPageKind
  hubSlug: string
  slug: string | null
  /** The public address (`landingPagePath`); null when it cannot be built. */
  path: string | null
  h1: string
  /** Where the new panel lists the page within its country (FA-A.30). */
  location: string | null
  visible: boolean
  /** An offer's page whose address now leads to the offer's public page under a hub (FA-A.31). */
  redirectsTo: OfferRedirect | null
  sectionCount: number
  /** The later of the page's and its sections' `updated_at`: a section edit is a change to the page. */
  lastChange: string
}

/** Every page, by hub and slug. */
export async function listLandingPagesForAdmin(): Promise<LandingPageListItem[]> {
  await requireStaff()
  const db = createServiceClient()

  const { data: pages, error } = await db
    .from('landing_pages')
    .select('id, kind, hub_slug, slug, experience_id, h1, location, visible, updated_at, experience_pages(slug, status)')
    .order('hub_slug')
    .order('slug')
  if (error != null) throw new Error(`[listLandingPagesForAdmin] ${error.message}`)

  // The resolved view: a shared section's edit is a change to every page that uses it (FA-7.11).
  const { data: sections, error: sectionsError } = await db.from('landing_sections_resolved').select('page_id, updated_at')
  if (sectionsError != null) throw new Error(`[listLandingPagesForAdmin] sections: ${sectionsError.message}`)

  const moved = new Map((pages ?? [])
    .filter(p => p.kind === 'page' && p.visible && p.experience_id != null && p.experience_pages?.status === 'active')
    .map(p => [p.experience_id, { id: p.id, path: `/${p.hub_slug}/${p.slug}` }]))

  return (pages ?? []).map(p => {
    const own = (sections ?? []).filter(s => s.page_id === p.id)
    const lastChange = own.reduce((latest, s) => (s.updated_at != null && s.updated_at > latest ? s.updated_at : latest), p.updated_at)
    const address = landingPageAddressOf(p)
    return {
      id: p.id,
      kind: address.kind,
      hubSlug: p.hub_slug,
      slug: p.slug,
      path: landingPagePath({ ...address, experienceSlug: p.experience_pages?.slug ?? null }),
      h1: p.h1,
      location: p.location,
      visible: p.visible,
      redirectsTo: address.kind === 'experience' ? moved.get(p.experience_id) ?? null : null,
      sectionCount: own.length,
      lastChange,
    }
  })
}

/** A page's location and the ones already used in its country, for the choice in its header (FA-A.30). */
export async function getPageLocationChoice(page: { id: string; hubSlug: string }): Promise<{ current: string | null; used: string[] }> {
  await requireStaff()
  const { data, error } = await createServiceClient().from('landing_pages').select('id, location').eq('hub_slug', page.hubSlug)
  if (error != null) throw new Error(`[getPageLocationChoice] ${error.message}`)
  const rows = data ?? []
  return {
    current: rows.find(r => r.id === page.id)?.location ?? null,
    used: [...new Set(rows.flatMap(r => r.location ?? []))].sort((a, b) => a.localeCompare(b, 'en')),
  }
}

export type AdminLandingPage = LandingPage & Pick<LandingPageListItem, 'redirectsTo'>

/** One page with all its sections (hidden ones included), or null for an unknown id. */
export async function getLandingPageForAdmin(id: string): Promise<AdminLandingPage | null> {
  await requireStaff()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const db = createServiceClient()

  const { data: page, error } = await db.from('landing_pages').select('*, experience_pages(slug)').eq('id', id).maybeSingle()
  if (error != null) throw new Error(`[getLandingPageForAdmin] ${error.message}`)
  if (page == null) return null

  // The resolved view (FA-7.11): a section that uses a shared section shows that content, with its
  // `sharedSectionId` set — the panel for shared sections is FA-7.12's.
  const { data: sections, error: sectionsError } = await db
    .from('landing_sections_resolved')
    .select('*')
    .eq('page_id', page.id)
    .order('position')
  if (sectionsError != null) throw new Error(`[getLandingPageForAdmin] sections: ${sectionsError.message}`)

  return {
    ...landingPageFromRows(page, sections ?? [], env.NEXT_PUBLIC_SUPABASE_URL, page.experience_pages?.slug ?? null),
    redirectsTo: page.kind === 'experience' && page.experience_id != null ? await offerRedirectTarget(db, page.experience_id) : null,
  }
}

/**
 * The page's visible "Your guides" sections in which visitors see nobody (FA-A.33), by section id: nobody
 * is chosen (and, on an offer's own page, the offer has no guide to show either), or everyone chosen is
 * not active or is hidden. The same rules as `pageWithOffer` and the page's reads (landing-queries `withRefs`).
 */
export async function sectionsWithNoGuide(page: Pick<LandingPage, 'kind' | 'experienceId' | 'sections'>): Promise<string[]> {
  await requireStaff()
  const sections = page.sections.filter(s => s.visible && s.type === 'guide_portraits').map(s => ({ id: s.id, chosen: referencedIds(s.items).guideIds }))
  if (sections.length === 0) return []
  const db = createServiceClient()

  const chosen = [...new Set(sections.flatMap(s => s.chosen))]
  const shown = new Set<string>()
  if (chosen.length > 0) {
    const { data, error } = await db.from('guides').select('id').in('id', chosen).eq('status', 'active').eq('is_hidden', false)
    if (error != null) throw new Error(`[sectionsWithNoGuide] ${error.message}`)
    for (const g of data) shown.add(g.id)
  }
  const fromOffer = page.kind === 'experience' && page.experienceId != null && sections.some(s => s.chosen.length === 0)
    && (await offerShownGuides(db, page.experienceId)).length > 0
  return sections.filter(s => (s.chosen.length > 0 ? !s.chosen.some(id => shown.has(id)) : !fromOffer)).map(s => s.id)
}

/** An entry of the panel's guide / offer dropdowns (FA-7.04 D8). */
type LandingRefOption = { id: string; label: string }
export type LandingRefOptions = { guides: LandingRefOption[]; offers: LandingRefOption[]; posts?: LandingRefOption[] }

/**
 * What a section may point at (FA-7.04 D8): active guides that are not hidden, by first name (with
 * the city, so two guides of the same name can be told apart), and active offers by title with their
 * guide's first name; FA-7.07: published blog posts by title, newest first. The same rule the page
 * and the save apply (landing-queries `withRefs`, `invalidReferences` below), so the panel never
 * offers a pointer that would not resolve.
 */
export async function listLandingRefOptions(): Promise<LandingRefOptions> {
  await requireStaff()
  const db = createServiceClient()

  const { data: guides, error } = await db
    .from('guides')
    .select('id, full_name, city')
    .eq('status', 'active')
    .eq('is_hidden', false)
  if (error != null) throw new Error(`[listLandingRefOptions] guides: ${error.message}`)

  const { data: offers, error: offersError } = await db
    .from('experience_pages')
    .select('id, experience_name, country, guide_id')
    .eq('status', 'active')
  if (offersError != null) throw new Error(`[listLandingRefOptions] offers: ${offersError.message}`)

  // An offer's guide may be inactive or hidden — its first name is still the useful hint here.
  const offerGuideIds = [...new Set((offers ?? []).map(o => o.guide_id).filter((id): id is string => id != null))]
  const { data: offerGuides, error: offerGuidesError } = offerGuideIds.length === 0
    ? { data: [], error: null }
    : await db.from('guides').select('id, full_name').in('id', offerGuideIds)
  if (offerGuidesError != null) throw new Error(`[listLandingRefOptions] offer guides: ${offerGuidesError.message}`)
  const firstNameOf = new Map((offerGuides ?? []).map(g => [g.id, guideFirstName(g.full_name)]))

  const { data: posts, error: postsError } = await db
    .from('blog_posts')
    .select('id, title, country')
    .eq('status', 'published')
    .order('published_at', { ascending: false })
  if (postsError != null) throw new Error(`[listLandingRefOptions] posts: ${postsError.message}`)

  const byLabel = (a: LandingRefOption, b: LandingRefOption) => a.label.localeCompare(b.label)
  return {
    posts: (posts ?? []).map(p => ({ id: p.id, label: p.country != null && p.country.trim() !== '' ? `${p.country.trim()}: ${p.title}` : p.title })),
    guides: (guides ?? [])
      .map(g => ({ id: g.id, label: g.city != null && g.city.trim() !== '' ? `${guideFirstName(g.full_name)} (${g.city.trim()})` : guideFirstName(g.full_name) }))
      .sort(byLabel),
    offers: (offers ?? [])
      .map(o => {
        const guide = o.guide_id != null ? firstNameOf.get(o.guide_id) : undefined
        return { id: o.id, label: `${o.country}: ${o.experience_name}${guide != null ? ` — ${guide}` : ''}` }
      })
      .sort(byLabel),
  }
}

/**
 * The pointers in a section's content that would not resolve on the page (FA-7.04 D8): a guide that
 * does not exist, is not active or is hidden; an offer that does not exist or is not active; a blog
 * post that does not exist or is not published (FA-7.07). Keyed
 * by field path, the panel's error map. The ids come from the browser, so this runs on every save.
 * Throws on a failed read (the caller answers "try again").
 */
export async function invalidLandingReferences(refs: { kind: 'guide' | 'offer' | 'post'; id: string; at: string }[]): Promise<Record<string, string>> {
  await requireStaff()
  if (refs.length === 0) return {}
  const db = createServiceClient()

  const guideIds = [...new Set(refs.filter(r => r.kind === 'guide').map(r => r.id))]
  const offerIds = [...new Set(refs.filter(r => r.kind === 'offer').map(r => r.id))]

  const okGuides = new Set<string>()
  if (guideIds.length > 0) {
    const { data, error } = await db.from('guides').select('id').in('id', guideIds).eq('status', 'active').eq('is_hidden', false)
    if (error != null) throw new Error(`[invalidLandingReferences] guides: ${error.message}`)
    for (const g of data ?? []) okGuides.add(g.id)
  }
  const okOffers = new Set<string>()
  if (offerIds.length > 0) {
    const { data, error } = await db.from('experience_pages').select('id').in('id', offerIds).eq('status', 'active')
    if (error != null) throw new Error(`[invalidLandingReferences] offers: ${error.message}`)
    for (const o of data ?? []) okOffers.add(o.id)
  }

  const postIds = [...new Set(refs.filter(r => r.kind === 'post').map(r => r.id))]
  const okPosts = new Set<string>()
  if (postIds.length > 0) {
    const { data, error } = await db.from('blog_posts').select('id').in('id', postIds).eq('status', 'published')
    if (error != null) throw new Error(`[invalidLandingReferences] posts: ${error.message}`)
    for (const p of data ?? []) okPosts.add(p.id)
  }

  const errors: Record<string, string> = {}
  for (const r of refs) {
    if (r.kind === 'guide' && !okGuides.has(r.id)) errors[r.at] = 'This guide is not active (or hidden) — pick one from the list.'
    if (r.kind === 'offer' && !okOffers.has(r.id)) errors[r.at] = 'This offer is not active — pick one from the list.'
    if (r.kind === 'post' && !okPosts.has(r.id)) errors[r.at] = 'This article is not published — pick one from the list.'
  }
  return errors
}
