'use server'

/**
 * The season calendar of a hub (tj 2026-12-13, `hub_season_calendars`): the months and species tiles
 * every `where_when` section of the hub's pages draws, edited once in /admin/hubs/<slug>.
 *
 *   saveHubSeasonCalendar   create or replace the hub's default calendar (/admin/hubs; FA-7.14 removes it)
 *
 * FA-7.12 — several named calendars per hub in /admin/pages/shared:
 *   createSeasonCalendar      a new named calendar of a hub (the hub's default only when it has none)
 *   saveSeasonCalendar        one calendar's name, months and species tiles
 *   setDefaultSeasonCalendar  make a calendar the hub's default — one statement, never a hub without one
 *   deleteSeasonCalendar      refused for the default, the hub's only calendar, and one a page chose
 * The refusals are tj's (2026-12-16): a page must never silently switch to another region's months.
 *
 * FA-7.11: a hub may have several named calendars, one of them the default (tj 2026-12-15). This
 * screen edits the default — the one every page of the hub draws unless it chose another — so it
 * keeps working when FA-7.12 adds a second calendar. A new row is the default (column default).
 *
 * `requireAdmin()` is the first await, then the service role — the browser keys have no write path
 * to the table (RLS: read-only, write privileges revoked). The content is validated by the schema
 * the pages render with (hubSeasonCalendarSchema) and a refusal names the field (`fieldErrors`).
 * Every photo must have alt text and sit under the hub's own folder of the `landing` bucket.
 *
 * Every change records one `audit_log` row (the landing pattern): written after the change; a
 * failed audit is logged and the save stands. A save that changes nothing writes nothing. Every
 * change expires the landing cache at once (`updateTag`) and the hub's pages with their previews.
 */

import { revalidatePath, updateTag } from 'next/cache'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/server'
import { CACHE_TAG_LANDING } from '@/lib/supabase/landing-queries'
import type { Json } from '@/lib/supabase/database.types'
import { requireAdmin } from '@/lib/auth/guards'
import { getHubForSlug } from '@/lib/destinations'
import { landingPageAddressOf, landingPagePath } from '@/lib/landing/page'
import { hubSeasonCalendarSchema } from '@/lib/landing/section-types'
import { calendarDrawsPicker, EMPTY_CALENDAR_RULE } from '@/lib/landing/season-calendar-draws'
import { auditDiff, fieldErrorsOf, photosIn, type FieldErrors, type FormValue } from '@/lib/landing/editor'

export type HubCalendarActionResult =
  | { success: true; changed: boolean; calendarId?: string }
  | { success: false; error: string; fieldErrors?: FieldErrors }

const AGAIN = 'Try again, and tell a developer if it keeps happening.'

function fail(error: string, fieldErrors?: FieldErrors): HubCalendarActionResult {
  return fieldErrors == null ? { success: false, error } : { success: false, error, fieldErrors }
}

export async function saveHubSeasonCalendar(
  hubSlug: string,
  content: { [key: string]: FormValue },
): Promise<HubCalendarActionResult> {
  const { userId } = await requireAdmin()

  // The slug must be one of the hubs in code — before anything touches the database.
  if (typeof hubSlug !== 'string' || getHubForSlug(hubSlug) == null) return fail('Unknown hub')

  if (content == null || typeof content !== 'object') return fail('Some fields need fixing.')
  const parsed = hubSeasonCalendarSchema.safeParse({ months: content.months ?? [], species: content.species ?? [] })
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error, 'content'))

  // The hub's own photos only: anything under `<hub>/` of the landing bucket (uploads go to `<hub>/_calendar/`).
  const foreign: FieldErrors = {}
  for (const p of photosIn(parsed.data)) {
    if (!p.path.startsWith(`${hubSlug}/`)) foreign[['content', p.at].filter(Boolean).join('.')] = 'This photo is not in this hub’s library — use “Replace” to upload it here.'
  }
  if (Object.keys(foreign).length > 0) return fail('Some fields need fixing.', foreign)

  const columns = { months: parsed.data.months as Json, species: parsed.data.species as Json }
  const db = createServiceClient()

  const { data: current, error: readError } = await db
    .from('hub_season_calendars').select('id, months, species').eq('hub_slug', hubSlug).eq('is_default', true).maybeSingle()
  if (readError != null) {
    console.error('[saveHubSeasonCalendar read]', readError.message)
    return fail(`The calendar could not be saved. ${AGAIN}`)
  }

  let recordId: string
  let audit: { old_data: Json | null; new_data: Json | null }
  if (current == null) {
    const { data: created, error } = await db
      .from('hub_season_calendars').insert({ hub_slug: hubSlug, is_default: true, ...columns }).select('id').single()
    if (error != null || created == null) {
      console.error('[saveHubSeasonCalendar insert]', error?.message)
      return fail(`The calendar could not be saved. ${AGAIN}`)
    }
    recordId = created.id
    audit = { old_data: null, new_data: { hub_slug: hubSlug, ...columns } }
  } else {
    const diff = auditDiff<keyof typeof columns>({ months: current.months, species: current.species }, columns)
    if (diff == null) return { success: true, changed: false }
    const { error } = await db.from('hub_season_calendars').update(columns).eq('id', current.id)
    if (error != null) {
      console.error('[saveHubSeasonCalendar update]', error.message)
      return fail(`The calendar could not be saved. ${AGAIN}`)
    }
    recordId = current.id
    audit = diff
  }

  try {
    const { error } = await createServiceClient().from('audit_log').insert({
      table_name: 'hub_season_calendars',
      operation: current == null ? 'INSERT' : 'UPDATE',
      record_id: recordId,
      ...audit,
      changed_by: userId,
    })
    if (error != null) console.error('[hub calendar audit] insert failed:', error.message)
  } catch (err) {
    console.error('[hub calendar audit] failed:', err instanceof Error ? err.message : err)
  }

  await refresh(hubSlug)
  return { success: true, changed: true }
}

