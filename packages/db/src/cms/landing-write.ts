/**
 * The writes of pages built from sections (FA-7.02), shared by the old and the new panel (FA-A.30).
 * No access check here: each app's server action checks the caller first and hands over who it is
 * (./writer.ts). Everything below runs with the service role — the browser keys have no write path to `landing_pages` / `landing_sections` (RLS: read-only) nor to the `landing`
 * bucket (three RESTRICTIVE no-browser-write policies).
 *
 *   saveLandingPage           SEO, H1, hero description and gallery, CTA, `visible`
 *   saveLandingSection        add a section of a type, or edit one: background, visible, content
 *   setLandingSectionVisible  show / hide one section from the list
 *   reorderLandingSections    the page's sections in a new order (one statement — atomic)
 *   deleteLandingSection      remove one section
 *   requestLandingUploadUrl   a signed upload URL for one photo of one page
 *   requestHubCalendarUploadUrl  … or of one hub's season calendar (tj 2026-12-13)
 *
 * Shared sections (FA-7.12) — one content on several pages; the page keeps its own position,
 * visibility and background (FA-7.11 contract):
 *   createSharedSection         a new, empty shared section of a shareable type
 *   saveSharedSection           its name and content; every page using it changes (all refreshed)
 *   deleteSharedSection         only while no page uses it
 *   addSharedSectionToPage      "Add shared section": a reference at the end of the page, hidden
 *   saveSectionAsShared         "Save as shared": a page's own section becomes a shared one it points at
 *   detachSharedSection         "Detach": the page gets its own copy, photos included, and lives on alone
 *   saveSharedSectionPlacement  a reference's own background and visibility, and its own guides / questions (FA-7.25)
 *   requestSharedSectionUploadUrl  a signed upload URL into shared/<id>/
 *   setLandingPageSeasonCalendar   the page's season calendar (one of its hub's), or the hub's default
 * A shared section's photos live under shared/<id>/ of the `landing` bucket; "Save as shared" copies a
 * page's photos there and "Detach" copies them back into the page's folder, so no page ever draws a
 * file another owner may drop. Which types may be shared: shared/landing/shared-section-types.ts.
 *
 * A section's content is validated by its type's schema (section-types.ts) — the schema the page
 * renders with — and a refusal names the field (`fieldErrors`). Every photo must have alt text and
 * must sit in the page's own folder of the `landing` bucket (the per-page library, O-41).
 *
 * Every change records one `audit_log` row (the hubs/blog pattern): written after the change; if it
 * fails the failure is logged and the save stands — a lost audit row must not undo an edit. A save
 * that changes nothing writes nothing.
 *
 * Every change is reported through `by.changed`; the app expires the landing cache, the page, its
 * preview and the sitemap at once, and its own screens.
 *
 * Uploads (tj, 2026-12-06, option A): the browser uploads with a signed upload URL this file issues
 * after the app's access check, for exactly one path the server chooses, only once the admin has picked a
 * file, never with upsert — the URL can create that one object and nothing else (it lives 2 h, fixed
 * by Supabase). The file never passes through this server.
 */

import { z } from 'zod'
import type { ChangedPage } from '../shared/cms/change'
import type { CmsWriter } from './writer'
import { createServiceClient } from '../server'
import { invalidLandingReferences } from '../landing-admin'
import { LIVE_OFFER_FORM_REFUSAL, liveOfferFormLoss } from '../landing-experience'
import type { Json } from '../database.types'
import { env } from '../env'
import { landingPageAddressOf, landingPagePath, landingPhotoFolder, sharedSectionPhotoFolder } from '../shared/landing/page'
import { OWN_LIST_SECTION_TYPES, sharingRefusal } from '../shared/landing/shared-section-types'
import { calendarDrawsPicker, EMPTY_CALENDAR_RULE } from '../shared/landing/season-calendar-draws'
import { getHubForSlug } from '../shared/destinations'
import { isTripRegionPage } from '../shared/trips/trip-regions'
import { sectionSchema } from '../shared/landing/section-types'
import {
  LANDING_BUCKET,
  LANDING_UPLOAD_MAX_BYTES,
  LANDING_UPLOAD_TYPES,
  LANDING_PDF_TYPE,
  landingPhotoUrl,
  type LandingUploadType,
} from '../shared/landing/photo'
import {
  SECTIONS_MAX,
  auditDiff,
  fieldErrorsOf,
  landingPageColumns,
  landingPagePayloadSchema,
  landingSectionPayloadSchema,
  hubCalendarPhotoFolder,
  photosIn,
  referencesIn,
  sectionContentForSave,
  type FieldErrors,
  type FormValue,
  type LandingPagePayload,
  type LandingSectionPayload,
} from '../shared/landing/editor'

export type LandingActionResult =
  | { success: true; changed: boolean; sectionId?: string; sharedSectionId?: string }
  | { success: false; error: string; fieldErrors?: FieldErrors }

export type LandingUploadUrlResult =
  | { success: true; path: string; token: string; url: string }
  | { success: false; error: string }

const IdSchema = z.uuid()
const AGAIN = 'Try again, and tell a developer if it keeps happening.'

function fail(error: string, fieldErrors?: FieldErrors): LandingActionResult {
  return fieldErrors == null ? { success: false, error } : { success: false, error, fieldErrors }
}

/** What the address and the photo folder of a page are built from (FA-7.11: by kind; an experience page's address is its offer's slug). */
type PageRef = { id: string; kind: string; hub_slug: string; slug: string | null; experience_id: string | null; experience_pages: { slug: string } | null }
const PAGE_REF = 'id, kind, hub_slug, slug, experience_id, experience_pages(slug)'

async function readPage(pageId: string): Promise<PageRef | null | 'error'> {
  const { data, error } = await createServiceClient()
    .from('landing_pages').select(PAGE_REF).eq('id', pageId).maybeSingle()
  if (error != null) {
    console.error('[landing read page]', error.message)
    return 'error'
  }
  return data
}

async function writeAudit(row: {
  table_name: 'landing_pages' | 'landing_sections' | 'landing_shared_sections'
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  record_id: string
  old_data: Json | null
  new_data: Json | null
  changed_by: string
}): Promise<void> {
  try {
    const { error } = await createServiceClient().from('audit_log').insert(row)
    if (error != null) console.error('[landing audit] insert failed:', error.message)
  } catch (err) {
    console.error('[landing audit] failed:', err instanceof Error ? err.message : err)
  }
}

