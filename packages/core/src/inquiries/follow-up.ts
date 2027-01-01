/**
 * What an inquiry asks of us today (FA-A.25, FA-A.47): whether we owe the client a reply, whether a
 * follow-up is due and which one, and when a silent client goes to "Went silent". Pure, no I/O: the list,
 * the card, the drafts, the sending and the morning cron all read the same facts (./standing) and ask here.
 *
 * Days are calendar days in Europe/Warsaw. The messages passed in are the ones that count: reached someone
 * and not automatic, so an automatic mail never breaks a silence and is never a follow-up.
 */
import { isWaitingText, moveFromText, type Move } from './whose-move'

/** The counters a row and a card show. They decide nothing about the client: FOLLOW_UPS counts its own days. */
export interface Silence {
  /** Days since the client's own last message, or the arrival of the inquiry without one; null when we owe the reply (tj, 2027-01-01). */
  client: number | null
  /** Days since our last message to the client; null when they wrote last, we have not written, or we owe the reply. */
  ours:   number | null
  /** Days since our last message to the guide; null when they answered or there was none (tj, 2026-12-21). */
  guide:  number | null
}

export const NO_SILENCE: Silence = { client: null, ours: null, guide: null }

/** The calendar day in Europe/Warsaw, 'YYYY-MM-DD'. */
export const warsawDayOf = (at: string | number) =>
  new Date(typeof at === 'string' ? Date.parse(at) : at).toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })

/** Whole calendar days from one Warsaw day to another; both as UTC midnights, so a clock change shifts nothing. */
const daysBetween = (fromDay: string, toDay: string) => Math.max(0, Math.round((Date.parse(toDay) - Date.parse(fromDay)) / 86_400_000))
const daysSince = (at: string | number, today: string) => daysBetween(warsawDayOf(at), today)

/** 'YYYY-MM-DD' so many days later. */
const dayAfter = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)

// ─── The table (tj, 2026-12-30) ──────────────────────────────────────────────

/** The follow-ups to a client we wait for; 'last' is the one to a client who went silent. */
export const FOLLOW_UP_STEPS = [1, 2, 3, 'last'] as const
export type FollowUpStep = typeof FOLLOW_UP_STEPS[number]
type LadderStep = Exclude<FollowUpStep, 'last'>

interface Ladder {
  /** Days of silence before the 1st, the 2nd and the 3rd follow-up, each counted from the message before it. */
  waits:    readonly [number, number, number]
  /** Days after the 3rd before the inquiry goes to "Went silent". */
  toSilent: number
}

const COLLECTING: Ladder = { waits: [2, 3, 5], toSilent: 4 }

export const FOLLOW_UPS = {
  /** New that we have answered, Collecting info, and Waiting guide when the client owes the answer (tj, 2026-12-31). */
  collecting:       COLLECTING,
  offer_presented:  { waits: [3, 4, 4], toSilent: 3 },
  /** Also any earlier open phase with an active payment link. */
  awaiting_payment: { waits: [2, 3, 5], toSilent: 4 },
  /** Days of a guide's silence in Waiting guide before we remind them. */
  guide:            1,
  /** Days from going silent to the last follow-up. */
  last:             16,
  /** A message of ours is a follow-up only this many days after the one before it. */
  apart:            2,
} as const satisfies Record<string, Ladder | number>

/** The day of the last follow-up for an inquiry that goes silent today. */
export const lastFollowUpDay = (today: string) => dayAfter(today, FOLLOW_UPS.last)

// ─── The facts ───────────────────────────────────────────────────────────────

export interface ClientMessage {
  id:        string
  direction: string
  at:        string
  /** When it reached us; later than `at` for one added afterwards. */
  arrivedAt: string
  /** What was recorded when it went out: a step, 0 for no follow-up, null when nothing was: then its day decides. */
  step:      FollowUpStep | 0 | null
}

export interface StandingFacts {
  /** Through canonicalStatus(). */
  phase:          string
  /** lostKindOf(): which kind of Lost it is, null for every other phase. */
  lostKind:       'lost' | 'silent' | null
  createdAt:      string
  /** The inquiry came with the client's own words. */
  hasForm:        boolean
  /** An active payment link nobody has paid. */
  linkActive:     boolean
  /** With the client, newest first. */
  withClient:     ClientMessage[]
  lastWithGuide:  { direction: string; at: string } | null
  /** When an offer or a payment link went out. `messageId`: the message that carried it, when known. */
  sentOut:        { kind: 'offer' | 'link'; at: string; messageId: string | null }[]
  /** The newest return from Postponed; `byDate`: by the morning cron, on the date the client asked for. */
  returned:       { at: string; byDate: boolean } | null
  /** The newest restore from Lost. */
  restoredAt:     string | null
  /** The newest move to Lost. `lastFollowUpOn` is there since FA-A.47 only. */
  lost:           { at: string; from: string | null; lastFollowUpOn: string | null } | null
  /** The newest "No follow-up". */
  skippedAt:      string | null
  /** The AI's summary: when the thread was read for it, and what it says about the next move. */
  read:           { at: string; move: Move | null; nextStep: string | null } | null
}

