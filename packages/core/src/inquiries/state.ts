/**
 * The inquiry state machine — docs/01-architecture.md §4.
 *
 * A phase says **whether the client replied and who we are waiting for**, not a step in a
 * linear pipeline, because the angler and the guide conversations run in parallel and loop.
 *
 *   new ─▶ qualifying ◀─▶ waiting_guide ◀─▶ offer_presented ─▶ awaiting_payment ─▶ paid ─▶ completed
 *    └────────────────────▶ (complete brief)
 *
 *   any phase before payment ─▶ postponed (with a date) ─▶ the phase it came from
 *                                                        └▶ paid, only by a deposit (transitionToPaid)
 *   any phase except completed ─▶ lost | cancelled
 *   lost ─▶ qualifying | waiting_guide | offer_presented   (the angler came back, FA-1.76)
 *   lost ─▶ postponed ─▶ qualifying   (they will come back later, FA-A.47)
 *
 * `lost` is of two kinds, told apart by the loss reason (lostKindOf): the client said no, or they went
 * silent. A silent client who writes goes back by themselves, and one who pays becomes `paid`.
 *
 * `new` becomes `qualifying` ("Collecting info") by itself on the client's first message —
 * incoming-message.ts. Handover is a tick (`handed_over_at`), not a phase — handover.ts.
 *
 * `inquiries.status` is changed by `transition()` and by nothing else. Webhooks, the
 * agent, the admin StatusChanger and any cron all call this one function, so every
 * change leaves a `status.changed` row in `inquiry_events` (CLAUDE.md rule 5).
 */

import { emitEvent, type EventActor, type EventClient } from '../events/emit'
import type { EventChannel, EventSource } from '../events/types'
import { parseIsoDateStrict, warsawToday } from './dates'
import { lastFollowUpDay } from './follow-up'
import { readFunnelFacts, type FunnelDeps } from './funnel-facts'

// ─── Statuses ─────────────────────────────────────────────────────────────────

export const STATUSES = [
  'new',
  'qualifying',
  'waiting_guide',
  'offer_presented',
  'awaiting_payment',
  'paid',
  'completed',
  'postponed',
  'lost',
  'cancelled',
] as const

export type InquiryStatus = typeof STATUSES[number]

const STATUS_SET: ReadonlySet<string> = new Set<string>(STATUSES)

export function isInquiryStatus(value: string): value is InquiryStatus {
  return STATUS_SET.has(value)
}

/**
 * `handed_over` was a phase until FA-A.20 and is still allowed by the database, so a row
 * written by the old code can hold it. It means `paid`; read a status through this
 * before comparing it.
 */
export function canonicalStatus(value: string): string {
  return value === 'handed_over' ? 'paid' : value
}

/** What the pill says in the admin panel. */
export const STATUS_LABELS: Record<InquiryStatus, string> = {
  new:              'New',
  qualifying:       'Collecting info',
  waiting_guide:    'Waiting guide',
  offer_presented:  'Offer presented',
  awaiting_payment: 'Awaiting payment',
  paid:             'Paid',
  completed:        'Completed',
  postponed:        'Postponed',
  lost:             'Lost',
  cancelled:        'Cancelled',
}

/** The one line that explains the status to a human. */
export const STATUS_MEANINGS: Record<InquiryStatus, string> = {
  new:              'The client has not replied yet',
  qualifying:       'The client replied, we collect the trip details',
  waiting_guide:    'We asked a guide for availability or price',
  offer_presented:  'The angler has a concrete offer',
  awaiting_payment: 'Payment link sent',
  paid:             'Deposit received',
  completed:        'Trip happened',
  postponed:        'The client comes back on a given date',
  lost:             'We did not win it — can be restored if the angler comes back',
  cancelled:        'Terminal — called off',
}

// ─── Allowed transitions ──────────────────────────────────────────────────────

