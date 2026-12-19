/**
 * The write of a country's settings (FA-1.85), shared by both panels (FA-A.30). The calling app has
 * checked the caller (./writer.ts); then the service role — the browser keys have no write path to `destination_hubs` (migration 20261111000000).
 *
 *   saveHubFields    edit what one of the six hubs keeps in `destination_hubs` (FA-7.14, tj D1
 *                    2026-12-16): its name on breadcrumbs and links, season months, species. The rest
 *                    of a hub is its page in /admin/pages.
 *
 * There is no "new hub" and no delete: the hubs that exist are the ones in `destinations.ts`, each
 * with its row from the data migration. A slug outside that list, or a hub without a row, is refused.
 *
 * Every successful change records one `audit_log` row (tj decision 1, 2026-11-11 — the blog's
 * pattern): `table_name` 'destination_hubs', the row's id, the admin's id, the changed fields before
 * and after. The row is written after the update; if it fails the failure is logged and the save
 * stands — a lost audit row must not undo an edit. A save that changes nothing writes nothing.
 *
 * After a change `by.changed` has the app expire the `hubs` cache tag and every hub page: a hub's `h1` is also the
 * label in the other hubs' "More destinations" and in the offer breadcrumbs.
 */

import type { CmsWriter } from './writer'
import { createServiceClient } from '../server'
import { getHubForSlug } from '../shared/destinations'
import { hubAuditDiff } from '../shared/hubs/audit'
import { HubFieldsPayloadSchema, hubConstraintMessage, type HubFieldsPayload, type HubFieldsValues } from '../shared/hubs/editor'

export type HubActionResult =
  | { success: true; slug: string; changed: boolean }
  | { success: false; error: string }

const fail = (error: string): HubActionResult => ({ success: false, error })

/** The payload → the table's columns. */
function toColumns(v: HubFieldsValues) {
  return {
    h1: v.h1,
    season_months: v.seasonMonths,
    peak_months: v.peakMonths,
    species: v.species,
  }
}

export async function saveHubFields(by: CmsWriter, slug: string, payload: HubFieldsPayload): Promise<HubActionResult> {
  // The slug must be one of the hubs in code — before anything touches the database.
  if (typeof slug !== 'string' || getHubForSlug(slug) == null) return fail('Unknown hub')

  const parsed = HubFieldsPayloadSchema.safeParse(payload)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Validation error')
  const columns = toColumns(parsed.data)

  const supabase = createServiceClient()

  const { data: current, error: readError } = await supabase
    .from('destination_hubs').select('id, h1, season_months, peak_months, species').eq('slug', slug).maybeSingle()
  if (readError != null) {
    console.error('[saveHubFields read]', readError.message)
    return fail('The hub could not be saved. Try again, and tell a developer if it keeps happening.')
  }
  if (current == null) return fail('This hub has no content row — it cannot be created here.')

  // The diff is taken against what the table will hold, so it is the same shape on both sides.
  const diff = hubAuditDiff(current, { ...current, ...columns })
  if (diff == null) return { success: true, slug, changed: false }

  const { data, error } = await supabase
    .from('destination_hubs').update(columns).eq('id', current.id).select('id')
  if (error != null) {
    const human = hubConstraintMessage(error.message)
    if (human != null) return fail(human)
    console.error('[saveHubFields update]', error.message)
    return fail('The hub could not be saved. Try again, and tell a developer if it keeps happening.')
  }
  if ((data ?? []).length === 0) return fail('The hub was not found. Reload the page and try again.')

  try {
    const { error: auditError } = await createServiceClient().from('audit_log').insert({
      table_name: 'destination_hubs',
      operation: 'UPDATE',
      record_id: current.id,
      old_data: diff.old_data,
      new_data: diff.new_data,
      changed_by: by.userId,
    })
    if (auditError != null) console.error('[hub audit] insert failed:', auditError.message)
  } catch (err) {
    console.error('[hub audit] failed:', err instanceof Error ? err.message : err)
  }

  await by.changed({ type: 'hubs' })

  return { success: true, slug, changed: true }
}
