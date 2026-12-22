/**
 * Pages at /<hub>/<slug> as a whole (FA-A.31): create one from an offer, blank or as a copy of another
 * page, publish and hide it, delete it. The caller has checked who is asking (./writer.ts).
 *
 * The page, its sections, its waters and the audit row are one transaction in the database
 * (`landing_page_create` / `landing_page_delete`), so nothing is ever half made. Offers and source pages
 * come as ids and are looked up here. A new page is always hidden; its address may change until the page is
 * public for the first time (FA-A.33), and never after: visitors and Google would lose it.
 *
 * Photos are not copied: a copy points at the same files, and deleting a page deletes no file.
 */
import { z } from 'zod'
import type { Json } from '../database.types'
import { env } from '../env'
import { offerShownGuides } from '../landing-experience'
import { createServiceClient } from '../server'
import { getHubForSlug, getHubSlugForCountry } from '../shared/destinations'
import { H1_MAX, META_DESCRIPTION_MAX, META_TITLE_MAX, type FieldErrors } from '../shared/landing/editor'
import { cmsGoLiveProblems } from '../shared/landing/experience-cms'
import { landingPageAddressOf, landingPageFromRows, landingPagePath } from '../shared/landing/page'
import { referencedIds } from '../shared/landing/section-types'
import { blankStartingSections, clip, copiedSections, offerStartingSections, pageSlugProblem, titleFromSlug, type SectionContent } from '../shared/landing/new-page'
import type { CmsWriter } from './writer'

export type HubPageResult =
  | { success: true; changed: boolean; pageId: string }
  | { success: false; error: string; fieldErrors?: FieldErrors; problems?: string[] }

const AGAIN = 'Try again, and tell a developer if it keeps happening.'
const NOT_CREATED = `The page could not be created. ${AGAIN}`
/** Where the page's main button leads: its inquiry form (the site's INQUIRY_ANCHOR). */
const FORM_LINK = '#zapytanie'

const AddressSchema = z.object({ hubSlug: z.string().max(60), slug: z.string().max(200).trim() })
const FromOfferSchema = AddressSchema.extend({ offerId: z.uuid() })
const DuplicateSchema = AddressSchema.extend({
  sourceId: z.uuid(),
  link: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('same') }),
    z.strictObject({ type: z.literal('other'), offerId: z.uuid() }),
    z.strictObject({ type: z.literal('none') }),
  ]),
})
export type NewPageFromOffer = z.input<typeof FromOfferSchema>
export type NewBlankPage = z.input<typeof AddressSchema>
export type NewPageCopy = z.input<typeof DuplicateSchema>

type Db = ReturnType<typeof createServiceClient>

/** A refusal with a sentence for the person; anything else thrown below is a fault and is logged. */
class Refusal extends Error {
  constructor(message: string, readonly fieldErrors?: FieldErrors, readonly problems?: string[]) { super(message) }
}

const refuse = (message: string, fieldErrors?: FieldErrors): never => { throw new Refusal(message, fieldErrors) }

async function answer(label: string, fault: string, work: () => Promise<HubPageResult>): Promise<HubPageResult> {
  try {
    return await work()
  } catch (err) {
    if (err instanceof Refusal) return { success: false, error: err.message, fieldErrors: err.fieldErrors, problems: err.problems }
    console.error(`[${label}]`, err instanceof Error ? err.message : err)
    return { success: false, error: fault }
  }
}

// ─── Create ──────────────────────────────────────────────────────────────────

function checkSlug(slug: string): void {
  const problem = pageSlugProblem(slug)
  if (problem != null) refuse('Some fields need fixing.', { slug: problem })
}

function checkAddress(address: z.output<typeof AddressSchema>): void {
  if (getHubForSlug(address.hubSlug) == null) refuse('Unknown country')
  checkSlug(address.slug)
}

/** The database's refusal of an address another page has, as the field's message; any other error is a fault. */
function addressTaken(error: { code?: string; message: string }, path: string, label: string): never {
  if (error.code === '23505' && error.message.includes('landing_pages_hub_slug_key')) {
    throw new Refusal('Some fields need fixing.', { slug: `There is already a page at ${path}.` })
  }
  throw new Error(`${label}: ${error.message}`)
}