/** A page as the app that called hears about it. */
function changedPage(page: PageRef): ChangedPage {
  return { id: page.id, path: landingPagePath({ ...landingPageAddressOf(page), experienceSlug: page.experience_pages?.slug ?? null }) }
}

async function refresh(by: CmsWriter, page: PageRef): Promise<void> {
  await by.changed({ type: 'pages', pages: [changedPage(page)] })
}

/**
 * Photos neither in the page's own folder nor on the page already → a message at each one's field. A copy
 * of another page (FA-A.31) points at that page's files; no file is ever deleted, so they stay good.
 */
async function foreignPhotos(photos: { path: string; at: string }[], page: PageRef, prefix: string): Promise<FieldErrors | null | 'error'> {
  const folder = landingPhotoFolder(landingPageAddressOf(page))
  const foreign = photos.filter(p => folder == null || !p.path.startsWith(folder))
  if (foreign.length === 0) return null

  const db = createServiceClient()
  const [own, sections] = await Promise.all([
    db.from('landing_pages').select('hero_gallery').eq('id', page.id).single(),
    db.from('landing_sections').select('photos, items').eq('page_id', page.id),
  ])
  if (own.error != null || sections.error != null) {
    console.error('[landing photos of the page]', own.error?.message ?? sections.error?.message)
    return 'error'
  }
  const onPage = new Set(photosIn([own.data.hero_gallery, sections.data]).map(p => p.path))

  const errors: FieldErrors = {}
  for (const p of foreign) {
    if (!onPage.has(p.path)) errors[[prefix, p.at].filter(Boolean).join('.')] = 'This photo is not in this page’s library — use “Replace” to upload it here.'
  }
  return Object.keys(errors).length === 0 ? null : errors
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export async function saveLandingPage(by: CmsWriter, pageId: string, payload: LandingPagePayload): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  const parsed = landingPagePayloadSchema.safeParse(payload)
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error))

  const db = createServiceClient()
  const { data: current, error: readError } = await db.from('landing_pages').select('*, experience_pages(slug)').eq('id', pageId).maybeSingle()
  if (readError != null) {
    console.error('[saveLandingPage read]', readError.message)
    return fail(`The page could not be saved. ${AGAIN}`)
  }
  if (current == null) return fail('The page was not found. Reload and try again.')

  const foreign = await foreignPhotos(
    parsed.data.heroGallery.map((p, i) => ({ path: p.path, at: String(i) })),
    current,
    'heroGallery',
  )
  if (foreign === 'error') return fail(`The page could not be saved. ${AGAIN}`)
  if (foreign != null) return fail('Some fields need fixing.', foreign)

  const columns = { ...landingPageColumns(parsed.data), visible: parsed.data.visible ?? current.visible }
  // FA-7.13 (tj 2026-12-16): an offer's page is switched old / new only by its own switch
  // (setExperienceCmsLive) — the form's `visible` is ignored and the stored value kept, so SEO and the
  // hero still save on a hidden and on a live page alike. FA-A.31: the same for a page linked to an
  // offer — it is published by its own button (setPagePublic), which checks the offer.
  if (current.experience_id != null) columns.visible = current.visible

  // FA-7.24: show_on_trips_map is only valid on the three region pages in TRIP_REGIONS.
  const columnsWithRegion: typeof columns & { show_on_trips_map?: boolean } = columns
  if (parsed.data.showOnTripsMap !== undefined) {
    if (!isTripRegionPage(current.hub_slug, current.slug, current.kind)) {
      return fail('"Show as region on /trips" can only be set on the Iceland, Patagonia or New Zealand region pages.')
    }
    columnsWithRegion.show_on_trips_map = parsed.data.showOnTripsMap
  }

  const before = {
    meta_title: current.meta_title,
    meta_description: current.meta_description,
    h1: current.h1,
    hero_description: current.hero_description,
    hero_gallery: current.hero_gallery,
    cta_label: current.cta_label,
    cta_href: current.cta_href,
    cta2_label: current.cta2_label,
    cta2_href: current.cta2_href,
    back_href: current.back_href,
    hero_style: current.hero_style,
    visible: current.visible,
    show_on_trips_map: current.show_on_trips_map,
  }
  const diff = auditDiff<keyof typeof before>(before, columnsWithRegion as typeof before)
  if (diff == null) return { success: true, changed: false }

  const { data, error } = await db.from('landing_pages').update(columnsWithRegion).eq('id', pageId).select('id')
  if (error != null) {
    console.error('[saveLandingPage update]', error.message)
    return fail(`The page could not be saved. ${AGAIN}`)
  }
  if ((data ?? []).length === 0) return fail('The page was not found. Reload and try again.')

  await writeAudit({ table_name: 'landing_pages', operation: 'UPDATE', record_id: pageId, ...diff, changed_by: by.userId })
  await refresh(by, current)
  return { success: true, changed: true }
}

// ─── Sections ──────────────────────────────────────────────────────────────────

/** A string-or-null field of a type schema's output; a type without the field stores null. */
function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

/**
 * `form_texts` of a type schema's output (design pass 2, batch 10): its non-empty texts only — an
 * empty one is the default in code, so it is not stored. {} for a type that declares no texts.
 */
function textsOf(value: unknown): Json {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, string> = {}
  for (const [key, text] of Object.entries(value)) if (typeof text === 'string' && text.trim() !== '') out[key] = text
  return out
}

/** A list field of a type schema's output — JSON by construction (it was parsed from JSON). */
function listOf(value: unknown): Json {
  return Array.isArray(value) ? (value as Json) : []
}

/**
 * Add a section (`sectionId` null: it goes to the end of the page) or edit one. The type of an
 * existing section never changes — a different type is a new section.
 */
