/**
 * The writes of client reviews (FA-1.68), one copy for both panels (FA-A.39). The caller has checked who
 * is asking — `requireAdmin()` in the old panel, `requireStaff()` in the new one — and says it with a
 * `CmsWriter`, whose `changed` refreshes the site. Every write leaves an `audit_log` row with that person.
 *
 * Server only.
 */
import { z } from 'zod'
import type { CmsWriter } from './cms/writer'
import type { TablesInsert } from './database.types'
import { env } from './env'
import { createServiceClient } from './server'
import { layoutOfPhoto, type PhotoLayout } from './shared/content-photos'
import { isTestimonialPhotoUrl, testimonialConstraintMessage, TestimonialPayloadSchema } from './shared/testimonials'

export type TestimonialActionResult = { success: true } | { success: false; error: string }

const IdSchema = z.uuid()
const NOT_FOUND = 'Review not found'
const fail = (error: string): TestimonialActionResult => ({ success: false, error })

function dbFailure(context: string, message: string): TestimonialActionResult {
  const human = testimonialConstraintMessage(message)
  if (human != null) return fail(human)
  console.error(`[${context}]`, message)
  return fail('The review could not be saved. Try again, and tell a developer if it keeps happening.')
}

const COLUMNS = `
  id, quote, author_name, author_country, trip_country, rating, photo_url, photo_layout, source, source_url,
  consent_confirmed_at, consent_note, is_active, sort_order, inquiry_id` as const

const readRow = (id: string) => createServiceClient().from('testimonials').select(COLUMNS).eq('id', id).maybeSingle()
type Row = NonNullable<Awaited<ReturnType<typeof readRow>>['data']>

/** Only what changed, before and after. Never throws: a lost audit row must not undo a save. */
async function audit(by: CmsWriter, before: Row | null, after: Row): Promise<void> {
  const keys = (Object.keys(after) as (keyof Row)[]).filter(key => key !== 'id' && (before == null || before[key] !== after[key]))
  if (keys.length === 0) return
  const pick = (row: Row) => Object.fromEntries(keys.map(key => [key, row[key]]))
  try {
    const { error } = await createServiceClient().from('audit_log').insert({
      table_name: 'testimonials', operation: before == null ? 'INSERT' : 'UPDATE', record_id: after.id,
      old_data: before == null ? null : pick(before), new_data: pick(after), changed_by: by.userId,
    })
    if (error != null) console.error('[testimonials audit] insert failed:', error.message)
  } catch (err) {
    console.error('[testimonials audit] failed:', err instanceof Error ? err.message : err)
  }
}

async function stored(by: CmsWriter, before: Row | null, after: Row): Promise<TestimonialActionResult> {
  await audit(by, before, after)
  await by.changed({ type: 'testimonials' })
  return { success: true }
}

/** The form's own choice; else as it was while the photo stays; else from the shape of the new photo. */
function layoutFor(photo: string | null, chosen: PhotoLayout | undefined, current: Row | null): string {
  if (photo == null) return 'horizontal'
  return chosen ?? (current?.photo_url === photo ? current.photo_layout : layoutOfPhoto(photo) ?? 'horizontal')
}