const OFFER = 'id, slug, experience_name, country, region, status, meta_title, meta_description, offer_mode, currency, response_sla_hours'

async function readOffer(db: Db, id: string) {
  const { data, error } = await db.from('experience_pages').select(OFFER).eq('id', id).maybeSingle()
  if (error != null) throw new Error(`offer: ${error.message}`)
  return data
}

/** The offer a new page is linked to: of the page's country, and not archived. */
async function offerToLink(db: Db, id: string, hubSlug: string) {
  const offer = await readOffer(db, id)
  if (offer == null) throw new Refusal('This offer does not exist. Reload and try again.', { offerId: 'Pick an offer from the list.' })
  if (getHubSlugForCountry(offer.country) !== hubSlug) throw new Refusal('This offer belongs to another country.', { offerId: 'Pick an offer of this country.' })
  if (offer.status === 'archived') throw new Refusal('This offer is archived.', { offerId: 'Pick an offer that is not archived.' })
  return offer
}

async function readPageWithContent(db: Db, filter: { id: string } | { offerId: string }) {
  const query = db.from('landing_pages').select('*')
  const { data: page, error } = await ('id' in filter
    ? query.eq('id', filter.id)
    : query.eq('kind', 'experience').eq('experience_id', filter.offerId)
  ).maybeSingle()
  if (error != null) throw new Error(`page: ${error.message}`)
  if (page == null) return null

  const [own, resolved, waters] = await Promise.all([
    db.from('landing_sections').select('*').eq('page_id', page.id).order('position'),
    db.from('landing_sections_resolved').select('*').eq('page_id', page.id).eq('type', 'guide_portraits'),
    db.from('map_water_pages').select('water_id, position').eq('page_id', page.id).order('position'),
  ])
  for (const read of [own, resolved, waters]) if (read.error != null) throw new Error(`page content: ${read.error.message}`)

  const sections: SectionContent[] = own.data ?? []
  // For a copy that starts with other guides: a shared "Your guides" cannot hold them, so it becomes the
  // copy's own section with the same words. `onlyEmpty`: one with people in it stays shared (FA-A.33).
  const words = new Map((resolved.data ?? []).map(s => [s.id, s]))
  const withOwnGuides = ({ onlyEmpty }: { onlyEmpty: boolean }) => (own.data ?? []).map((s): SectionContent => {
    const shown = s.shared_section_id != null ? words.get(s.id) : undefined
    if (shown == null || (onlyEmpty && referencedIds(shown.items).guideIds.length > 0)) return s
    return {
      ...s, shared_section_id: null, eyebrow: shown.eyebrow, heading: shown.heading, subtitle: shown.subtitle,
      body: shown.body, items: shown.items ?? [], form_texts: shown.form_texts ?? {},
    }
  })
  return { page, sections, withOwnGuides, waters: waters.data ?? [] }
}
type Source = NonNullable<Awaited<ReturnType<typeof readPageWithContent>>>

/** A copied page's own fields, with what belongs to its old country left behind. */
function copiedFields({ page }: Source, hubSlug: string) {
  const moved = page.hub_slug !== hubSlug
  return {
    h1: page.h1, meta_title: page.meta_title, meta_description: page.meta_description,
    hero_description: page.hero_description, hero_gallery: page.hero_gallery, hero_style: page.hero_style,
    cta_label: page.cta_label, cta_href: page.cta_href, cta2_label: page.cta2_label, cta2_href: page.cta2_href,
    back_href: moved && page.back_href != null ? `/${hubSlug}` : page.back_href,
    // A calendar belongs to one hub; null = the new hub's default.
    season_calendar_id: moved ? null : page.season_calendar_id,
  }
}