/**
 * Two rules shape this table:
 *
 *   • The middle of the process loops. `qualifying`, `waiting_guide` and
 *     `offer_presented` reach each other in both directions — the angler changes the
 *     dates after seeing an offer and we are back at the guide.
 *   • The money path is strict. `awaiting_payment` is reachable only from
 *     `offer_presented`, and `paid` only from `awaiting_payment`. Nothing else can
 *     make an inquiry look booked.
 *
 * Leaving `awaiting_payment` backwards into the loop is allowed (a deal reopens before
 * it is paid); that does not weaken the rule above, because `paid` still has exactly
 * one way in.
 *
 * Every phase except `completed` can go to `lost` or `cancelled`.
 *
 * `postponed` (FA-A.20) is reachable from every phase before payment and returns only to
 * the phase it was postponed from. That phase is data of the row, not of this table, so
 * `nextStatuses()` adds it; a postponed inquiry never gets closer to money by coming back.
 *
 * `lost` is not terminal (FA-1.76, tj D5 a): anglers come back weeks later, so a lost
 * inquiry can be restored into the loop — `qualifying`, `waiting_guide` or
 * `offer_presented` — and nowhere else. The money path above is unchanged: a restored
 * inquiry still reaches `awaiting_payment` only through `offer_presented`, and `paid`
 * only through `awaiting_payment`. `transition()` clears `lost_reason*` on the way out.
 * It can also be postponed with a date (FA-A.47); from there it returns to `qualifying`.
 * `completed` and `cancelled` stay terminal.
 */
const LOOP: readonly InquiryStatus[] = ['qualifying', 'waiting_guide', 'offer_presented']
const OUT:  readonly InquiryStatus[] = ['lost', 'cancelled']
/** Out of a phase before payment. */
const PAUSE_OR_OUT: readonly InquiryStatus[] = ['postponed', ...OUT]

export const ALLOWED_TRANSITIONS: Record<InquiryStatus, readonly InquiryStatus[]> = {
  // A lead that arrives with a complete brief goes straight to a guide — there is
  // nothing left to ask the angler first (tj, 16 IX).
  new:              ['qualifying', 'waiting_guide', ...PAUSE_OR_OUT],
  qualifying:       [...LOOP.filter(s => s !== 'qualifying'), ...PAUSE_OR_OUT],
  waiting_guide:    [...LOOP.filter(s => s !== 'waiting_guide'), ...PAUSE_OR_OUT],
  offer_presented:  [...LOOP.filter(s => s !== 'offer_presented'), 'awaiting_payment', ...PAUSE_OR_OUT],
  awaiting_payment: ['paid', ...LOOP, ...PAUSE_OR_OUT],
  paid:             ['completed', ...OUT],
  completed:        [],
  postponed:        [...OUT],
  lost:             [...LOOP, 'postponed'],
  cancelled:        [],
}

/** Where the inquiry can go. For a postponed one pass `postponed_from` — the way back. */
export function nextStatuses(from: string, postponedFrom?: string | null): readonly InquiryStatus[] {
  const status = canonicalStatus(from)
  if (!isInquiryStatus(status)) return []
  if (status === 'postponed' && postponedFrom != null && isInquiryStatus(postponedFrom)) {
    return [postponedFrom, ...ALLOWED_TRANSITIONS.postponed]
  }
  return ALLOWED_TRANSITIONS[status]
}

export function canTransition(from: string, to: string, postponedFrom?: string | null): boolean {
  return isInquiryStatus(to) && nextStatuses(from, postponedFrom).includes(to)
}

/** Every row that is not postponed holds these nulls (`inquiries_postponed_check`). */
export const NOT_POSTPONED = {
  postponed_until:           null,
  postponed_from:            null,
  postponed_client_wrote_at: null,
} as const

// ─── stage_reached ────────────────────────────────────────────────────────────

/**
 * `stage_reached` is the legacy four-step funnel column kept by a trigger that only
 * ever lets it advance (`inquiries_stage_must_advance`). It stays a cache computed
 * from the status until stage 4 drops it; `lost`, `cancelled` and `postponed` leave it alone,
 * because how far an inquiry got is exactly what we want to count after losing it.
 */
const STAGE_BY_STATUS: Record<InquiryStatus, string | null> = {
  new:              'inquiry',
  qualifying:       'inquiry',
  waiting_guide:    'inquiry',
  offer_presented:  'offer_sent',
  awaiting_payment: 'offer_sent',
  paid:             'deposit_paid',
  completed:        'completed',
  postponed:        null,
  lost:             null,
  cancelled:        null,
}