/** The landing cache, every page of the hub (any kind, at its own address) with its preview, and the panel's hub page. */
async function refresh(hubSlug: string): Promise<void> {
  updateTag(CACHE_TAG_LANDING)
  const { data, error } = await createServiceClient()
    .from('landing_pages').select('kind, hub_slug, slug, experience_id, experience_pages(slug)').eq('hub_slug', hubSlug)
  if (error != null) console.error('[hub calendar refresh]', error.message)
  for (const page of data ?? []) {
    const path = landingPagePath({ ...landingPageAddressOf(page), experienceSlug: page.experience_pages?.slug ?? null })
    if (path == null) continue
    revalidatePath(path)
    revalidatePath(`${path}/preview`)
  }
  revalidatePath(`/admin/hubs/${hubSlug}`)
  revalidatePath('/admin/pages/shared')
}

// ─── Named calendars (FA-7.12) ────────────────────────────────────────────────

const IdSchema = z.uuid()
const NameSchema = z.string().trim().min(1, 'Give the calendar a name').max(60, 'A name is at most 60 characters')

type CalendarRow = { id: string; hub_slug: string; name: string; is_default: boolean; months: Json; species: Json }

async function readCalendar(id: string): Promise<CalendarRow | null | 'error'> {
  const { data, error } = await createServiceClient()
    .from('hub_season_calendars').select('id, hub_slug, name, is_default, months, species').eq('id', id).maybeSingle()
  if (error != null) {
    console.error('[season calendar read]', error.message)
    return 'error'
  }
  return data
}

async function writeCalendarAudit(row: { operation: 'INSERT' | 'UPDATE' | 'DELETE'; record_id: string; old_data: Json | null; new_data: Json | null; changed_by: string }): Promise<void> {
  try {
    const { error } = await createServiceClient().from('audit_log').insert({ table_name: 'hub_season_calendars', ...row })
    if (error != null) console.error('[hub calendar audit] insert failed:', error.message)
  } catch (err) {
    console.error('[hub calendar audit] failed:', err instanceof Error ? err.message : err)
  }
}

/** The pages that draw this calendar — those that chose it, and, for the default, the hub's pages that chose none — by address. */
async function pagesDrawing(calendar: CalendarRow): Promise<string[] | 'error'> {
  const query = createServiceClient()
    .from('landing_pages').select('kind, hub_slug, slug, experience_id, h1, experience_pages(slug)').eq('hub_slug', calendar.hub_slug)
  const { data, error } = await (calendar.is_default
    ? query.or(`season_calendar_id.eq.${calendar.id},season_calendar_id.is.null`)
    : query.eq('season_calendar_id', calendar.id))
  if (error != null) {
    console.error('[season calendar pages]', error.message)
    return 'error'
  }
  return (data ?? []).map(p => landingPagePath({ ...landingPageAddressOf(p), experienceSlug: p.experience_pages?.slug ?? null }) ?? p.h1).sort()
}