async function create(by: CmsWriter, db: Db, row: { [column: string]: Json | undefined }, sections: SectionContent[], source: Source | null): Promise<HubPageResult> {
  const { data: pageId, error } = await db.rpc('landing_page_create', {
    p_page: row,
    p_sections: sections.map(s => ({
      type: s.type, position: s.position, visible: s.visible, background: s.background, shared_section_id: s.shared_section_id,
      eyebrow: s.eyebrow, heading: s.heading, subtitle: s.subtitle, body: s.body, photos: s.photos, items: s.items, form_texts: s.form_texts,
    })),
    p_waters: (source?.waters ?? []).map(w => ({ water_id: w.water_id, position: w.position })),
    p_actor: by.userId,
    p_copied_from: source?.page.id,
  })
  const path = `/${row.hub_slug}/${row.slug}`
  if (error != null) addressTaken(error, path, 'create')
  await by.changed({ type: 'pages', pages: [{ id: pageId, path }] })
  return { success: true, changed: true, pageId }
}

const invalid = (): HubPageResult => ({ success: false, error: 'Some fields need fixing.' })

export async function createPageFromOffer(by: CmsWriter, input: NewPageFromOffer): Promise<HubPageResult> {
  const parsed = FromOfferSchema.safeParse(input)
  if (!parsed.success) return invalid()
  const { hubSlug, slug, offerId } = parsed.data
  return answer('createPageFromOffer', NOT_CREATED, async () => {
    checkAddress(parsed.data)
    const db = createServiceClient()
    const offer = await offerToLink(db, offerId, hubSlug)
    const [source, guides] = await Promise.all([readPageWithContent(db, { offerId }), offerShownGuides(db, offerId)])
    const row = { hub_slug: hubSlug, slug, experience_id: offer.id }
    const rules = { link: 'same', guideIds: guides.map(g => g.id), keepChosen: true } as const
    if (source != null) {
      return create(by, db, { ...copiedFields(source, hubSlug), ...row }, copiedSections(source.withOwnGuides({ onlyEmpty: true }), rules), source)
    }
    const hours = offer.response_sla_hours
    return create(by, db, {
      ...row,
      h1: clip(offer.experience_name, H1_MAX),
      meta_title: clip(offer.meta_title ?? offer.experience_name, META_TITLE_MAX),
      meta_description: clip(
        offer.meta_description
          ?? `Guided fishing in ${offer.region}, ${offer.country}. Free inquiry, answer within ${hours} h, deposit only after you accept the offer.`,
        META_DESCRIPTION_MAX,
      ),
      cta_label: offer.offer_mode === 'custom' ? 'Plan your trip' : 'Check availability',
      cta_href: FORM_LINK,
      back_href: `/${hubSlug}`,
    }, copiedSections(offerStartingSections({ currency: offer.currency, responseSlaHours: hours }), rules), null)
  })
}

/** Only an address is asked for; the title is made from it and edited later (tj, 2026-12-19). */
export async function createBlankPage(by: CmsWriter, input: NewBlankPage): Promise<HubPageResult> {
  const parsed = AddressSchema.safeParse(input)
  if (!parsed.success) return invalid()
  const { hubSlug, slug } = parsed.data
  return answer('createBlankPage', NOT_CREATED, async () => {
    checkAddress(parsed.data)
    const title = titleFromSlug(slug)
    return create(by, createServiceClient(), {
      hub_slug: hubSlug, slug, h1: title, meta_title: title, meta_description: title,
      cta_label: 'Plan your trip', cta_href: FORM_LINK, back_href: `/${hubSlug}`,
    }, blankStartingSections(), null)
  })
}

export async function duplicatePage(by: CmsWriter, input: NewPageCopy): Promise<HubPageResult> {
  const parsed = DuplicateSchema.safeParse(input)
  if (!parsed.success) return invalid()
  const { hubSlug, slug, sourceId, link } = parsed.data
  return answer('duplicatePage', NOT_CREATED, async () => {
    checkAddress(parsed.data)
    const db = createServiceClient()
    const source = await readPageWithContent(db, { id: sourceId })
    if (source == null) return refuse('The page to copy was not found. Reload and try again.')
    const sourceOffer = source.page.experience_id
    if (link.type === 'same' && sourceOffer == null) return refuse('The page to copy has no offer.')
    const wanted = link.type === 'same' ? sourceOffer : link.type === 'other' ? link.offerId : null
    const offer = wanted == null ? null : await offerToLink(db, wanted, hubSlug)

    // Another offer brings its own guides (tj, 2026-12-19). A copy of an offer's page keeps the people chosen
    // on it, and takes the offer's where nobody is chosen, as that page draws them. Any other page has its own.
    const keepChosen = link.type !== 'other'
    const ofOffer = link.type === 'other' ? wanted : source.page.kind === 'experience' ? sourceOffer : null
    const guideIds = ofOffer == null ? null : (await offerShownGuides(db, ofOffer)).map(g => g.id)
    return create(by, db, {
      ...copiedFields(source, hubSlug),
      hub_slug: hubSlug, slug, experience_id: offer?.id ?? null,
    }, copiedSections(guideIds == null ? source.sections : source.withOwnGuides({ onlyEmpty: keepChosen }), {
      link: offer != null && offer.id === sourceOffer ? 'same' : link.type, guideIds, keepChosen,
    }), source)
  })
}