// ─── The answer ──────────────────────────────────────────────────────────────

/** Why an inquiry is in "Dziś". */
export type Due =
  /** New and unanswered, the client wrote last, or we promised something and have not sent it. */
  | { kind: 'reply' }
  | { kind: 'returned'; on: string; byDate: boolean }
  /** `clientDays` and `ourDays`: the same two numbers as in Silence. */
  | { kind: 'client'; step: LadderStep; clientDays: number; ourDays: number | null }
  | { kind: 'last' }
  | { kind: 'guide'; days: number }

export interface WentSilent {
  /** Warsaw days; null for an old one whose log does not say. */
  since: string | null
  from:  string | null
  /** The last follow-up: planned for a day, sent or skipped; null for those lost before FA-A.47. */
  last:  { state: 'planned' | 'sent' | 'skipped'; on: string } | null
}

export interface Standing {
  silence:      Silence
  waitingForUs: boolean
  due:          Due | null
  /** What to do next, in Polish: ours for a follow-up, otherwise the AI's. */
  nextStep:     string | null
  /** Only for a client who went silent. */
  wentSilent:   WentSilent | null
  /** The follow-ups that may be written now; none when it is not the client we wait for. */
  steps:        readonly FollowUpStep[]
  /** The third follow-up, sent since FA-A.47, has gone unanswered for the days of the table. */
  goesSilent:   boolean
}

const OPEN: ReadonlySet<string> = new Set(['new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment'])
export const OPEN_PHASES = [...OPEN]

const LADDER_STEPS: readonly LadderStep[] = [1, 2, 3]

const NEXT_STEP: Record<Due['kind'], (due: Due) => string> = {
  reply:    () => 'Odpowiedzieć klientowi.',
  returned: () => 'Odezwać się do klienta: minął termin, na który sprawa była odłożona.',
  guide:    () => 'Przypomnieć się przewodnikowi.',
  last:     () => 'Wysłać ostatni follow-up: przybliżony obraz wyjazdu i pytanie, czy na daty jest jeszcze za wcześnie.',
  client:   due => (due.kind === 'client' ? CLIENT_STEP[due.step] : ''),
}
const CLIENT_STEP: Record<LadderStep, string> = {
  1: 'Wysłać follow-up 1: nazwać emocję klienta i zadać jedno otwarte pytanie.',
  2: 'Wysłać follow-up 2: zapytać, co musiałoby być inaczej, żeby to był dobry wyjazd.',
  3: 'Wysłać follow-up 3: jedno pytanie, na które łatwo odpowiedzieć „nie”.',
}

// ─── The rule ────────────────────────────────────────────────────────────────

const time = Date.parse
const isOurs = (m: ClientMessage) => m.direction === 'outbound'

export function standingOf(facts: StandingFacts, today: string): Standing {
  const { phase } = facts
  if (facts.lostKind === 'silent') return silentStanding(facts, today)
  if (!OPEN.has(phase)) {
    return { silence: NO_SILENCE, waitingForUs: false, due: null, nextStep: facts.read?.nextStep ?? null, wentSilent: null, steps: [], goesSilent: false }
  }

  const last = facts.withClient.at(0)
  const read = freshRead(facts, last)
  const waitingForUs = owesReply(facts, last, read?.move ?? null)
  const theirs = facts.withClient.find(m => !isOurs(m))
  const clientDays = daysSince(theirs?.at ?? facts.createdAt, today)
  const ourDays = last != null && isOurs(last) ? daysSince(last.at, today) : null
  const silence: Silence = {
    ...(waitingForUs ? { client: null, ours: null } : { client: clientDays, ours: ourDays }),
    guide:  facts.lastWithGuide?.direction === 'outbound' ? daysSince(facts.lastWithGuide.at, today) : null,
  }

  const ladder = waitingForUs ? null : ladderFor(facts, read?.move ?? null)
  const chain = ladder == null ? null : chainOf(facts, today)
  const next = chain == null || chain.thirdRecorded ? null : LADDER_STEPS[Math.min(chain.count, 2)]
  const overdue = ladder != null && chain != null && next != null && chain.days >= ladder.waits[next - 1]

  let due: Due | null = null
  if (facts.returned != null && !wroteSince(facts, facts.returned.at)) {
    due = { kind: 'returned', on: warsawDayOf(facts.returned.at), byDate: facts.returned.byDate }
  } else if (waitingForUs) {
    due = { kind: 'reply' }
  } else if (overdue && next != null) {
    due = { kind: 'client', step: next, clientDays, ourDays }
  } else if (phase === 'waiting_guide' && silence.guide != null && silence.guide >= FOLLOW_UPS.guide) {
    due = { kind: 'guide', days: silence.guide }
  }

  return {
    silence, waitingForUs, due,
    nextStep:   nextStepOf(due, facts, read != null),
    wentSilent: null,
    steps:      ladder == null || due?.kind === 'returned' ? [] : LADDER_STEPS,
    goesSilent: ladder != null && chain != null && chain.thirdRecorded && chain.days >= ladder.toSilent,
  }
}