/** A new named calendar of the hub, empty; the hub's default only if the hub has no calendar yet (an empty first default is allowed). */
export async function createSeasonCalendar(hubSlug: string, name: string): Promise<HubCalendarActionResult> {
  const { userId } = await requireAdmin()

  if (typeof hubSlug !== 'string' || getHubForSlug(hubSlug) == null) return fail('Unknown hub')
  const parsed = NameSchema.safeParse(name)
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error, 'name'))

  const db = createServiceClient()
  const { data: existing, error: readError } = await db.from('hub_season_calendars').select('id').eq('hub_slug', hubSlug).eq('is_default', true)
  if (readError != null) {
    console.error('[createSeasonCalendar read]', readError.message)
    return fail(`The calendar could not be created. ${AGAIN}`)
  }
  const isDefault = (existing ?? []).length === 0
  const { data: created, error } = await db
    .from('hub_season_calendars').insert({ hub_slug: hubSlug, name: parsed.data, is_default: isDefault }).select('id').single()
  if (error != null || created == null) {
    console.error('[createSeasonCalendar insert]', error?.message)
    return fail(`The calendar could not be created. ${AGAIN}`)
  }
  await writeCalendarAudit({ operation: 'INSERT', record_id: created.id, old_data: null, new_data: { hub_slug: hubSlug, name: parsed.data, is_default: isDefault }, changed_by: userId })
  await refresh(hubSlug)
  return { success: true, changed: true, calendarId: created.id }
}

/** One calendar's name, months and species tiles; every page drawing it is refreshed. Photos: the hub's own folder only. */
export async function saveSeasonCalendar(
  calendarId: string,
  payload: { name: string; content: { [key: string]: FormValue } },
): Promise<HubCalendarActionResult> {
  const { userId } = await requireAdmin()

  if (!IdSchema.safeParse(calendarId).success) return fail('Unknown calendar')
  if (payload == null || typeof payload !== 'object' || payload.content == null || typeof payload.content !== 'object') return fail('Some fields need fixing.')
  const name = NameSchema.safeParse(payload.name)
  if (!name.success) return fail('Some fields need fixing.', fieldErrorsOf(name.error, 'name'))
  const parsed = hubSeasonCalendarSchema.safeParse({ months: payload.content.months ?? [], species: payload.content.species ?? [] })
  if (!parsed.success) return fail('Some fields need fixing.', fieldErrorsOf(parsed.error, 'content'))

  const current = await readCalendar(calendarId)
  if (current === 'error') return fail(`The calendar could not be saved. ${AGAIN}`)
  if (current == null) return fail('The calendar was not found. Reload and try again.')

  const foreign: FieldErrors = {}
  for (const p of photosIn(parsed.data)) {
    if (!p.path.startsWith(`${current.hub_slug}/`)) foreign[['content', p.at].filter(Boolean).join('.')] = 'This photo is not in this hub’s library — use “Replace” to upload it here.'
  }
  if (Object.keys(foreign).length > 0) return fail('Some fields need fixing.', foreign)

  const columns = { name: name.data, months: parsed.data.months as Json, species: parsed.data.species as Json }
  const diff = auditDiff<keyof typeof columns>({ name: current.name, months: current.months, species: current.species }, columns)
  if (diff == null) return { success: true, changed: false, calendarId }

  // Emptying a calendar pages draw would blank their month picker (tj review). Filling one in step by
  // step, and emptying one no page draws, stay allowed.
  if (calendarDrawsPicker(current) && !calendarDrawsPicker(parsed.data)) {
    const pages = await pagesDrawing(current)
    if (pages === 'error') return fail(`The calendar could not be saved. ${AGAIN}`)
    if (pages.length > 0) {
      return fail(`This would empty a calendar ${pages.length === 1 ? 'a page draws' : `${pages.length} pages draw`}: ${pages.join(', ')}. ${EMPTY_CALENDAR_RULE} Keep them, or pick another calendar on ${pages.length === 1 ? 'that page' : 'those pages'} first.`)
    }
  }

  const { error } = await createServiceClient().from('hub_season_calendars').update(columns).eq('id', calendarId)
  if (error != null) {
    console.error('[saveSeasonCalendar update]', error.message)
    return fail(`The calendar could not be saved. ${AGAIN}`)
  }
  await writeCalendarAudit({ operation: 'UPDATE', record_id: calendarId, ...diff, changed_by: userId })
  await refresh(current.hub_slug)
  return { success: true, changed: true, calendarId }
}

/**
 * Make the calendar its hub's default (`isDefault` true), changing every page of the hub that chose
 * none. Unsetting the default (`false`) is refused (tj 2026-12-16): the hub would draw nothing. So is
 * making an empty calendar the default (tj review): those pages would lose their month picker.
 *
 * The switch is ONE statement — an upsert on `id` of [old default → false, new → true], in that order —
 * so it is atomic: if it fails, the old default stands and the hub is never without one. The order is
 * load-bearing: the one-default index is checked row by row, and the old row must give up the flag
 * before the new one takes it (proven in hub-season-calendars-named.test.ts).
 */