export function stageReachedFor(status: InquiryStatus): string | null {
  return STAGE_BY_STATUS[status]
}

// ─── Loss reason codes ────────────────────────────────────────────────────────

/**
 * The one place this list lives (FA-1.38 round 2 — was duplicated in `history.ts`,
 * `RecordPastLossForm.tsx` and `StatusChanger.tsx`). Order and values must match the
 * CHECK constraint exactly: `supabase/migrations/20260910111336_inquiries_lost_reason_code.sql`.
 */
export const LOST_REASON_CODE_KEYS = [
  'client_silent',
  'no_guide',
  'guide_slow',
  'price',
  'changed_plans',
  'went_elsewhere',
  'other',
] as const

export type LostReasonCode = typeof LOST_REASON_CODE_KEYS[number]

export function isLostReasonCode(value: string): value is LostReasonCode {
  return (LOST_REASON_CODE_KEYS as readonly string[]).includes(value)
}

/** What the admin UI shows for each code. */
export const LOST_REASON_LABELS: Record<LostReasonCode, string> = {
  client_silent:  'Client went silent',
  no_guide:       'No guide available',
  guide_slow:     'Guide too slow',
  price:          'Price too high',
  changed_plans:  'Client changed plans',
  went_elsewhere: 'Went to another operator',
  other:          'Other',
}

/** `silent`: the client stopped answering ("Went silent"). `lost`: they said no, or it could not work. */
export type LostKind = 'lost' | 'silent'

/** Which kind of Lost a row is; null when it is not lost. The only place that reads it out of the reason. */
export function lostKindOf(row: { status: string; lost_reason_code: string | null }): LostKind | null {
  if (row.status !== 'lost') return null
  return row.lost_reason_code === 'client_silent' ? 'silent' : 'lost'
}

// ─── transition ───────────────────────────────────────────────────────────────

export class TransitionError extends Error {
  /** `stale`: the inquiry is no longer what the caller saw; reading it again may be enough. */
  constructor(message: string, readonly stale = false) {
    super(message)
    this.name = 'TransitionError'
  }
}

export interface TransitionOptions {
  actor:            EventActor
  /** Why — free text from the admin, or a short machine reason. Lands in the payload. */
  reason?:          string | null
  channel?:         EventChannel | null
  /** How this reached us. `app` unless a webhook or a cron is calling. */
  source?:          EventSource
  /** Required when `to` is `lost` — the code list lives in the admin UI (FA-0.16). */
  lostReasonCode?:  string | null
  /** Optional free-text note stored next to the code. */
  lostReason?:      string | null
  /** Required when `to` is `postponed`: the date the client comes back, 'YYYY-MM-DD'. */
  postponedUntil?:  string | null
  /** Move only from this status; from any other the call throws (FA-A.21: a decision made on it). */
  expectedFrom?:    string
  /** The message that justifies the change, when there is one (FA-A.21). Lands in the payload. */
  evidenceMessageId?: string | null
  /** What else the app lets the funnel facts of the event use. Without it: only the inquiry and its offers. */
  funnel?:          FunnelDeps
}

export interface TransitionResult {
  from: InquiryStatus | string
  to:   InquiryStatus
}

/** The date of coming back: a real calendar date, today (Warsaw) or later. */
export function requireReturnDate(value: string | null | undefined): string {
  if (value == null || value === '') {
    throw new TransitionError('A return date is required when postponing.')
  }
  if (!parseIsoDateStrict(value)) {
    throw new TransitionError(`Invalid return date ${JSON.stringify(value)} — expected YYYY-MM-DD`)
  }
  const today = warsawToday()
  if (value < today) {
    throw new TransitionError(`The return date ${value} is in the past (today is ${today} in Europe/Warsaw)`)
  }
  return value
}

/**
 * Moves one inquiry to `to` and records it.
 *
 * Order matters: the status update is a compare-and-set on the status we read, so two
 * concurrent callers cannot both think they made the change; only then is the event
 * written. If the event cannot be written the status is put back and the call throws —
 * a state change nobody can see in the log is worse than no state change.
 *
 * Throws `TransitionError`; callers turn that into their own result shape.
 */
