/**
 * Follow-ups (FA-A.25): how many days each side has been silent, and which open inquiries a person should
 * get back to today. Pure, no I/O: the list and the card read the messages, this decides.
 *
 * The messages passed in are the ones that count: reached someone (REACHED) and not automatic, so an
 * automatic mail never breaks a silence.
 */
import { isInquiryStatus, type InquiryStatus } from './state'

/** The last message of one conversation (with the client, or with the guide). */
export interface LastMessage {
  direction:   string
  occurred_at: string
}

export interface Silence {
  /** Days since our last message to the client that the client has not answered; null when we owe the reply. */
  client: number | null
  /** The same for the guide; null with no message to or from a guide (tj, 2026-12-21). */
  guide:  number | null
}

export const NO_SILENCE: Silence = { client: null, guide: null }

/** The phases a silence is counted in: open ones. Closed and postponed ones have no counters. */
const COUNTED: ReadonlySet<string> = new Set(['new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment'])

/** The calendar day in Europe/Warsaw, 'YYYY-MM-DD'. */
export const warsawDayOf = (at: string | number) =>
  new Date(typeof at === 'string' ? Date.parse(at) : at).toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })

/** Whole calendar days from one Warsaw day to another; 0 on the same day. */
function daysBetween(fromDay: string, toDay: string): number {
  // Both as UTC midnights, so a clock change does not shift the count.
  return Math.round((Date.parse(toDay) - Date.parse(fromDay)) / 86_400_000)
}

function sinceOurs(last: LastMessage, today: string): number | null {
  return last.direction === 'outbound' ? Math.max(0, daysBetween(warsawDayOf(last.occurred_at), today)) : null
}

/**
 * The silence on each side of an inquiry. `today` is the Warsaw day, 'YYYY-MM-DD'.
 *
 * Client: with no message at all it is counted from the creation of the inquiry, except in New, where the
 * form is the client's word and we owe the reply.
 */
export function silenceOf(input: {
  phase:          string
  createdAt:      string
  lastWithClient: LastMessage | null | undefined
  lastWithGuide:  LastMessage | null | undefined
  today:          string
}): Silence {
  if (!COUNTED.has(input.phase)) return NO_SILENCE
  const { lastWithClient, lastWithGuide, today } = input
  let client: number | null
  if (lastWithClient != null) client = sinceOurs(lastWithClient, today)
  else client = input.phase === 'new' ? null : Math.max(0, daysBetween(warsawDayOf(input.createdAt), today))
  return { client, guide: lastWithGuide != null ? sinceOurs(lastWithGuide, today) : null }
}

/** When an open phase goes into "Do odezwania się dziś": at once, or after a side's silence of so many days. */
export type FollowUpThreshold = { now: true } | { side: keyof Silence; days: number }

/** Approved by tj on 2026-12-21. Null: no reminders in that phase. */
export const FOLLOW_UP_THRESHOLDS: Record<InquiryStatus, FollowUpThreshold | null> = {
  new:              { now: true },
  qualifying:       { side: 'client', days: 2 },
  waiting_guide:    { side: 'guide', days: 1 },
  offer_presented:  { side: 'client', days: 3 },
  awaiting_payment: { side: 'client', days: 2 },
  paid:             null,
  completed:        null,
  postponed:        null,
  lost:             null,
  cancelled:        null,
}

/** Why an inquiry is in "Do odezwania się dziś"; null when it is not. */
export type FollowUpReason = 'returned' | 'new' | 'silence'

/**
 * Whether a person should get back to this inquiry today. `returnedToday`: it came back from Postponed
 * today, on the date the client asked for — that goes first, whatever the silence.
 */
export function followUpReason(input: { phase: string; silence: Silence; returnedToday: boolean }): FollowUpReason | null {
  if (!isInquiryStatus(input.phase)) return null
  const threshold = FOLLOW_UP_THRESHOLDS[input.phase]
  if (threshold == null) return null
  if (input.returnedToday) return 'returned'
  if ('now' in threshold) return 'new'
  const days = input.silence[threshold.side]
  return days != null && days >= threshold.days ? 'silence' : null
}