export async function saveLandingSection(
  by: CmsWriter,
  pageId: string,
  sectionId: string | null,
  payload: LandingSectionPayload,
): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  if (sectionId != null && !IdSchema.safeParse(sectionId).success) return fail('Unknown section')
  const parsed = landingSectionPayloadSchema.safeParse(payload)
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error))

  if (sectionSchema(parsed.data.type) == null) return fail(`Unknown section type "${parsed.data.type}"`)

  const page = await readPage(pageId)
  if (page === 'error') return fail(`The section could not be saved. ${AGAIN}`)
  if (page == null) return fail('The page was not found. Reload and try again.')

  // The page's kind picks the schema: on a `page` page a type may ask for more (tj 2026-12-15).
  const schema = sectionSchema(parsed.data.type, page.kind)
  if (schema == null) return fail(`Unknown section type "${parsed.data.type}"`)
  const content = schema.safeParse(sectionContentForSave(parsed.data.content))
  if (!content.success) return fail('Some fields need fixing.', fieldErrorsOf(content.error, 'content'))

  const foreign = await foreignPhotos(photosIn(content.data), page, 'content')
  if (foreign === 'error') return fail(`The section could not be saved. ${AGAIN}`)
  if (foreign != null) return fail('Some fields need fixing.', foreign)

  // FA-7.04 D8: a guide / offer pointer comes from the browser — it must exist and be active now.
  let badRefs: FieldErrors
  try {
    badRefs = await invalidLandingReferences(referencesIn(content.data, ['content']))
  } catch (err) {
    console.error('[saveLandingSection references]', err instanceof Error ? err.message : err)
    return fail(`The section could not be saved. ${AGAIN}`)
  }
  if (Object.keys(badRefs).length > 0) return fail('Some fields need fixing.', badRefs)

  const out = (content.data ?? {}) as Record<string, unknown>
  const columns = {
    background: parsed.data.background,
    visible: parsed.data.visible,
    eyebrow: textOf(out.eyebrow),
    heading: textOf(out.heading),
    subtitle: textOf(out.subtitle),
    body: textOf(out.body),
    photos: listOf(out.photos),
    items: listOf(out.items),
    form_texts: textsOf(out.form_texts),
  }

  const db = createServiceClient()

  if (sectionId == null) {
    const { data: existing, error: posError } = await db.from('landing_sections').select('position').eq('page_id', pageId)
    if (posError != null) {
      console.error('[saveLandingSection positions]', posError.message)
      return fail(`The section could not be added. ${AGAIN}`)
    }
    if ((existing ?? []).length >= SECTIONS_MAX) return fail(`A page holds at most ${SECTIONS_MAX} sections.`)
    const position = (existing ?? []).reduce((max, s) => Math.max(max, s.position), -1) + 1

    const { data: created, error } = await db
      .from('landing_sections')
      .insert({ page_id: pageId, type: parsed.data.type, position, ...columns })
      .select('id')
      .single()
    if (error != null || created == null) {
      console.error('[saveLandingSection insert]', error?.message)
      return fail(`The section could not be added. ${AGAIN}`)
    }
    await writeAudit({
      table_name: 'landing_sections', operation: 'INSERT', record_id: created.id,
      old_data: null, new_data: { page_id: pageId, type: parsed.data.type, position, ...columns }, changed_by: by.userId,
    })
    await refresh(by, page)
    return { success: true, changed: true, sectionId: created.id }
  }

  const { data: current, error: readError } = await db
    .from('landing_sections').select('*').eq('id', sectionId).eq('page_id', pageId).maybeSingle()
  if (readError != null) {
    console.error('[saveLandingSection read]', readError.message)
    return fail(`The section could not be saved. ${AGAIN}`)
  }
  if (current == null) return fail('The section was not found. Reload and try again.')
  if (current.type !== parsed.data.type) return fail('The type of a section cannot change — add a new section instead.')
  // FA-7.12: a reference holds no content of its own — its content is edited once, in Shared sections.
  if (current.shared_section_id != null) return fail('This section is shared: edit its content in Shared sections, or detach it to give this page its own copy.')

  const before = {
    background: current.background,
    visible: current.visible,
    eyebrow: current.eyebrow,
    heading: current.heading,
    subtitle: current.subtitle,
    body: current.body,
    photos: current.photos,
    items: current.items,
    form_texts: current.form_texts,
  }
  const diff = auditDiff<keyof typeof before>(before, columns)
  if (diff == null) return { success: true, changed: false, sectionId }

  // tj 2026-12-16: the section editor's "shown" box must not take the form off a live offer page either.
  if (current.visible && !columns.visible) {
    const loss = await liveOfferFormLoss(pageId, sectionId)
    if (loss === 'error') return fail(`The section could not be saved. ${AGAIN}`)
    if (loss) return fail(LIVE_OFFER_FORM_REFUSAL)
  }

  const { error } = await db.from('landing_sections').update(columns).eq('id', sectionId)
  if (error != null) {
    console.error('[saveLandingSection update]', error.message)
    return fail(`The section could not be saved. ${AGAIN}`)
  }
  await writeAudit({ table_name: 'landing_sections', operation: 'UPDATE', record_id: sectionId, ...diff, changed_by: by.userId })
  await refresh(by, page)
  return { success: true, changed: true, sectionId }
}

export async function setLandingSectionVisible(by: CmsWriter, sectionId: string, visible: boolean): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(sectionId).success || typeof visible !== 'boolean') return fail('Unknown section')

  const db = createServiceClient()
  const { data: current, error: readError } = await db
    .from('landing_sections').select('id, page_id, visible').eq('id', sectionId).maybeSingle()
  if (readError != null) {
    console.error('[setLandingSectionVisible read]', readError.message)
    return fail(`The section could not be changed. ${AGAIN}`)
  }
  if (current == null) return fail('The section was not found. Reload and try again.')
  if (current.visible === visible) return { success: true, changed: false, sectionId }

  const page = await readPage(current.page_id)
  if (page === 'error' || page == null) return fail(`The section could not be changed. ${AGAIN}`)

  // tj 2026-12-16: a live offer page keeps a visible inquiry form.
  if (!visible) {
    const loss = await liveOfferFormLoss(current.page_id, sectionId)
    if (loss === 'error') return fail(`The section could not be changed. ${AGAIN}`)
    if (loss) return fail(LIVE_OFFER_FORM_REFUSAL)
  }

  const { error } = await db.from('landing_sections').update({ visible }).eq('id', sectionId)
  if (error != null) {
    console.error('[setLandingSectionVisible update]', error.message)
    return fail(`The section could not be changed. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_sections', operation: 'UPDATE', record_id: sectionId,
    old_data: { visible: current.visible }, new_data: { visible }, changed_by: by.userId,
  })
  await refresh(by, page)
  return { success: true, changed: true, sectionId }
}

/**
 * The page's sections in the order given — every one of them, each once. Written as one statement
 * (an upsert on `id`): the (page_id, position) unique constraint is DEFERRABLE, so it is checked at
 * the end of the statement and two sections can swap places; the statement is atomic, so a failed
 * reorder leaves the old order. One audit row on the page: the order before and after.
 */
export async function reorderLandingSections(by: CmsWriter, pageId: string, orderedIds: string[]): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  if (!z.array(IdSchema).max(SECTIONS_MAX).safeParse(orderedIds).success) return fail('The new order is not valid.')

  const page = await readPage(pageId)
  if (page === 'error') return fail(`The order could not be saved. ${AGAIN}`)
  if (page == null) return fail('The page was not found. Reload and try again.')

  const db = createServiceClient()
  const { data: sections, error: readError } = await db
    .from('landing_sections').select('id, type, position').eq('page_id', pageId).order('position')
  if (readError != null) {
    console.error('[reorderLandingSections read]', readError.message)
    return fail(`The order could not be saved. ${AGAIN}`)
  }
  const current = sections ?? []
  const known = new Set(current.map(s => s.id))
  if (orderedIds.length !== current.length || new Set(orderedIds).size !== orderedIds.length || orderedIds.some(id => !known.has(id))) {
    return fail('The sections changed meanwhile. Reload and try again.')
  }

  const oldOrder = current.map(s => s.id)
  if (oldOrder.every((id, i) => id === orderedIds[i]) && current.every((s, i) => s.position === i)) {
    return { success: true, changed: false }
  }

  const typeOf = new Map(current.map(s => [s.id, s.type]))
  const { error } = await db
    .from('landing_sections')
    .upsert(orderedIds.map((id, position) => ({ id, page_id: pageId, type: typeOf.get(id) ?? '', position })), { onConflict: 'id' })
  if (error != null) {
    console.error('[reorderLandingSections upsert]', error.message)
    return fail(`The order could not be saved. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_pages', operation: 'UPDATE', record_id: pageId,
    old_data: { section_order: oldOrder }, new_data: { section_order: orderedIds }, changed_by: by.userId,
  })
  await refresh(by, page)
  return { success: true, changed: true }
}

