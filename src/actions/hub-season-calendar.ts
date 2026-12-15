'use server'

/**
 * The season calendar of a hub (tj 2026-12-13, `hub_season_calendars`): the months and species tiles
 * every `where_when` section of the hub's pages draws, edited once in /admin/hubs/<slug>.
 *
 *   saveHubSeasonCalendar   create or replace the hub's default calendar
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
import { createServiceClient } from '@/lib/supabase/server'
import { CACHE_TAG_LANDING } from '@/lib/supabase/landing-queries'
import type { Json } from '@/lib/supabase/database.types'
import { requireAdmin } from '@/lib/auth/guards'
import { getHubForSlug } from '@/lib/destinations'
import { landingPageAddressOf, landingPagePath } from '@/lib/landing/page'
import { hubSeasonCalendarSchema } from '@/lib/landing/section-types'
import { auditDiff, fieldErrorsOf, photosIn, type FieldErrors, type FormValue } from '@/lib/landing/editor'

export type HubCalendarActionResult =
  | { success: true; changed: boolean }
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
}
