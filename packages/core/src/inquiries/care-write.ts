/**
 * The writes of the "Opieka" page (FA-A.29) and its daily cron.
 *
 * Confirming the dates and ticking a contact are one database function each: the change and its
 * `inquiry_events` row in one transaction (20261221120000_fa_a29_post_deposit_care.sql). The cron moves
 * a finished trip to Completed through transition(), like every other phase change.
 */
import type { DbClient } from '@fa/db/db-client'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import type { EventActor } from '../events/emit'
import { isTripOver, type CareContact, type TripDates } from './care'
import { parseIsoDateStrict, warsawToday } from './dates'
import { transition, TransitionError } from './state'

export class CareError extends Error {
  /** `stale`: someone did it first; the page shows the current state. */
  constructor(message: string, readonly stale = false) {
    super(message)
    this.name = 'CareError'
  }
}

const sentence = (m: string) => m.charAt(0).toUpperCase() + m.slice(1) + '.'
const RPC_ERRORS: Record<string, (message: string) => CareError> = {
  FA409: m => new CareError(sentence(m), true),
  '55000': m => new CareError(sentence(m)),
  '22023': m => new CareError(sentence(m)),
  // A constraint of the database: the form checks the same first, so this is a backstop.
  '23514': () => new CareError('Not saved: this value is not valid.'),
  P0002: () => new CareError('This trip no longer exists.'),
}

export function personOf(actor: EventActor): string {
  if (actor.kind !== 'admin' || actor.id == null || actor.id === '') {
    throw new CareError('A change needs the person who made it.')
  }
  return actor.id
}

/** Runs one database write of a paid trip; its refusals come out as CareError. */
export async function call(run: () => PromiseLike<{ error: { code: string; message: string } | null }>): Promise<void> {
  const { error } = await run()
  if (error == null) return
  const known = RPC_ERRORS[error.code]
  if (known != null) throw known(error.message)
  throw new Error(`care: ${error.message}`)
}

function checkDates({ start, end }: TripDates): void {
  if (!parseIsoDateStrict(start) || !parseIsoDateStrict(end)) throw new CareError('Both dates are needed.')
  if (start > end) throw new CareError('The end of the trip cannot be before its start.')
}

/** The trip dates a person confirms: once, start ≤ end. Later they change through changeTripDates(). */
export async function confirmTripDates(
  client: DbClient, inquiryId: string, { start, end, actor }: { start: string; end: string; actor: EventActor },
): Promise<void> {
  const person = personOf(actor)
  checkDates({ start, end })
  await call(() => client.rpc('care_confirm_dates', { p_inquiry_id: inquiryId, p_actor: person, p_start: start, p_end: end }))
}

/**
 * Confirmed dates changed (FA-A.38). `from`: the dates the person saw, so two people do not change them one
 * over the other. Ticked contacts stay; a Completed trip with days ahead goes back to Paid in the database.
 */
export async function changeTripDates(
  client: DbClient, inquiryId: string, { from, to, actor }: { from: TripDates; to: TripDates; actor: EventActor },
): Promise<void> {
  const person = personOf(actor)
  checkDates(to)
  await call(() => client.rpc('care_change_dates', {
    p_inquiry_id: inquiryId, p_actor: person, p_from_start: from.start, p_from_end: from.end, p_start: to.start, p_end: to.end,
  }))
}

/** One contact done, once, when it is due. */
export async function markCareContactDone(
  client: DbClient, inquiryId: string, { contact, actor }: { contact: CareContact; actor: EventActor },
): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('care_mark_done', { p_inquiry_id: inquiryId, p_actor: person, p_contact: contact }))
}

export interface CompletionResult {
  /** Paid trips with a confirmed end before today. */
  due:       number
  completed: number
  /** Changed underneath the cron (a person moved it meanwhile); tried again tomorrow if still due. */
  skipped:   number
}

/**
 * Daily: every Paid trip whose confirmed end is before today (Europe/Warsaw) becomes Completed, with
 * a system event from the cron. A trip without confirmed dates is never touched, whatever the client
 * asked for. Running it again the same day changes nothing: there is nothing Paid left to move.
 */
export async function completeFinishedTrips(client: DbClient, today: string = warsawToday()): Promise<CompletionResult> {
  const rows = await readAll(after => client.from('inquiry_care')
    .select('inquiry_id, trip_start, trip_end, inquiry:inquiries!inner(status)', COUNTED)
    .not('trip_end', 'is', null).lt('trip_end', today)
    .in('inquiry.status', ['paid', 'handed_over'])
    .gt('inquiry_id', after).order('inquiry_id').limit(PAGE)
    .then(r => ({ ...r, data: r.data?.map(row => ({ ...row, id: row.inquiry_id })) ?? null })))

  const due = rows.filter(r => isTripOver({
    status: r.inquiry.status,
    dates:  r.trip_start != null && r.trip_end != null ? { start: r.trip_start, end: r.trip_end } : null,
  }, today))

  let completed = 0
  let skipped = 0
  for (const row of due) {
    try {
      await transition(client, row.inquiry_id, 'completed', {
        actor:        { kind: 'system' },
        source:       'cron',
        channel:      null,
        reason:       `trip ended ${row.trip_end}`,
        expectedFrom: row.inquiry.status,
      })
      completed += 1
    } catch (error) {
      if (!(error instanceof TransitionError)) throw error
      skipped += 1
    }
  }
  return { due: due.length, completed, skipped }
}