/** The AI's reading, only when it has read the last message between us and the client. */
function freshRead(facts: StandingFacts, last: ClientMessage | undefined) {
  const { read } = facts
  if (read == null || (last != null && time(read.at) <= Math.max(time(last.at), time(last.arrivedAt)))) return null
  return { move: read.move ?? moveFromText(read.nextStep) }
}

function owesReply(facts: StandingFacts, last: ClientMessage | undefined, move: Move | null): boolean {
  // Nobody has answered a new inquiry yet, whatever its form says.
  if (last == null && facts.phase === 'new') return true
  const clientSpokeLast = last == null ? facts.hasForm : !isOurs(last)
  // The client wrote last: we owe the reply, unless they only said they will come back to us. When unsure, we owe it.
  if (clientSpokeLast) return move !== 'client' && move !== 'nobody'
  // We wrote last, but promised to come back with something (tj, 2026-12-31).
  return move === 'us'
}

/** The row of the table for an inquiry that waits for the client; null when no follow-ups go out. */
function ladderFor({ linkActive, phase }: StandingFacts, move: Move | null): Ladder | null {
  if (linkActive && !(phase === 'waiting_guide' && move === 'guide')) return FOLLOW_UPS.awaiting_payment
  switch (phase) {
    case 'waiting_guide':    return move === 'client' ? FOLLOW_UPS.collecting : null
    case 'offer_presented':  return FOLLOW_UPS.offer_presented
    case 'awaiting_payment': return FOLLOW_UPS.awaiting_payment
    default:                 return FOLLOW_UPS.collecting
  }
}

const wroteSince = (facts: StandingFacts, at: string) => facts.withClient.some(m => isOurs(m) && time(m.at) > time(at))

interface Chain {
  /** Follow-ups sent since the ladder last started. */
  count:         number
  /** The messages they were, oldest first. */
  sent:          ClientMessage[]
  /** The third of them was recorded when it went out, so it was sent since FA-A.47. */
  thirdRecorded: boolean
  /** Days since the message the next one is counted from. */
  days:          number
  /** We have written (or a link went out) since the ladder started. */
  begun:         boolean
  /** A message of ours today would be far enough from what was before it to be a follow-up. */
  apart:         boolean
}

/**
 * Walks our messages since the client last wrote. The ladder starts again where an offer or a payment link
 * went out and where the inquiry came back from Postponed or Lost. A message right after such a moment is not
 * a follow-up: it carries the fresh link, or the offer a person has just marked as presented. After a return
 * from Postponed the first message, whenever it goes, is not one either.
 */
function chainOf(facts: StandingFacts, today: string): Chain {
  const theirs = facts.withClient.find(m => !isOurs(m))
  const since = theirs == null ? -Infinity : time(theirs.at)
  const ours = facts.withClient.filter(m => isOurs(m) && time(m.at) >= since).reverse()

  type Start = { at: number; counts: boolean; returned?: true }
  // `counts`: the silence is counted from this moment. Not from a click on "Offer presented" without a message:
  // the client has had the offer since our last one.
  const starts = [
    ...facts.sentOut.map(({ kind, at, messageId }): Start => {
      const carried = facts.withClient.find(m => m.id === messageId)
      return { at: time(carried?.at ?? at), counts: carried != null || kind === 'link' }
    }),
    ...(facts.returned == null ? [] : [{ at: time(facts.returned.at), counts: true, returned: true } satisfies Start]),
    ...(facts.restoredAt == null ? [] : [{ at: time(facts.restoredAt), counts: true } satisfies Start]),
  ].filter(({ at }) => at >= since)

  // At the same moment the message goes first: it is the one that carried the offer.
  const trail: (Start & { message: ClientMessage | null })[] = [...ours.map(m => ({ at: time(m.at), message: m, counts: true })), ...starts.map(start => ({ ...start, message: null }))]
    .sort((a, b) => a.at - b.at || Number(a.message == null) - Number(b.message == null))

  let count = 0
  let sent: ClientMessage[] = []
  let thirdRecorded = false
  let from = theirs?.at == null ? time(facts.createdAt) : since
  /** The last thing we did: what the next message has to be apart from. Null before our first one. */
  let previous: number | null = null
  for (const { at, message, counts, returned } of trail) {
    const apart = previous != null && daysSince(previous, warsawDayOf(at)) >= FOLLOW_UPS.apart
    if (message == null || (message.step === 0 && apart)) {
      count = 0
      sent = []
      thirdRecorded = false
    } else if (typeof message.step === 'number' && message.step > 0) {
      count = message.step
      sent.push(message)
      thirdRecorded = message.step === 3
    } else if (message.step !== 0 && apart) {
      count += 1
      sent.push(message)
    }
    previous = returned ? null : at
    if (counts) from = at
  }
  return { count, sent, thirdRecorded, days: daysSince(from, today), begun: previous != null, apart: daysSince(previous ?? from, today) >= FOLLOW_UPS.apart }
}