export async function setDefaultSeasonCalendar(calendarId: string, isDefault: boolean): Promise<HubCalendarActionResult> {
  const { userId } = await requireAdmin()

  if (!IdSchema.safeParse(calendarId).success || typeof isDefault !== 'boolean') return fail('Unknown calendar')

  const current = await readCalendar(calendarId)
  if (current === 'error') return fail(`The default could not be changed. ${AGAIN}`)
  if (current == null) return fail('The calendar was not found. Reload and try again.')
  if (!isDefault) {
    if (current.is_default) return fail('A hub always keeps a default calendar: make another calendar the default instead.')
    return { success: true, changed: false, calendarId }
  }
  if (current.is_default) return { success: true, changed: false, calendarId }
  if (!calendarDrawsPicker(current)) return fail(`“${current.name}” is empty, so the pages with no calendar chosen would show no month picker. ${EMPTY_CALENDAR_RULE} Fill it in first.`)

  const db = createServiceClient()
  const { data: olds, error: readError } = await db.from('hub_season_calendars').select('id').eq('hub_slug', current.hub_slug).eq('is_default', true)
  if (readError != null) {
    console.error('[setDefaultSeasonCalendar read]', readError.message)
    return fail(`The default could not be changed. ${AGAIN}`)
  }
  const oldId = olds?.[0]?.id ?? null
  const rows = [
    ...(oldId == null ? [] : [{ id: oldId, hub_slug: current.hub_slug, is_default: false }]),
    { id: calendarId, hub_slug: current.hub_slug, is_default: true },
  ]
  const { error } = await db.from('hub_season_calendars').upsert(rows, { onConflict: 'id', defaultToNull: false })
  if (error != null) {
    console.error('[setDefaultSeasonCalendar upsert]', error.message)
    return fail(`The default could not be changed — the old default stands. ${AGAIN}`)
  }
  if (oldId != null) await writeCalendarAudit({ operation: 'UPDATE', record_id: oldId, old_data: { is_default: true }, new_data: { is_default: false }, changed_by: userId })
  await writeCalendarAudit({ operation: 'UPDATE', record_id: calendarId, old_data: { is_default: false }, new_data: { is_default: true }, changed_by: userId })
  await refresh(current.hub_slug)
  return { success: true, changed: true, calendarId }
}

/**
 * Delete a calendar — refused (tj 2026-12-16) for the hub's default, the hub's only calendar, and a
 * calendar a page chose: the key would quietly clear the page's choice (ON DELETE SET NULL) and the
 * page would draw the default, another region's months. The refusal names the pages.
 */
export async function deleteSeasonCalendar(calendarId: string): Promise<HubCalendarActionResult> {
  const { userId } = await requireAdmin()

  if (!IdSchema.safeParse(calendarId).success) return fail('Unknown calendar')

  const current = await readCalendar(calendarId)
  if (current === 'error') return fail(`The calendar could not be deleted. ${AGAIN}`)
  if (current == null) return fail('The calendar was not found. Reload and try again.')

  const db = createServiceClient()
  const { data: siblings, error: siblingsError } = await db.from('hub_season_calendars').select('id').eq('hub_slug', current.hub_slug)
  if (siblingsError != null) {
    console.error('[deleteSeasonCalendar siblings]', siblingsError.message)
    return fail(`The calendar could not be deleted. ${AGAIN}`)
  }
  if ((siblings ?? []).length <= 1) return fail(`This is the only calendar of /${current.hub_slug}, so it cannot be deleted.`)
  if (current.is_default) return fail(`This is the default calendar of /${current.hub_slug}: make another calendar the default first.`)

  const { data: pages, error: pagesError } = await db
    .from('landing_pages').select('kind, hub_slug, slug, experience_id, h1, experience_pages(slug)').eq('season_calendar_id', calendarId)
  if (pagesError != null) {
    console.error('[deleteSeasonCalendar pages]', pagesError.message)
    return fail(`The calendar could not be deleted. ${AGAIN}`)
  }
  if ((pages ?? []).length > 0) {
    const names = (pages ?? []).map(p => landingPagePath({ ...landingPageAddressOf(p), experienceSlug: p.experience_pages?.slug ?? null }) ?? p.h1).sort()
    return fail(`${names.length === 1 ? 'A page draws' : `${names.length} pages draw`} this calendar: ${names.join(', ')}. Pick another calendar on ${names.length === 1 ? 'that page' : 'those pages'} first.`)
  }

  // Only while still not the default — if it became the default meanwhile, this deletes nothing.
  const { data: deleted, error } = await db.from('hub_season_calendars').delete().eq('id', calendarId).eq('is_default', false).select('id')
  if (error != null) {
    console.error('[deleteSeasonCalendar delete]', error.message)
    return fail(`The calendar could not be deleted. ${AGAIN}`)
  }
  if ((deleted ?? []).length === 0) return fail('The calendar changed meanwhile. Reload and try again.')
  await writeCalendarAudit({
    operation: 'DELETE', record_id: calendarId,
    old_data: { hub_slug: current.hub_slug, name: current.name, is_default: current.is_default, months: current.months, species: current.species },
    new_data: null, changed_by: userId,
  })
  await refresh(current.hub_slug)
  return { success: true, changed: true }
}