export async function deleteLandingSection(by: CmsWriter, sectionId: string): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(sectionId).success) return fail('Unknown section')

  const db = createServiceClient()
  const { data: current, error: readError } = await db.from('landing_sections').select('*').eq('id', sectionId).maybeSingle()
  if (readError != null) {
    console.error('[deleteLandingSection read]', readError.message)
    return fail(`The section could not be deleted. ${AGAIN}`)
  }
  if (current == null) return fail('The section was not found. Reload and try again.')

  const page = await readPage(current.page_id)
  if (page === 'error' || page == null) return fail(`The section could not be deleted. ${AGAIN}`)

  // tj 2026-12-16: a live offer page keeps a visible inquiry form.
  const loss = await liveOfferFormLoss(current.page_id, sectionId)
  if (loss === 'error') return fail(`The section could not be deleted. ${AGAIN}`)
  if (loss) return fail(LIVE_OFFER_FORM_REFUSAL)

  const { error } = await db.from('landing_sections').delete().eq('id', sectionId)
  if (error != null) {
    console.error('[deleteLandingSection delete]', error.message)
    return fail(`The section could not be deleted. ${AGAIN}`)
  }
  // The whole section as it was, so a deleted one can be put back by hand from the audit row.
  const row: Json = {
    page_id: current.page_id, type: current.type, position: current.position, visible: current.visible,
    background: current.background, eyebrow: current.eyebrow, heading: current.heading,
    subtitle: current.subtitle, body: current.body, photos: current.photos, items: current.items,
    form_texts: current.form_texts, shared_section_id: current.shared_section_id,
  }
  await writeAudit({ table_name: 'landing_sections', operation: 'DELETE', record_id: sectionId, old_data: row, new_data: null, changed_by: by.userId })
  await refresh(by, page)
  return { success: true, changed: true }
}

// ─── Shared sections (FA-7.12) ─────────────────────────────────────────────────

const SharedNameSchema = z.string().trim().min(1, 'Give the shared section a name').max(80, 'A name is at most 80 characters')

type ContentColumns = {
  eyebrow: string | null
  heading: string | null
  subtitle: string | null
  body: string | null
  photos: Json
  items: Json
  form_texts: Json
}

/** What a new reference row holds of content: nothing (CHECK landing_sections_shared_has_no_content). */
const NO_CONTENT: ContentColumns = { eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], form_texts: {} }

function contentColumnsOf(row: ContentColumns): ContentColumns {
  return { eyebrow: row.eyebrow, heading: row.heading, subtitle: row.subtitle, body: row.body, photos: row.photos, items: row.items, form_texts: row.form_texts }
}

/** Every page with a section pointing at the shared section (hidden ones too), once each. */
async function pagesUsing(sharedSectionId: string): Promise<PageRef[] | 'error'> {
  const { data, error } = await createServiceClient()
    .from('landing_sections').select(`landing_pages!inner(${PAGE_REF})`).eq('shared_section_id', sharedSectionId)
  if (error != null) {
    console.error('[landing shared pages]', error.message)
    return 'error'
  }
  const pages = new Map<string, PageRef>()
  for (const row of data ?? []) pages.set(row.landing_pages.id, row.landing_pages)
  // In label order, so the refusal message, the audit row and the panel list name the pages alike.
  return [...pages.values()].sort((a, b) => pageLabel(a).localeCompare(pageLabel(b)))
}

function pageLabel(page: PageRef): string {
  return landingPagePath({ ...landingPageAddressOf(page), experienceSlug: page.experience_pages?.slug ?? null }) ?? page.id
}

async function refreshShared(by: CmsWriter, sharedSectionId: string, pages: PageRef[]): Promise<void> {
  await by.changed({ type: 'pages', pages: pages.map(changedPage), sharedSectionId })
}

/** A photo object (the landingPhotoInputSchema shape) with its path replaced from `moved`, anywhere in `value`. */
function withPhotoPaths(value: Json, moved: ReadonlyMap<string, string>): Json {
  if (Array.isArray(value)) return value.map(v => withPhotoPaths(v, moved))
  if (value != null && typeof value === 'object') {
    const o = value as { [key: string]: Json | undefined }
    if (typeof o.path === 'string' && typeof o.alt === 'string' && typeof o.focus === 'string') {
      return { ...o, path: moved.get(o.path) ?? o.path } as Json
    }
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === undefined ? null : withPhotoPaths(v, moved)])) as Json
  }
  return value
}

/**
 * A copy of every photo of the content into `folder` of the `landing` bucket (a fresh name each,
 * never overwriting), and the content with the new paths — so the new owner never draws a file the
 * old owner may drop. A photo already directly in `folder` stays. Null when a copy fails: nothing
 * else has been written then (a file already copied stays, unused).
 */