export async function transition(
  client: EventClient,
  inquiryId: string,
  to: InquiryStatus,
  opts: TransitionOptions,
): Promise<TransitionResult> {
  return move(client, inquiryId, to, opts, canTransition)
}

async function move(
  client: EventClient,
  inquiryId: string,
  to: InquiryStatus,
  opts: TransitionOptions,
  isAllowed: typeof canTransition,
): Promise<TransitionResult> {
  if (!isInquiryStatus(to)) {
    throw new TransitionError(`Unknown status ${JSON.stringify(to)}`)
  }
  if (to === 'lost' && (opts.lostReasonCode == null || opts.lostReasonCode === '')) {
    // Wording kept verbatim from FA-0.16 — the admin knows this sentence.
    throw new TransitionError('A loss reason is required when marking as lost.')
  }
  const postponedUntil = to === 'postponed' ? requireReturnDate(opts.postponedUntil) : null

  const { data: current, error: readError } = await client
    .from('inquiries')
    .select('id, status, lost_reason_code, lost_reason, postponed_until, postponed_from, postponed_client_wrote_at')
    .eq('id', inquiryId)
    .maybeSingle()

  if (readError != null) {
    throw new TransitionError(`Could not read inquiry ${inquiryId}: ${readError.message}`)
  }
  if (current == null) {
    throw new TransitionError(`Inquiry ${inquiryId} not found`)
  }

  const from = current.status
  if (opts.expectedFrom != null && opts.expectedFrom !== from) {
    throw new TransitionError(`Inquiry ${inquiryId} changed underneath us — it is no longer ${opts.expectedFrom}`, true)
  }
  if (canonicalStatus(from) === to) {
    throw new TransitionError(`Inquiry is already ${STATUS_LABELS[to]}`)
  }
  if (!isAllowed(from, to, current.postponed_from)) {
    const allowed = nextStatuses(from, current.postponed_from)
    throw new TransitionError(
      `${from} → ${to} is not an allowed transition` +
      (allowed.length > 0 ? ` (from ${from} you can go to: ${allowed.join(', ')})` : ''),
    )
  }

  const stage = stageReachedFor(to)
  const before = {
    lost_reason_code:          current.lost_reason_code,
    lost_reason:               current.lost_reason,
    postponed_until:           current.postponed_until,
    postponed_from:            current.postponed_from,
    postponed_client_wrote_at: current.postponed_client_wrote_at,
  }
  const patch = {
    status:           to,
    lost_reason_code: to === 'lost' ? opts.lostReasonCode ?? null : null,
    lost_reason:      to === 'lost' ? opts.lostReason?.trim() ?? null : null,
    ...NOT_POSTPONED,
    // From Lost there is no phase to go back to: the conversation starts again.
    ...(postponedUntil != null ? { postponed_until: postponedUntil, postponed_from: from === 'lost' ? 'qualifying' : from } : {}),
    ...(stage != null ? { stage_reached: stage } : {}),
  }

  // Read before the change, so the status and its event stay close together. Never throws.
  const facts = await readFunnelFacts(client, inquiryId, opts.funnel)

  // Compare-and-set on the status we just read.
  const { data: updated, error: updateError } = await client
    .from('inquiries')
    .update(patch)
    .eq('id', inquiryId)
    .eq('status', from)
    .select('id')
    .maybeSingle()

  if (updateError != null) {
    throw new TransitionError(`Could not move inquiry ${inquiryId} to ${to}: ${updateError.message}`)
  }
  if (updated == null) {
    throw new TransitionError(
      `Inquiry ${inquiryId} changed underneath us — it is no longer ${from}. Reload and try again.`, true,
    )
  }

  const source: EventSource = opts.source ?? 'app'

  try {
    await emitEvent(client, {
      inquiryId,
      type:       'status.changed',
      actor:      opts.actor,
      source,
      channel:    opts.channel ?? 'app',
      fromStatus: from,
      toStatus:   to,
      payload:    {
        ...(opts.reason != null && opts.reason !== '' ? { reason: opts.reason } : {}),
        ...(postponedUntil != null ? { postponed_until: postponedUntil } : {}),
        // Only since FA-A.47: a client lost before it gets no last follow-up by itself.
        ...(lostKindOf(patch) === 'silent' ? { last_follow_up_on: lastFollowUpDay(warsawToday()) } : {}),
        ...(opts.evidenceMessageId != null ? { evidence_message_id: opts.evidenceMessageId } : {}),
        ...(Object.keys(facts).length > 0 ? { facts } : {}),
      },
    })
  } catch (eventError) {
    // Put the status back; an unlogged change would quietly corrupt every time metric.
    await client
      .from('inquiries')
      .update({ status: from, ...before })
      .eq('id', inquiryId)
      .eq('status', to)
    throw new TransitionError(
      `Could not record the status change, so it was rolled back: ${(eventError as Error).message}`,
    )
  }

  if (to === 'lost') {
    // Second event, after the first one is safely written. If this throws, the status
    // and status.changed stand — the loss is visible, the reason breakdown is not.
    await emitEvent(client, {
      inquiryId,
      type:    'inquiry.lost',
      actor:   opts.actor,
      source,
      channel: opts.channel ?? 'app',
      payload: {
        lost_reason_code: opts.lostReasonCode,
        ...(opts.lostReason != null && opts.lostReason !== '' ? { note: opts.lostReason } : {}),
      },
    })
  }

  return { from, to }
}