// ─── Change the address ──────────────────────────────────────────────────────

const ONCE_PUBLIC = 'This page has been public, so its address cannot be changed.'

/** The address of a page under a country, only while it has never been public (`first_published_at`). */
export async function changePageAddress(by: CmsWriter, pageId: string, slug: string): Promise<HubPageResult> {
  const parsed = z.object({ pageId: z.uuid(), slug: AddressSchema.shape.slug }).safeParse({ pageId, slug })
  if (!parsed.success) return invalid()
  const next = parsed.data.slug
  return answer('changePageAddress', `The address could not be changed. ${AGAIN}`, async () => {
    checkSlug(next)
    const db = createServiceClient()
    const { data: page, error } = await db.from('landing_pages').select('kind, hub_slug, slug, first_published_at').eq('id', pageId).maybeSingle()
    if (error != null) throw new Error(error.message)
    if (page == null) return refuse('The page was not found. Reload and try again.')
    if (page.kind !== 'page') return refuse('Only the address of a page under a country can be changed.')
    if (page.first_published_at != null) return refuse(ONCE_PUBLIC)
    if (page.slug === next) return { success: true, changed: false, pageId }

    const path = `/${page.hub_slug}/${next}`
    // The condition is in the write too: a publication between the two leaves no row to change.
    const { data: rows, error: failed } = await db.from('landing_pages').update({ slug: next })
      .eq('id', pageId).eq('kind', 'page').is('first_published_at', null).select('id')
    if (failed != null) return addressTaken(failed, path, 'address')
    if (rows.length === 0) return refuse(ONCE_PUBLIC)

    const { error: auditError } = await db.from('audit_log').insert({
      table_name: 'landing_pages', operation: 'UPDATE', record_id: pageId,
      old_data: { slug: page.slug }, new_data: { slug: next }, changed_by: by.userId,
    })
    if (auditError != null) console.error('[changePageAddress audit] insert failed:', auditError.message)
    await by.changed({ type: 'pages', pages: [{ id: pageId, path }] })
    return { success: true, changed: true, pageId }
  })
}

// ─── Publish and hide ────────────────────────────────────────────────────────

const PAGE = '*, experience_pages(slug, status)'

/** The page of the offer that is public now, as the refusal names it; null when there is none. */
async function publicPageOfOffer(db: Db, offerId: string, except: string): Promise<{ id: string; h1: string; path: string } | null> {
  const { data, error } = await db.from('landing_pages').select('id, h1, hub_slug, slug')
    .eq('kind', 'page').eq('experience_id', offerId).eq('visible', true).neq('id', except).maybeSingle()
  if (error != null) throw new Error(`public page of the offer: ${error.message}`)
  return data == null ? null : { id: data.id, h1: data.h1, path: `/${data.hub_slug}/${data.slug}` }
}

const takenBy = (page: { h1: string; path: string }) => `This offer already has a public page: “${page.h1}” (${page.path}). Hide that one first.`

/** Why this page may not be published now; empty = it may. The panel lists the same reasons ahead of time. */
export async function publishProblems(db: Db, pageId: string): Promise<string[]> {
  const { data: page, error } = await db.from('landing_pages').select(PAGE).eq('id', pageId).maybeSingle()
  if (error != null) throw new Error(`page: ${error.message}`)
  if (page?.kind !== 'page' || page.experience_id == null) return []
  const [sections, taken] = await Promise.all([
    db.from('landing_sections_resolved').select('*').eq('page_id', pageId).order('position'),
    publicPageOfOffer(db, page.experience_id, pageId),
  ])
  if (sections.error != null) throw new Error(`sections: ${sections.error.message}`)
  const read = landingPageFromRows(page, sections.data ?? [], env.NEXT_PUBLIC_SUPABASE_URL)
  const problems = cmsGoLiveProblems({ offerStatus: page.experience_pages?.status ?? null, h1: read.h1, sections: read.sections })
  return taken == null ? problems : [...problems, takenBy(taken)]
}