async function copyPhotosInto(content: { photos: Json; items: Json }, folder: string): Promise<{ photos: Json; items: Json } | null> {
  const storage = createServiceClient().storage.from(LANDING_BUCKET)
  const moved = new Map<string, string>()
  for (const { path } of photosIn([content.photos, content.items])) {
    if (moved.has(path) || (path.startsWith(folder) && !path.slice(folder.length).includes('/'))) continue
    const name = path.slice(path.lastIndexOf('/') + 1)
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : ''
    const target = `${folder}${crypto.randomUUID()}${ext}`
    const { error } = await storage.copy(path, target)
    if (error != null) {
      console.error('[landing shared copy photo]', path, error.message)
      return null
    }
    moved.set(path, target)
  }
  return { photos: withPhotoPaths(content.photos, moved), items: withPhotoPaths(content.items, moved) }
}

/** A new, empty shared section of a type that may be shared; its content is filled in its editor. */
export async function createSharedSection(by: CmsWriter, payload: { name: string; type: string }): Promise<LandingActionResult> {
  const parsed = z.object({ name: SharedNameSchema, type: z.string().min(1).max(40) }).safeParse(payload)
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error))
  if (sectionSchema(parsed.data.type) == null) return fail(`Unknown section type "${parsed.data.type}"`)
  const refusal = sharingRefusal(parsed.data.type)
  if (refusal != null) return fail(`This type cannot be shared. ${refusal}`)

  const { data: created, error } = await createServiceClient()
    .from('landing_shared_sections').insert({ name: parsed.data.name, type: parsed.data.type }).select('id').single()
  if (error != null || created == null) {
    console.error('[createSharedSection insert]', error?.message)
    return fail(`The shared section could not be created. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_shared_sections', operation: 'INSERT', record_id: created.id,
    old_data: null, new_data: { name: parsed.data.name, type: parsed.data.type }, changed_by: by.userId,
  })
  await by.changed({ type: 'shared-list' })
  return { success: true, changed: true, sharedSectionId: created.id }
}

/**
 * The shared section's name and content. The content is checked by its type's schema for every kind
 * of page that uses it (an unused one: the `page` kind's, the strictest), its photos must sit in
 * shared/<id>/, and its guide / offer pointers must be active. Every page using it is refreshed.
 */
export async function saveSharedSection(
  by: CmsWriter,
  sharedSectionId: string,
  payload: { name: string; content: LandingSectionPayload['content'] },
): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(sharedSectionId).success) return fail('Unknown shared section')
  const parsed = z.object({ name: SharedNameSchema, content: landingSectionPayloadSchema.shape.content }).safeParse(payload)
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error))

  const db = createServiceClient()
  const { data: current, error: readError } = await db.from('landing_shared_sections').select('*').eq('id', sharedSectionId).maybeSingle()
  if (readError != null) {
    console.error('[saveSharedSection read]', readError.message)
    return fail(`The shared section could not be saved. ${AGAIN}`)
  }
  if (current == null) return fail('The shared section was not found. Reload and try again.')
  const refusal = sharingRefusal(current.type)
  if (refusal != null) return fail(`This type cannot be shared. ${refusal}`)

  const pages = await pagesUsing(sharedSectionId)
  if (pages === 'error') return fail(`The shared section could not be saved. ${AGAIN}`)

  // The shared part of a type with own lists may hold no guide: each page names its own (FA-7.25).
  const kinds = OWN_LIST_SECTION_TYPES.has(current.type) ? ['experience'] : pages.length === 0 ? ['page'] : [...new Set(pages.map(p => p.kind))]
  let out: Record<string, unknown> = {}
  for (const kind of kinds) {
    const schema = sectionSchema(current.type, kind)
    if (schema == null) return fail(`Unknown section type "${current.type}"`)
    const content = schema.safeParse(sectionContentForSave(parsed.data.content))
    if (!content.success) return fail('Some fields need fixing.', fieldErrorsOf(content.error, 'content'))
    out = (content.data ?? {}) as Record<string, unknown>
  }

  const folder = sharedSectionPhotoFolder(sharedSectionId)
  const foreign: FieldErrors = {}
  for (const p of photosIn(out)) {
    if (!p.path.startsWith(folder)) foreign[['content', p.at].filter(Boolean).join('.')] = 'This photo is not in this shared section’s library — use “Replace” to upload it here.'
  }
  if (Object.keys(foreign).length > 0) return fail('Some fields need fixing.', foreign)

  let badRefs: FieldErrors
  try {
    badRefs = await invalidLandingReferences(referencesIn(out, ['content']))
  } catch (err) {
    console.error('[saveSharedSection references]', err instanceof Error ? err.message : err)
    return fail(`The shared section could not be saved. ${AGAIN}`)
  }
  if (Object.keys(badRefs).length > 0) return fail('Some fields need fixing.', badRefs)

  const columns = {
    name: parsed.data.name,
    eyebrow: textOf(out.eyebrow),
    heading: textOf(out.heading),
    subtitle: textOf(out.subtitle),
    body: textOf(out.body),
    photos: listOf(out.photos),
    items: listOf(out.items),
    form_texts: textsOf(out.form_texts),
  }
  const before = { name: current.name, ...contentColumnsOf(current) }
  const diff = auditDiff<keyof typeof before>(before, columns)
  if (diff == null) return { success: true, changed: false, sharedSectionId }

  const { error } = await db.from('landing_shared_sections').update(columns).eq('id', sharedSectionId)
  if (error != null) {
    console.error('[saveSharedSection update]', error.message)
    return fail(`The shared section could not be saved. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_shared_sections', operation: 'UPDATE', record_id: sharedSectionId,
    old_data: { ...(diff.old_data as Record<string, Json>), pages: pages.map(pageLabel) },
    new_data: diff.new_data,
    changed_by: by.userId,
  })
  await refreshShared(by, sharedSectionId, pages)
  return { success: true, changed: true, sharedSectionId }
}