/** The follow-ups the client has not answered, oldest first: the next one does not repeat them. */
export const sentFollowUps = (facts: StandingFacts, today: string): ClientMessage[] => chainOf(facts, today).sent

/**
 * Which follow-up our message to the client is, sent at `at`, for its event; the facts are those from before
 * it. 0: its day would make it one, but it answers the client or keeps a promise. Null: nothing to record.
 */
export function stepOfMessage(facts: StandingFacts, at: string): FollowUpStep | 0 | null {
  if (!OPEN.has(facts.phase) && facts.lostKind !== 'silent') return null
  const day = warsawDayOf(at)
  const { steps, wentSilent } = standingOf(facts, day)
  const { count, begun, apart } = chainOf(facts, day)
  if (!apart) return null
  if (steps.length === 0) return begun ? 0 : null
  return wentSilent != null ? 'last' : LADDER_STEPS[Math.min(count, 2)]
}

// ─── Went silent ─────────────────────────────────────────────────────────────

function silentStanding(facts: StandingFacts, today: string): Standing {
  const { lost, withClient, skippedAt } = facts
  const base = { silence: NO_SILENCE, steps: ['last'] as const, goesSilent: false }
  // The client wrote after the move, but it was not taken back: still something new for us. Not for those
  // lost before FA-A.47, which would all come up at once.
  if (lost?.lastFollowUpOn != null && withClient.some(m => !isOurs(m) && time(m.at) > time(lost.at))) {
    const due: Due = { kind: 'reply' }
    return { ...base, waitingForUs: true, due, nextStep: nextStepOf(due, facts, false), wentSilent: silentFacts(lost, null), steps: [] }
  }
  // By its day only since FA-A.47: what we wrote to one lost before that was no last follow-up.
  const byDay = (m: ClientMessage, before: ClientMessage | undefined) =>
    m.step == null && lost?.lastFollowUpOn != null && (before == null || daysSince(before.at, warsawDayOf(m.at)) >= FOLLOW_UPS.apart)
  const sent = lost == null ? undefined : withClient.findLast((m, i) =>
    isOurs(m) && time(m.at) > time(lost.at) && (m.step === 'last' || byDay(m, withClient[i + 1])))
  const last: WentSilent['last'] =
    sent != null ? { state: 'sent', on: warsawDayOf(sent.at) }
    : skippedAt != null && lost != null && time(skippedAt) > time(lost.at) ? { state: 'skipped', on: warsawDayOf(skippedAt) }
    : lost?.lastFollowUpOn != null ? { state: 'planned', on: lost.lastFollowUpOn }
    : null
  const due: Due | null = last?.state === 'planned' && last.on <= today ? { kind: 'last' } : null
  return { ...base, waitingForUs: false, due, nextStep: nextStepOf(due, facts, true), wentSilent: silentFacts(lost, last), steps: last?.state === 'sent' ? [] : base.steps }
}

const silentFacts = (lost: StandingFacts['lost'], last: WentSilent['last']): WentSilent =>
  ({ since: lost == null ? null : warsawDayOf(lost.at), from: lost?.from ?? null, last })

// ─── The next step ───────────────────────────────────────────────────────────

/**
 * A due follow-up says what to send. When we owe a reply the AI's words stand, unless it wrote them before
 * the last message or they only tell us to wait.
 */
function nextStepOf(due: Due | null, facts: StandingFacts, fresh: boolean): string | null {
  const said = facts.read?.nextStep ?? null
  if (due == null) return said
  if (due.kind !== 'reply') return NEXT_STEP[due.kind](due)
  // Without a summary the screen shows what the client wrote.
  return said == null || (fresh && !isWaitingText(said)) ? said : NEXT_STEP.reply(due)
}
