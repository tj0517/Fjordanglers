'use server'

/**
 * Admin panel actions for pages built from sections (FA-7.02). Only an admin writes:
 * `requireAdmin()` is the first await of every action, then the service role — the browser keys
 * have no write path to `landing_pages` / `landing_sections` (RLS: read-only) nor to the `landing`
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
 * A section's content is validated by its type's schema (section-types.ts) — the schema the page
 * renders with — and a refusal names the field (`fieldErrors`). Every photo must have alt text and
 * must sit in the page's own folder of the `landing` bucket (the per-page library, O-41).
 *
 * Every change records one `audit_log` row (the hubs/blog pattern): written after the change; if it
 * fails the failure is logged and the save stands — a lost audit row must not undo an edit. A save
 * that changes nothing writes nothing.
 *
 * Every change expires the landing cache at once: `updateTag` (Next 16 — the server-action form of
 * an immediate `revalidateTag`; `revalidateTag(tag, 'max')` would serve the old page once more) plus
 * the page, its preview, the sitemap and the panel's own pages.
 *
 * Uploads (tj, 2026-12-06, option A): the browser uploads with a signed upload URL this file issues
 * after `requireAdmin()`, for exactly one path the server chooses, only once the admin has picked a
 * file, never with upsert — the URL can create that one object and nothing else (it lives 2 h, fixed
 * by Supabase). The file never passes through this server.
 */

import { revalidatePath, updateTag } from 'next/cache'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/server'
import { CACHE_TAG_LANDING } from '@/lib/supabase/landing-queries'
import { invalidLandingReferences } from '@/lib/supabase/landing-admin'
import { LIVE_OFFER_FORM_REFUSAL, liveOfferFormLoss } from '@/lib/supabase/landing-experience'
import type { Json } from '@/lib/supabase/database.types'
import { requireAdmin } from '@/lib/auth/guards'
import { env } from '@/lib/env'
import { landingPageAddressOf, landingPagePath, landingPhotoFolder } from '@/lib/landing/page'
import { getHubForSlug } from '@/lib/destinations'
import { sectionSchema } from '@/lib/landing/section-types'
import {
  LANDING_BUCKET,
  LANDING_UPLOAD_MAX_BYTES,
  LANDING_UPLOAD_TYPES,
  LANDING_PDF_TYPE,
  landingPhotoUrl,
  type LandingUploadType,
} from '@/lib/landing/photo'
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
  type LandingPagePayload,
  type LandingSectionPayload,
} from '@/lib/landing/editor'

export type LandingActionResult =
  | { success: true; changed: boolean; sectionId?: string }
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
  table_name: 'landing_pages' | 'landing_sections'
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

/** Everything that may hold the page as it was: the data cache, the page, its preview, the sitemap, the panel. */
function refresh(page: PageRef): void {
  updateTag(CACHE_TAG_LANDING)
  const path = landingPagePath({ ...landingPageAddressOf(page), experienceSlug: page.experience_pages?.slug ?? null })
  if (path != null) {
    revalidatePath(path)
    revalidatePath(`${path}/preview`)
  }
  revalidatePath('/sitemap.xml')
  revalidatePath('/admin/pages')
  revalidatePath(`/admin/pages/${page.id}`)
}

/** Photos outside the page's own folder → a message at each one's field. */
function foreignPhotos(photos: { path: string; at: string }[], page: PageRef, prefix: string): FieldErrors | null {
  const folder = landingPhotoFolder(landingPageAddressOf(page))
  const errors: FieldErrors = {}
  for (const p of photos) {
    if (folder == null || !p.path.startsWith(folder)) errors[[prefix, p.at].filter(Boolean).join('.')] = 'This photo is not in this page’s library — use “Replace” to upload it here.'
  }
  return Object.keys(errors).length === 0 ? null : errors
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export async function saveLandingPage(pageId: string, payload: LandingPagePayload): Promise<LandingActionResult> {
  const { userId } = await requireAdmin()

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

  const foreign = foreignPhotos(
    parsed.data.heroGallery.map((p, i) => ({ path: p.path, at: String(i) })),
    current,
    'heroGallery',
  )
  if (foreign != null) return fail('Some fields need fixing.', foreign)

  const columns = landingPageColumns(parsed.data)
  // FA-7.13 (tj 2026-12-16): an offer's page is switched old / new only in the experience panel
  // (setExperienceCmsLive) — the form's `visible` is ignored and the stored value kept, so SEO and the
  // hero still save on a hidden and on a live page alike.
  if (current.kind === 'experience') columns.visible = current.visible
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
  }
  const diff = auditDiff<keyof typeof before>(before, columns)
  if (diff == null) return { success: true, changed: false }

  const { data, error } = await db.from('landing_pages').update(columns).eq('id', pageId).select('id')
  if (error != null) {
    console.error('[saveLandingPage update]', error.message)
    return fail(`The page could not be saved. ${AGAIN}`)
  }
  if ((data ?? []).length === 0) return fail('The page was not found. Reload and try again.')

  await writeAudit({ table_name: 'landing_pages', operation: 'UPDATE', record_id: pageId, ...diff, changed_by: userId })
  refresh(current)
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
  pageId: string,
  sectionId: string | null,
  payload: LandingSectionPayload,
): Promise<LandingActionResult> {
  const { userId } = await requireAdmin()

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

  const foreign = foreignPhotos(photosIn(content.data), page, 'content')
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
      old_data: null, new_data: { page_id: pageId, type: parsed.data.type, position, ...columns }, changed_by: userId,
    })
    refresh(page)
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
  await writeAudit({ table_name: 'landing_sections', operation: 'UPDATE', record_id: sectionId, ...diff, changed_by: userId })
  refresh(page)
  return { success: true, changed: true, sectionId }
}

export async function setLandingSectionVisible(sectionId: string, visible: boolean): Promise<LandingActionResult> {
  const { userId } = await requireAdmin()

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
    old_data: { visible: current.visible }, new_data: { visible }, changed_by: userId,
  })
  refresh(page)
  return { success: true, changed: true, sectionId }
}

/**
 * The page's sections in the order given — every one of them, each once. Written as one statement
 * (an upsert on `id`): the (page_id, position) unique constraint is DEFERRABLE, so it is checked at
 * the end of the statement and two sections can swap places; the statement is atomic, so a failed
 * reorder leaves the old order. One audit row on the page: the order before and after.
 */
export async function reorderLandingSections(pageId: string, orderedIds: string[]): Promise<LandingActionResult> {
  const { userId } = await requireAdmin()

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
    old_data: { section_order: oldOrder }, new_data: { section_order: orderedIds }, changed_by: userId,
  })
  refresh(page)
  return { success: true, changed: true }
}

export async function deleteLandingSection(sectionId: string): Promise<LandingActionResult> {
  const { userId } = await requireAdmin()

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
    form_texts: current.form_texts,
  }
  await writeAudit({ table_name: 'landing_sections', operation: 'DELETE', record_id: sectionId, old_data: row, new_data: null, changed_by: userId })
  refresh(page)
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
  await requireAdmin()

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
  await requireAdmin()

  if (typeof hubSlug !== 'string' || getHubForSlug(hubSlug) == null) return { success: false, error: 'Unknown hub' }
  const checked = checkUpload(file)
  if (!checked.ok) return { success: false, error: checked.error }
  return issueUploadUrl(hubCalendarPhotoFolder(hubSlug), checked.ext)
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