/** Delete a shared section no page uses; one in use is refused with the pages named. Its photos stay in Storage. */
export async function deleteSharedSection(by: CmsWriter, sharedSectionId: string): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(sharedSectionId).success) return fail('Unknown shared section')

  const db = createServiceClient()
  const { data: current, error: readError } = await db.from('landing_shared_sections').select('*').eq('id', sharedSectionId).maybeSingle()
  if (readError != null) {
    console.error('[deleteSharedSection read]', readError.message)
    return fail(`The shared section could not be deleted. ${AGAIN}`)
  }
  if (current == null) return fail('The shared section was not found. Reload and try again.')

  const pages = await pagesUsing(sharedSectionId)
  if (pages === 'error') return fail(`The shared section could not be deleted. ${AGAIN}`)
  const inUse = (list: PageRef[]) =>
    fail(`It is used on ${list.length} page${list.length === 1 ? '' : 's'}: ${list.map(pageLabel).join(', ')}. Remove it from ${list.length === 1 ? 'that page' : 'those pages'} or detach it there first.`)
  if (pages.length > 0) return inUse(pages)

  const { error } = await db.from('landing_shared_sections').delete().eq('id', sharedSectionId)
  if (error != null) {
    // 23503: a page started using it meanwhile (landing_sections_shared_section_fkey is RESTRICT).
    if (error.code === '23503') {
      const now = await pagesUsing(sharedSectionId)
      if (now !== 'error' && now.length > 0) return inUse(now)
    }
    console.error('[deleteSharedSection delete]', error.message)
    return fail(`The shared section could not be deleted. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_shared_sections', operation: 'DELETE', record_id: sharedSectionId,
    old_data: { name: current.name, type: current.type, ...contentColumnsOf(current) }, new_data: null, changed_by: by.userId,
  })
  await by.changed({ type: 'shared-list' })
  return { success: true, changed: true }
}

/** "Add shared section": a reference at the end of the page; like any new section it starts hidden. */
export async function addSharedSectionToPage(by: CmsWriter, pageId: string, sharedSectionId: string): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  if (!IdSchema.safeParse(sharedSectionId).success) return fail('Unknown shared section')

  const page = await readPage(pageId)
  if (page === 'error') return fail(`The section could not be added. ${AGAIN}`)
  if (page == null) return fail('The page was not found. Reload and try again.')

  const db = createServiceClient()
  const { data: shared, error: sharedError } = await db.from('landing_shared_sections').select('id, type').eq('id', sharedSectionId).maybeSingle()
  if (sharedError != null) {
    console.error('[addSharedSectionToPage read]', sharedError.message)
    return fail(`The section could not be added. ${AGAIN}`)
  }
  if (shared == null) return fail('The shared section was not found. Reload and try again.')
  const refusal = sharingRefusal(shared.type)
  if (refusal != null) return fail(`This type cannot be shared. ${refusal}`)

  const { data: existing, error: posError } = await db.from('landing_sections').select('position').eq('page_id', pageId)
  if (posError != null) {
    console.error('[addSharedSectionToPage positions]', posError.message)
    return fail(`The section could not be added. ${AGAIN}`)
  }
  if ((existing ?? []).length >= SECTIONS_MAX) return fail(`A page holds at most ${SECTIONS_MAX} sections.`)
  const position = (existing ?? []).reduce((max, s) => Math.max(max, s.position), -1) + 1

  const row = { page_id: pageId, type: shared.type, shared_section_id: shared.id, position, visible: false, background: 'cream', ...NO_CONTENT }
  const { data: created, error } = await db.from('landing_sections').insert(row).select('id').single()
  if (error != null || created == null) {
    console.error('[addSharedSectionToPage insert]', error?.message)
    return fail(`The section could not be added. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_sections', operation: 'INSERT', record_id: created.id,
    old_data: null, new_data: { page_id: pageId, type: shared.type, shared_section_id: shared.id, position, visible: false, background: 'cream' }, changed_by: by.userId,
  })
  await refreshShared(by, shared.id, [page])
  return { success: true, changed: true, sectionId: created.id, sharedSectionId: shared.id }
}

/**
 * "Save as shared": the page's own section becomes a new shared section (its photos copied into
 * shared/<id>/) and the section points at it, keeping its position, visibility and background.
 * The page looks the same. If pointing the section at it fails, the new shared section is deleted.
 */
export async function saveSectionAsShared(by: CmsWriter, sectionId: string, name: string): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(sectionId).success) return fail('Unknown section')
  const parsedName = SharedNameSchema.safeParse(name)
  if (!parsedName.success) return fail('Some fields need fixing.', fieldErrorsOf(parsedName.error, 'name'))

  const db = createServiceClient()
  const { data: current, error: readError } = await db.from('landing_sections').select('*').eq('id', sectionId).maybeSingle()
  if (readError != null) {
    console.error('[saveSectionAsShared read]', readError.message)
    return fail(`The section could not be shared. ${AGAIN}`)
  }
  if (current == null) return fail('The section was not found. Reload and try again.')
  if (current.shared_section_id != null) return fail('This section is already shared.')
  const refusal = sharingRefusal(current.type)
  if (refusal != null) return fail(`This type cannot be shared. ${refusal}`)

  const page = await readPage(current.page_id)
  if (page === 'error' || page == null) return fail(`The section could not be shared. ${AGAIN}`)

  const sharedId = crypto.randomUUID()
  const copied = await copyPhotosInto(current, sharedSectionPhotoFolder(sharedId))
  if (copied == null) return fail(`The section’s photos could not be copied. ${AGAIN}`)

  const content = { ...contentColumnsOf(current), ...copied }
  const { error: insertError } = await db
    .from('landing_shared_sections').insert({ id: sharedId, name: parsedName.data, type: current.type, ...content })
  if (insertError != null) {
    console.error('[saveSectionAsShared insert]', insertError.message)
    return fail(`The section could not be shared. ${AGAIN}`)
  }
  const { error: updateError } = await db.from('landing_sections').update({ shared_section_id: sharedId, ...NO_CONTENT }).eq('id', sectionId)
  if (updateError != null) {
    console.error('[saveSectionAsShared update]', updateError.message)
    const { error: undoError } = await db.from('landing_shared_sections').delete().eq('id', sharedId)
    if (undoError != null) console.error('[saveSectionAsShared undo]', undoError.message)
    return fail(`The section could not be shared. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_shared_sections', operation: 'INSERT', record_id: sharedId,
    old_data: null, new_data: { name: parsedName.data, type: current.type, from_section: sectionId, ...content }, changed_by: by.userId,
  })
  await writeAudit({
    table_name: 'landing_sections', operation: 'UPDATE', record_id: sectionId,
    old_data: { shared_section_id: null, ...contentColumnsOf(current) }, new_data: { shared_section_id: sharedId }, changed_by: by.userId,
  })
  await refreshShared(by, sharedId, [page])
  return { success: true, changed: true, sectionId, sharedSectionId: sharedId }
}

/**
 * "Detach": the section gets its own copy of the shared content, its photos copied into the page's
 * folder, and stops pointing at the shared section — later edits or a delete of it leave this page alone.
 */
export async function detachSharedSection(by: CmsWriter, sectionId: string): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(sectionId).success) return fail('Unknown section')

  const db = createServiceClient()
  const { data: current, error: readError } = await db
    .from('landing_sections').select('id, page_id, shared_section_id, items').eq('id', sectionId).maybeSingle()
  if (readError != null) {
    console.error('[detachSharedSection read]', readError.message)
    return fail(`The section could not be detached. ${AGAIN}`)
  }
  if (current == null) return fail('The section was not found. Reload and try again.')
  if (current.shared_section_id == null) return fail('This section is not shared — it already has its own content.')

  const { data: shared, error: sharedError } = await db.from('landing_shared_sections').select('*').eq('id', current.shared_section_id).maybeSingle()
  if (sharedError != null || shared == null) {
    console.error('[detachSharedSection shared]', sharedError?.message)
    return fail(`The section could not be detached. ${AGAIN}`)
  }
  const page = await readPage(current.page_id)
  if (page === 'error' || page == null) return fail(`The section could not be detached. ${AGAIN}`)
  const folder = landingPhotoFolder(landingPageAddressOf(page))
  if (folder == null) return fail(`The section could not be detached. ${AGAIN}`)

  const copied = await copyPhotosInto(shared, folder)
  if (copied == null) return fail(`The section’s photos could not be copied. ${AGAIN}`)
  const content = { ...contentColumnsOf(shared), ...copied }
  // As the page drew it: its own list first, then the shared one (FA-7.25).
  if (Array.isArray(current.items) && Array.isArray(content.items)) content.items = [...current.items, ...content.items]

  // One statement: the reference and the content change together (CHECK: never both, never neither half-way).
  const { error } = await db.from('landing_sections').update({ shared_section_id: null, ...content }).eq('id', sectionId).eq('shared_section_id', shared.id)
  if (error != null) {
    console.error('[detachSharedSection update]', error.message)
    return fail(`The section could not be detached. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_sections', operation: 'UPDATE', record_id: sectionId,
    old_data: { shared_section_id: shared.id }, new_data: { shared_section_id: null, ...content }, changed_by: by.userId,
  })
  await refreshShared(by, shared.id, [page])
  return { success: true, changed: true, sectionId }
}

