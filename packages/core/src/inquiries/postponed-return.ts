/**
 * Postponed inquiries come back on the date the client asked for (FA-A.25). Every morning a cron calls
 * `returnDuePostponed()`: each inquiry postponed until today or earlier (Europe/Warsaw) goes back to the
 * phase it was postponed from, through `transition()`, so the event is written with it.
 *
 * Running it twice on one day changes nothing: a returned inquiry is no longer postponed. One moved by a
 * person in the meantime is left alone (`expectedFrom: 'postponed'`).
 */
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import type { EventClient } from '../events/emit'
import { warsawToday } from './dates'
import { isInquiryStatus, transition, TransitionError } from './state'

/** What the cron reports: counts only. */
export interface PostponedReturnResult {
  /** Postponed until today or earlier when the run read them. */
  due:      number
  returned: number
  /** Moved by someone else between the read and the move. */
  skipped:  number
  /** Could not be moved; the log has the ids. */
  failed:   number
}

export const RETURN_REASON = 'The return date the client asked for'

/** Moves one postponed inquiry back. 'skipped': it is no longer postponed. */
export async function returnFromPostponed(
  client: EventClient,
  row: { id: string; postponed_from: string | null },
): Promise<'returned' | 'skipped'> {
  if (row.postponed_from == null || !isInquiryStatus(row.postponed_from)) {
    throw new TransitionError(`Inquiry ${row.id} has no phase to return to (${JSON.stringify(row.postponed_from)})`)
  }
  try {
    await transition(client, row.id, row.postponed_from, {
      actor:        { kind: 'system' },
      source:       'cron',
      expectedFrom: 'postponed',
      reason:       RETURN_REASON,
    })
    return 'returned'
  } catch (error) {
    if (error instanceof TransitionError && error.stale) return 'skipped'
    throw error
  }
}

export async function returnDuePostponed(client: EventClient, today: string = warsawToday()): Promise<PostponedReturnResult> {
  const data = await readAll(after => client
    .from('inquiries')
    .select('id, postponed_from', COUNTED)
    .eq('status', 'postponed')
    .lte('postponed_until', today)
    .gt('id', after).order('id').limit(PAGE),
  ({ message }) => new Error(`postponed inquiries: ${message}`))

  const result: PostponedReturnResult = { due: data.length, returned: 0, skipped: 0, failed: 0 }
  for (const row of data) {
    try {
      result[await returnFromPostponed(client, row)] += 1
    } catch (failure) {
      result.failed += 1
      console.error(`[postponed-return] ${row.id}:`, failure instanceof Error ? failure.message : 'unknown error')
    }
  }
  return result
}