/** The only write that makes a page at /<hub>/<slug> public or hides it in the new panel. */
export async function setPagePublic(by: CmsWriter, pageId: string, visible: boolean): Promise<HubPageResult> {
  const parsed = z.object({ pageId: z.uuid(), visible: z.boolean() }).safeParse({ pageId, visible })
  if (!parsed.success) return { success: false, error: 'Unknown page' }
  return answer('setPagePublic', `The page could not be changed. ${AGAIN}`, async () => {
    const db = createServiceClient()
    const { data: page, error } = await db.from('landing_pages').select(PAGE).eq('id', pageId).maybeSingle()
    if (error != null) throw new Error(error.message)
    if (page == null) return refuse('The page was not found. Reload and try again.')
    if (page.kind !== 'page') return refuse('Only a page under a country is published here.')
    if (page.visible === visible) return { success: true, changed: false, pageId }

    if (visible) {
      const problems = await publishProblems(db, pageId)
      if (problems.length > 0) throw new Refusal('The page cannot be published yet.', undefined, problems)
    }
    const { data: rows, error: failed } = await db.from('landing_pages').update({ visible }).eq('id', pageId).eq('kind', 'page').select('id')
    if (failed != null) {
      // Someone published the offer's other page in the meantime: the database holds the rule.
      const taken = failed.code === '23505' && page.experience_id != null ? await publicPageOfOffer(db, page.experience_id, pageId) : null
      if (taken != null) throw new Refusal('The page cannot be published yet.', undefined, [takenBy(taken)])
      throw new Error(failed.message)
    }
    if (rows.length === 0) return refuse('The page was not found. Reload and try again.')

    const { error: auditError } = await db.from('audit_log').insert({
      table_name: 'landing_pages', operation: 'UPDATE', record_id: pageId,
      old_data: { visible: page.visible }, new_data: { visible }, changed_by: by.userId,
    })
    if (auditError != null) console.error('[setPagePublic audit] insert failed:', auditError.message)
    await by.changed({ type: 'pages', pages: [{ id: pageId, path: landingPagePath(landingPageAddressOf(page)) }] })
    return { success: true, changed: true, pageId }
  })
}

// ─── Delete ──────────────────────────────────────────────────────────────────

/** A page at /<hub>/<slug> or an offer's page version, only while visitors do not see it. */
export async function deletePage(by: CmsWriter, pageId: string): Promise<HubPageResult> {
  if (!z.uuid().safeParse(pageId).success) return { success: false, error: 'Unknown page' }
  return answer('deletePage', `The page could not be deleted. ${AGAIN}`, async () => {
    const db = createServiceClient()
    const { data: page, error } = await db.from('landing_pages').select(PAGE).eq('id', pageId).maybeSingle()
    if (error != null) throw new Error(error.message)
    if (page == null) return refuse('The page was not found. Reload and try again.')
    if (page.kind === 'hub') return refuse('A country’s own page cannot be deleted.')
    if (page.visible) {
      return refuse(page.kind === 'experience'
        ? 'Visitors see this version now. Switch the offer back to the old page first.'
        : 'This page is public. Hide it first.')
    }
    const { data: deleted, error: failed } = await db.rpc('landing_page_delete', { p_id: pageId, p_actor: by.userId })
    // Published between the two reads: the database refuses it too.
    if (failed?.code === '55000') return refuse('This page is public. Hide it first.')
    if (failed != null) throw new Error(failed.message)
    if (!deleted) return refuse('The page was not found. Reload and try again.')
    await by.changed({ type: 'pages', pages: [{ id: pageId, path: landingPagePath({ ...landingPageAddressOf(page), experienceSlug: page.experience_pages?.slug ?? null }) }] })
    return { success: true, changed: true, pageId }
  })
}