/**
 * A page's own list on a reference, checked as the page draws it — with the shared section's texts and
 * its list after the page's: the type's limits (how many questions, at least one guide) hold for the
 * whole, and an error names the page's own row.
 */
async function ownListForSave(
  type: string,
  pageKind: string,
  sharedSectionId: string,
  items: unknown[],
): Promise<{ ok: true; items: Json } | { ok: false; result: LandingActionResult }> {
  const refuse = (error: string, fieldErrors?: FieldErrors) => ({ ok: false as const, result: fail(error, fieldErrors) })
  const schema = sectionSchema(type, pageKind)
  if (schema == null || !OWN_LIST_SECTION_TYPES.has(type)) return refuse('This shared section has no list of its own on a page.')

  const { data: shared, error } = await createServiceClient().from('landing_shared_sections').select('*').eq('id', sharedSectionId).maybeSingle()
  if (error != null || shared == null) {
    console.error('[ownListForSave shared]', error?.message)
    return refuse(`The section could not be saved. ${AGAIN}`)
  }
  const sharedItems = Array.isArray(shared.items) ? shared.items : []
  const content = schema.safeParse(sectionContentForSave({ ...contentColumnsOf(shared), items: [...items, ...sharedItems] } as LandingSectionPayload['content']))
  if (!content.success) return refuse('Some fields need fixing.', fieldErrorsOf(content.error, 'content'))
  const own = (listOf((content.data as Record<string, unknown>).items) as Json[]).slice(0, items.length)

  try {
    const badRefs = await invalidLandingReferences(referencesIn(own, ['content', 'items']))
    if (Object.keys(badRefs).length > 0) return refuse('Some fields need fixing.', badRefs)
  } catch (err) {
    console.error('[ownListForSave references]', err instanceof Error ? err.message : err)
    return refuse(`The section could not be saved. ${AGAIN}`)
  }
  return { ok: true, items: own }
}

const PlacementSchema = z.object({
  background: landingSectionPayloadSchema.shape.background,
  visible: z.boolean(),
  items: z.array(z.unknown()).optional(),
})

/**
 * What stays the page's own on a reference: its background and visibility (FA-7.11 contract) and, for a
 * type with own lists, its own guides / questions (FA-7.25). `items` left out = the list is not touched.
 */
export async function saveSharedSectionPlacement(
  by: CmsWriter,
  sectionId: string,
  payload: { background: string; visible: boolean; items?: FormValue[] },
): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(sectionId).success) return fail('Unknown section')
  const parsed = PlacementSchema.safeParse(payload)
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error))

  const db = createServiceClient()
  const { data: current, error: readError } = await db
    .from('landing_sections').select('id, page_id, type, background, visible, items, shared_section_id').eq('id', sectionId).maybeSingle()
  if (readError != null) {
    console.error('[saveSharedSectionPlacement read]', readError.message)
    return fail(`The section could not be saved. ${AGAIN}`)
  }
  if (current == null) return fail('The section was not found. Reload and try again.')
  if (current.shared_section_id == null) return fail('This section has its own content — save it with “Save section”.')

  const page = await readPage(current.page_id)
  if (page === 'error' || page == null) return fail(`The section could not be saved. ${AGAIN}`)

  let items = current.items
  if (parsed.data.items != null) {
    const own = await ownListForSave(current.type, page.kind, current.shared_section_id, parsed.data.items)
    if (!own.ok) return own.result
    items = own.items
  }
  const columns = { background: parsed.data.background, visible: parsed.data.visible, items }
  const diff = auditDiff<keyof typeof columns>({ background: current.background, visible: current.visible, items: current.items }, columns)
  if (diff == null) return { success: true, changed: false, sectionId }

  const { error } = await db.from('landing_sections').update(columns).eq('id', sectionId)
  if (error != null) {
    console.error('[saveSharedSectionPlacement update]', error.message)
    return fail(`The section could not be saved. ${AGAIN}`)
  }
  await writeAudit({ table_name: 'landing_sections', operation: 'UPDATE', record_id: sectionId, ...diff, changed_by: by.userId })
  await refresh(by, page)
  return { success: true, changed: true, sectionId }
}

/**
 * The page's season calendar (FA-7.12): one of its own hub's (the database's key enforces it too), or
 * null for the hub's default.
 */
