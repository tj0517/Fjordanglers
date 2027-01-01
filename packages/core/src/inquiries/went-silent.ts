/**
 * Clients who stopped answering (FA-A.47). Every morning a cron calls `moveSilentInquiries()`: an open
 * inquiry whose third follow-up, sent since FA-A.47, has gone unanswered for the days of the table goes to
 * "Went silent" (`lost` with `client_silent`) through `transition()`, so the events are written with it.
 *
 * Running it twice on one day changes nothing. One where anybody wrote in the meantime is left alone, and
 * a client who writes at the very moment of the move is brought back.
 *
 * SERVER-ONLY.
 */
import type { DbClient } from '@fa/db/db-client'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { emitEvent, type EventActor } from '../events/emit'
import type { FunnelDeps } from './funnel-facts'
import { OPEN_PHASES, standingOf, warsawDayOf } from './follow-up'
import { applyAnglerMessage } from './incoming-message'
import { readStanding, readStandingFacts, STANDING_COLUMNS, standingFactsOf, withStanding } from './standing'
import { transition, TransitionError } from './state'

/** What the cron reports: counts only. */
export interface WentSilentResult {
  /** Silent long enough when the run read them. */
  due:     number
  moved:   number
  /** Somebody wrote, or a person moved it, between the read and the move. */
  skipped: number
  /** Could not be moved; the log has the ids. */
  failed:  number
}

export const SILENT_REASON = 'No answer to the third follow-up'

async function moveOne(client: DbClient, inquiryId: string, now: number, funnel?: FunnelDeps): Promise<'moved' | 'skipped'> {
  const facts = await readStandingFacts(client, inquiryId)
  if (facts == null || !standingOf(facts, warsawDayOf(now)).goesSilent) return 'skipped'
  try {
    await transition(client, inquiryId, 'lost', {
      actor: { kind: 'system' }, source: 'cron', expectedFrom: facts.phase, lostReasonCode: 'client_silent', reason: SILENT_REASON, funnel,
    })
  } catch (error) {
    if (error instanceof TransitionError && error.stale) return 'skipped'
    throw error
  }
  // A message stored after the read above found the old phase and changed nothing: it does now.
  const last = (await readStandingFacts(client, inquiryId))?.withClient.at(0)
  if (last?.direction !== 'inbound') return 'moved'
  await applyAnglerMessage(client, { inquiryId, channel: 'app', source: 'cron', receivedAt: last.at, funnel })
  return 'skipped'
}

export async function moveSilentInquiries(client: DbClient, { now = Date.now(), funnel }: { now?: number; funnel?: FunnelDeps } = {}): Promise<WentSilentResult> {
  const open = await readAll(after => withStanding(client.from('inquiries').select(`id, ${STANDING_COLUMNS}`, COUNTED))
    .in('status', OPEN_PHASES).gt('id', after).order('id').limit(PAGE),
  ({ code }) => new Error(`open inquiries: ${code}`))
  const due = open.filter(row => standingOf(standingFactsOf(row), warsawDayOf(now)).goesSilent)

  const result: WentSilentResult = { due: due.length, moved: 0, skipped: 0, failed: 0 }
  for (const { id } of due) {
    try {
      result[await moveOne(client, id, now, funnel)] += 1
    } catch (failure) {
      result.failed += 1
      console.error(`[went-silent] ${id}:`, failure instanceof Error ? failure.message : 'unknown error')
    }
  }
  return result
}

/** "No follow-up": the last one, due today, will not be sent. Refused when it is not due. */
export async function skipLastFollowUp(client: DbClient, inquiryId: string, actor: EventActor, now: number = Date.now()): Promise<void> {
  const standing = await readStanding(client, inquiryId, now)
  if (standing?.due?.kind !== 'last') throw new TransitionError('No last follow-up is due.', true)
  await emitEvent(client, { inquiryId, type: 'inquiry.follow_up_skipped', actor, source: 'app', channel: 'app' })
}