/** `id` null: a new review, at the end of the list; someone moves it up from there. */
export async function saveTestimonial(by: CmsWriter, id: string | null, payload: unknown): Promise<TestimonialActionResult> {
  if (id != null && !IdSchema.safeParse(id).success) return fail('Invalid review id')
  const parsed = TestimonialPayloadSchema.safeParse(payload)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Validation error')
  const { consent_confirmed, photo_layout, ...values } = parsed.data

  const supabase = createServiceClient()
  let current: Row | null = null
  if (id != null) {
    const { data, error } = await readRow(id)
    if (error != null) return dbFailure('saveTestimonial read', error.message)
    if (data == null) return fail(NOT_FOUND)
    current = data
  }
  if (values.photo_url != null && values.photo_url !== current?.photo_url && !isTestimonialPhotoUrl(values.photo_url, env.NEXT_PUBLIC_SUPABASE_URL)) {
    return fail('The photo must be uploaded with the photo field')
  }

  const columns = {
    ...values,
    photo_layout: layoutFor(values.photo_url, photo_layout, current),
    // A direct review carries no link — the field is hidden in the form.
    source_url: values.source === 'trustpilot' ? values.source_url : null,
    // Ticked and already recorded → the original moment; ticked now → now; unticked → none.
    consent_confirmed_at: consent_confirmed ? (current?.consent_confirmed_at ?? new Date().toISOString()) : null,
  } satisfies TablesInsert<'testimonials'>

  if (current == null) {
    const { data: last, error: lastError } = await supabase
      .from('testimonials').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle()
    if (lastError != null) return dbFailure('saveTestimonial order', lastError.message)
    const { data, error } = await supabase
      .from('testimonials').insert({ ...columns, sort_order: (last?.sort_order ?? -1) + 1 }).select(COLUMNS).single()
    return error != null ? dbFailure('saveTestimonial insert', error.message) : stored(by, null, data)
  }
  const { data, error } = await supabase.from('testimonials').update(columns).eq('id', current.id).select(COLUMNS)
  if (error != null) return dbFailure('saveTestimonial update', error.message)
  return data.length === 0 ? fail(NOT_FOUND) : stored(by, current, data[0])
}

export async function setTestimonialActive(by: CmsWriter, id: string, active: boolean): Promise<TestimonialActionResult> {
  if (!IdSchema.safeParse(id).success) return fail('Invalid review id')
  if (!z.boolean().safeParse(active).success) return fail('Invalid value')
  const { data: current, error: readError } = await readRow(id)
  if (readError != null) return dbFailure('setTestimonialActive read', readError.message)
  if (current == null) return fail(NOT_FOUND)
  const { data, error } = await createServiceClient().from('testimonials').update({ is_active: active }).eq('id', id).select(COLUMNS)
  if (error != null) return dbFailure('setTestimonialActive', error.message)
  return data.length === 0 ? fail(NOT_FOUND) : stored(by, current, data[0])
}

/**
 * Moves one review a step up or down the list (O-46 a: manual order). The whole list is renumbered
 * 0…n-1 in its new order, so rows that shared a sort_order get distinct ones. The rows are written one
 * by one: a failure half-way leaves an order that is still valid, just not the one asked for — the
 * person sees the error and moves again.
 */
export async function moveTestimonial(by: CmsWriter, id: string, direction: 'up' | 'down'): Promise<TestimonialActionResult> {
  if (!IdSchema.safeParse(id).success) return fail('Invalid review id')
  if (!z.enum(['up', 'down']).safeParse(direction).success) return fail('Invalid direction')

  const supabase = createServiceClient()
  const { data: rows, error } = await supabase.from('testimonials').select(COLUMNS).order('sort_order').order('created_at')
  if (error != null) return dbFailure('moveTestimonial read', error.message)

  const from = rows.findIndex(r => r.id === id)
  if (from === -1) return fail(NOT_FOUND)
  const to = direction === 'up' ? from - 1 : from + 1
  if (to < 0 || to >= rows.length) return { success: true }

  const ordered = [...rows]
  ;[ordered[from], ordered[to]] = [ordered[to], ordered[from]]

  let moved = false
  let failure: string | null = null
  for (const [index, row] of ordered.entries()) {
    if (row.sort_order === index) continue
    const { error: writeError } = await supabase.from('testimonials').update({ sort_order: index }).eq('id', row.id)
    if (writeError != null) { failure = writeError.message; break }
    moved = true
    await audit(by, row, { ...row, sort_order: index })
  }
  if (moved) await by.changed({ type: 'testimonials' })
  return failure == null ? { success: true } : dbFailure('moveTestimonial', failure)
}