export async function setLandingPageSeasonCalendar(by: CmsWriter, pageId: string, calendarId: string | null): Promise<LandingActionResult> {
  if (!IdSchema.safeParse(pageId).success) return fail('Unknown page')
  if (calendarId != null && !IdSchema.safeParse(calendarId).success) return fail('Unknown calendar')

  const db = createServiceClient()
  const { data: current, error: readError } = await db
    .from('landing_pages').select(`${PAGE_REF}, season_calendar_id`).eq('id', pageId).maybeSingle()
  if (readError != null) {
    console.error('[setLandingPageSeasonCalendar read]', readError.message)
    return fail(`The calendar could not be set. ${AGAIN}`)
  }
  if (current == null) return fail('The page was not found. Reload and try again.')
  if (current.season_calendar_id === calendarId) return { success: true, changed: false }

  if (calendarId != null) {
    const { data: calendar, error } = await db.from('hub_season_calendars').select('id, hub_slug, name, months, species').eq('id', calendarId).maybeSingle()
    if (error != null) {
      console.error('[setLandingPageSeasonCalendar calendar]', error.message)
      return fail(`The calendar could not be set. ${AGAIN}`)
    }
    if (calendar == null) return fail('The calendar was not found. Reload and try again.')
    if (calendar.hub_slug !== current.hub_slug) return fail(`That calendar belongs to /${calendar.hub_slug}; a page draws only a calendar of its own hub (/${current.hub_slug}).`)
    if (!calendarDrawsPicker(calendar)) return fail(`“${calendar.name}” is empty, so this page would show no month picker. ${EMPTY_CALENDAR_RULE} Fill it in first, or pick another calendar.`)
  }

  const { error } = await db.from('landing_pages').update({ season_calendar_id: calendarId }).eq('id', pageId)
  if (error != null) {
    console.error('[setLandingPageSeasonCalendar update]', error.message)
    return fail(`The calendar could not be set. ${AGAIN}`)
  }
  await writeAudit({
    table_name: 'landing_pages', operation: 'UPDATE', record_id: pageId,
    old_data: { season_calendar_id: current.season_calendar_id }, new_data: { season_calendar_id: calendarId }, changed_by: by.userId,
  })
  await refresh(by, current)
  return { success: true, changed: true }
}

// ─── Upload ────────────────────────────────────────────────────────────────────

const UploadRequestSchema = z.object({
  contentType: z.string(),
  size: z.number().int(),
})

/**
 * A signed upload URL for one new photo of the page (tj, 2026-12-06): called only after the admin
 * has picked a file. The type and size are checked here, before the URL exists (the bucket checks
 * them again on upload); the path is `<hub>/<page>/<random>.<ext>`, chosen here — the browser only
 * says what kind of file it has. No upsert: the URL can create that one object, never overwrite one.
 */
export async function requestLandingUploadUrl(
  pageId: string,
  file: { contentType: string; size: number },
): Promise<LandingUploadUrlResult> {
  if (!IdSchema.safeParse(pageId).success) return { success: false, error: 'Unknown page' }
  const checked = checkUpload(file)
  if (!checked.ok) return { success: false, error: checked.error }

  const page = await readPage(pageId)
  if (page === 'error') return { success: false, error: `The upload could not start. ${AGAIN}` }
  if (page == null) return { success: false, error: 'The page was not found. Reload and try again.' }

  const folder = landingPhotoFolder(landingPageAddressOf(page))
  if (folder == null) return { success: false, error: `The upload could not start. ${AGAIN}` }
  return issueUploadUrl(folder, checked.ext)
}

/**
 * The same for one new photo of a hub's season calendar (tj 2026-12-13): the path is
 * `<hub>/_calendar/<random>.<ext>` — `_` cannot start a page slug, so it never lands in a page's folder.
 */
export async function requestHubCalendarUploadUrl(
  hubSlug: string,
  file: { contentType: string; size: number },
): Promise<LandingUploadUrlResult> {
  if (typeof hubSlug !== 'string' || getHubForSlug(hubSlug) == null) return { success: false, error: 'Unknown hub' }
  const checked = checkUpload(file)
  if (!checked.ok) return { success: false, error: checked.error }
  return issueUploadUrl(hubCalendarPhotoFolder(hubSlug), checked.ext)
}

/** The same for one new photo or PDF of a shared section (FA-7.12): into shared/<id>/ of `landing`. */
export async function requestSharedSectionUploadUrl(
  sharedSectionId: string,
  file: { contentType: string; size: number },
): Promise<LandingUploadUrlResult> {
  if (!IdSchema.safeParse(sharedSectionId).success) return { success: false, error: 'Unknown shared section' }
  const checked = checkUpload(file)
  if (!checked.ok) return { success: false, error: checked.error }
  const { data, error } = await createServiceClient().from('landing_shared_sections').select('id').eq('id', sharedSectionId).maybeSingle()
  if (error != null) {
    console.error('[requestSharedSectionUploadUrl read]', error.message)
    return { success: false, error: `The upload could not start. ${AGAIN}` }
  }
  if (data == null) return { success: false, error: 'The shared section was not found. Reload and try again.' }
  return issueUploadUrl(sharedSectionPhotoFolder(sharedSectionId), checked.ext)
}

/** The type and size, checked before any URL exists (the bucket checks them again on upload). */
function checkUpload(file: { contentType: string; size: number }): { ok: true; ext: string } | { ok: false; error: string } {
  const parsed = UploadRequestSchema.safeParse(file)
  if (!parsed.success) return { ok: false, error: 'The file could not be read.' }
  // A photo, or a plan's offer PDF (design pass 9) — the bucket's own MIME list allows both.
  const isPdf = parsed.data.contentType === LANDING_PDF_TYPE
  if (!isPdf && !Object.hasOwn(LANDING_UPLOAD_TYPES, parsed.data.contentType)) {
    return { ok: false, error: 'Use a JPG, PNG or WebP photo, or a PDF.' }
  }
  if (parsed.data.size <= 0 || parsed.data.size > LANDING_UPLOAD_MAX_BYTES) {
    return { ok: false, error: isPdf ? 'The PDF must be at most 10 MB.' : 'The photo must be at most 10 MB.' }
  }
  return { ok: true, ext: isPdf ? 'pdf' : LANDING_UPLOAD_TYPES[parsed.data.contentType as LandingUploadType] }
}

/** A signed upload URL for one new object in `folder`, never upsert. */
async function issueUploadUrl(folder: string, ext: string): Promise<LandingUploadUrlResult> {
  const path = `${folder}${crypto.randomUUID()}.${ext}`
  const { data, error } = await createServiceClient().storage.from(LANDING_BUCKET).createSignedUploadUrl(path, { upsert: false })
  if (error != null || data == null) {
    console.error('[landing upload url]', error?.message)
    return { success: false, error: `The upload could not start. ${AGAIN}` }
  }
  return { success: true, path, token: data.token, url: landingPhotoUrl(env.NEXT_PUBLIC_SUPABASE_URL, path) }
}