/**
 * A deposit landed: the inquiry becomes `paid`.
 *
 * The client can pay a live link while the inquiry is postponed, whatever phase it was postponed from,
 * and that ends in `paid` (tj, 2026-12-20). From `awaiting_payment` it first returns there, so both
 * steps are in the history (tj, 2026-12-19); from an earlier phase it goes straight to `paid`, because
 * it never waited for a payment. A client who went silent and then pays the link that stayed active ends
 * in `paid` too (tj, 2026-12-30). This is the only way from either to `paid`: the table, and with it
 * `transition()` and every manual choice, does not have it. Other phases, a classic Lost among them,
 * follow the table.
 */
export async function transitionToPaid(
  client: EventClient,
  inquiryId: string,
  opts: Pick<TransitionOptions, 'actor' | 'channel' | 'source' | 'reason' | 'funnel'>,
): Promise<TransitionResult> {
  const { data: current, error } = await client
    .from('inquiries')
    .select('status, postponed_from, lost_reason_code')
    .eq('id', inquiryId)
    .maybeSingle()
  if (error != null) {
    throw new TransitionError(`Could not read inquiry ${inquiryId}: ${error.message}`)
  }
  if (current != null && lostKindOf(current) === 'silent') {
    return move(client, inquiryId, 'paid', { ...opts, expectedFrom: 'lost' }, () => true)
  }
  if (current?.status !== 'postponed') return transition(client, inquiryId, 'paid', opts)
  if (current.postponed_from === 'awaiting_payment') {
    await transition(client, inquiryId, 'awaiting_payment', {
      ...opts, reason: 'The client paid while the inquiry was postponed',
    })
    return transition(client, inquiryId, 'paid', opts)
  }
  return move(client, inquiryId, 'paid', { ...opts, expectedFrom: 'postponed' }, () => true)
}

/**
 * A phase picked by a person in the new panel (FA-A.23). Paid without a deposit is refused: a booking is
 * a paid deposit, not a phase someone set (CLAUDE.md rule 7). Recording one is `recordPastPayment()`.
 */
export async function changePhaseByHand(
  client: EventClient,
  inquiryId: string,
  to: InquiryStatus,
  opts: TransitionOptions,
): Promise<TransitionResult> {
  if (to === 'paid') {
    const { data, error } = await client.from('inquiries').select('deposit_paid_at').eq('id', inquiryId).maybeSingle()
    if (error != null) throw new TransitionError(`Could not read inquiry ${inquiryId}: ${error.message}`)
    if (data != null && data.deposit_paid_at == null) {
      throw new TransitionError('No deposit is recorded. Enter the amount, the currency and the payment date.')
    }
  }
  return transition(client, inquiryId, to, opts)
}
