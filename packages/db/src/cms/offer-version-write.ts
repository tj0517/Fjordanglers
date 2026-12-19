/**
 * The switch "On the site: old / new" of an offer (FA-7.13, shared by both panels since FA-A.30): the
 * `visible` of its CMS page (contract, docs/tasks/_cms-tory.md). The only write that changes `visible`
 * of an experience page — `saveLandingPage` keeps the stored value (tj 2026-12-16).
 *
 * Switching to "new" is refused, with the reasons, when the offer is not active, the page has no H1, or
 * it has no visible inquiry form (`cmsGoLiveProblems` — the panel shows the same list). Switching back
 * to "old" needs nothing from the CMS page. Both ways are refused while the offer's address redirects to
 * its public page under a hub (FA-A.31): visitors see neither version then.
 *
 * The caller has checked who is asking (./writer.ts). Every change records one `audit_log` row.
 */
import { z } from 'zod'
import { createServiceClient } from '../server'
import { readExperienceCmsState } from '../landing-experience'
import { redirectText } from '../shared/landing/page-tree'
import type { CmsWriter } from './writer'

export type ExperienceCmsResult =
  | { success: true; changed: boolean; pageId?: string }
  | { success: false; error: string; problems?: string[] }

const SwitchSchema = z.object({ experienceId: z.uuid(), live: z.boolean() })
const AGAIN = 'Try again, and tell a developer if it keeps happening.'

function fail(error: string, problems?: string[]): ExperienceCmsResult {
  return problems == null ? { success: false, error } : { success: false, error, problems }
}

export async function setExperienceCmsLive(by: CmsWriter, experienceId: string, live: boolean): Promise<ExperienceCmsResult> {
  const parsed = SwitchSchema.safeParse({ experienceId, live })
  if (!parsed.success) return fail('Unknown offer')

  const db = createServiceClient()
  let state: Awaited<ReturnType<typeof readExperienceCmsState>>
  try {
    state = await readExperienceCmsState(db, parsed.data.experienceId)
  } catch (err) {
    console.error('[setExperienceCmsLive read]', err instanceof Error ? err.message : err)
    return fail(`The switch could not be changed. ${AGAIN}`)
  }
  if (state == null) return fail('Unknown offer')
  if (state.page == null) return fail('This offer has no CMS page yet — create it first.')

  if (state.redirectsTo != null) {
    return fail(`${redirectText(state.redirectsTo.path)} Hide that page first, then switch the version.`)
  }
  if (parsed.data.live && state.problems.length > 0) {
    return fail('The new page cannot go live yet.', state.problems)
  }
  if (state.page.visible === parsed.data.live) return { success: true, changed: false, pageId: state.page.id }

  const { data, error } = await db
    .from('landing_pages')
    .update({ visible: parsed.data.live })
    .eq('id', state.page.id)
    .eq('kind', 'experience')
    .select('id')
  if (error != null) {
    console.error('[setExperienceCmsLive update]', error.message)
    return fail(`The switch could not be changed. ${AGAIN}`)
  }
  if ((data ?? []).length === 0) return fail('The page was not found. Reload and try again.')

  try {
    const { error: auditError } = await db.from('audit_log').insert({
      table_name: 'landing_pages', operation: 'UPDATE', record_id: state.page.id,
      old_data: { visible: state.page.visible }, new_data: { visible: parsed.data.live }, changed_by: by.userId,
    })
    if (auditError != null) console.error('[experience-cms audit] insert failed:', auditError.message)
  } catch (err) {
    console.error('[experience-cms audit] failed:', err instanceof Error ? err.message : err)
  }
  await by.changed({ type: 'pages', pages: [{ id: state.page.id, path: `/experiences/${state.offer.slug}` }] })
  return { success: true, changed: true, pageId: state.page.id }
}
