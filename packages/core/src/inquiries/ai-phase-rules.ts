/**
 * What the AI may do to a phase (FA-A.21). The model proposes; this file decides. Pure: the same
 * proposal and the same state always give the same decision, so it is asked twice in a pass — on the
 * state the model read, and on the state right before the change.
 */

import type { InquiryAnswer, ThreadEntry } from '../ai/read-inquiry'
import { parseIsoDateStrict, warsawToday } from './dates'
import { canonicalStatus, canTransition, isInquiryStatus, type InquiryStatus } from './state'

/**
 * The phases the AI may set, from each phase. Anything not listed is refused: New, Awaiting payment,
 * Paid, Completed and Cancelled are never a target, and from Paid, Completed, Cancelled and Postponed
 * it changes nothing. `canTransition()` still applies on top (New → Offer presented is not allowed there).
 */
const AI_MAY: Record<InquiryStatus, readonly InquiryStatus[]> = {
  new:              ['waiting_guide', 'postponed', 'lost'],
  qualifying:       ['waiting_guide', 'offer_presented', 'postponed', 'lost'],
  waiting_guide:    ['qualifying', 'offer_presented', 'postponed', 'lost'],
  offer_presented:  ['qualifying', 'waiting_guide', 'postponed', 'lost'],
  awaiting_payment: ['qualifying', 'waiting_guide', 'offer_presented', 'postponed', 'lost'],
  lost:             ['qualifying', 'postponed'],
  paid:             [],
  completed:        [],
  postponed:        [],
  cancelled:        [],
}

export interface PhaseState {
  status:          string
  /**
   * When a person last set the phase, or last sent a guide request from the panel. Only something
   * that happened later can justify a change by the AI. Null: never.
   */
  lastManualAt:    string | null
  /** When the inquiry entered its present phase; null when no event says so. */
  phaseSince:      string | null
  /** The message that justified the last change, when the AI made it. Nothing older can justify the next one. */
  lastEvidenceId:  string | null
}

type Refusal =
  | 'phase_not_allowed'
  | 'evidence_unknown'
  | 'evidence_wrong_kind'
  | 'evidence_not_delivered'
  | 'evidence_older_than_manual_change'
  | 'evidence_older_than_phase'
  | 'no_price_in_evidence'
  | 'no_usable_return_date'

export type PhaseDecision =
  | { kind: 'keep' }
  | { kind: 'refuse'; refusal: Refusal }
  | {
      kind:           'move'
      to:             InquiryStatus
      evidence:       ThreadEntry
      lostReasonCode: string | null
      postponedUntil: string | null
    }

const time = (iso: string) => Date.parse(iso)
const refuse = (refusal: Refusal): PhaseDecision => ({ kind: 'refuse', refusal })

const isFromClient = (e: ThreadEntry) => e.from === 'client' && (e.kind === 'message' || e.kind === 'form')
const isOurMessage = (e: ThreadEntry, to: 'client' | 'guide') => e.kind === 'message' && e.from === 'fjordanglers' && e.to === to

/** From these our own question to the client may justify going back to Collecting info (tj, 2026-12-19). */
const ASKS_AGAIN_FROM: readonly InquiryStatus[] = ['waiting_guide', 'offer_presented', 'awaiting_payment']

/** Who must have written the entry that justifies each phase. */
function isRightKind(from: InquiryStatus, to: InquiryStatus, e: ThreadEntry): boolean {
  if (to === 'qualifying' && ASKS_AGAIN_FROM.includes(from) && isOurMessage(e, 'client')) return true
  if (to === 'offer_presented') return isOurMessage(e, 'client')
  if (to === 'waiting_guide') return e.kind === 'guide_request' || isOurMessage(e, 'client') || isOurMessage(e, 'guide')
  return isFromClient(e)
}

export function decidePhase(answer: InquiryAnswer, thread: ThreadEntry[], state: PhaseState): PhaseDecision {
  const from = canonicalStatus(state.status)
  const to = answer.phase
  if (to === 'keep' || to === from) return { kind: 'keep' }
  if (!isInquiryStatus(from) || !AI_MAY[from].includes(to) || !canTransition(from, to)) return refuse('phase_not_allowed')

  const evidence = thread.find(e => e.ref === answer.evidence)
  if (evidence == null) return refuse('evidence_unknown')
  if (!isRightKind(from, to, evidence)) return refuse('evidence_wrong_kind')
  if (!evidence.delivered) return refuse('evidence_not_delivered')

  if (state.lastManualAt != null) {
    const at = time(evidence.at), manual = time(state.lastManualAt)
    // The panel's own request is at that very moment, and justifies itself.
    if (evidence.kind === 'guide_request' ? at < manual : at <= manual) return refuse('evidence_older_than_manual_change')
  }

  const previous = thread.find(e => e.messageId != null && e.messageId === state.lastEvidenceId)
  if (previous != null && time(evidence.at) <= time(previous.at)) return refuse('evidence_older_than_phase')

  if (from === 'lost') {
    // Without a record of the loss only the very last word of the thread can reopen it.
    const isNews = state.phaseSince != null
      ? time(evidence.at) > time(state.phaseSince)
      : evidence === thread.filter(e => e.kind === 'message').at(-1)
    if (!isNews) return refuse('evidence_older_than_phase')
  }
  if (from === 'awaiting_payment') {
    // Only the client moves an inquiry that waits for money; our message with the link does not.
    const since = state.phaseSince == null ? null : time(state.phaseSince)
    const isNews = since == null
      ? isFromClient(evidence)
      : time(evidence.at) > since && thread.some(e => isFromClient(e) && time(e.at) > since)
    if (!isNews) return refuse('evidence_older_than_phase')
  }

  if (to === 'qualifying' && !isFromClient(evidence)) {
    // Our question alone is no reason: the client must have written since the phase began, and we asked after that.
    const since = state.phaseSince == null ? Infinity : time(state.phaseSince)
    if (time(evidence.at) <= since || !thread.some(e => isFromClient(e) && time(e.at) > since)) return refuse('evidence_older_than_phase')
  }

  if (to === 'offer_presented' && !quotesPrice(answer, evidence)) return refuse('no_price_in_evidence')

  let postponedUntil: string | null = null
  if (to === 'postponed') {
    postponedUntil = returnDate(answer.return_date, evidence.at)
    if (postponedUntil == null) return refuse('no_usable_return_date')
  }

  // The client wrote, so silence cannot be the reason.
  const code = answer.lost_reason_code
  const lostReasonCode = to !== 'lost' ? null : code == null || code === 'client_silent' ? 'other' : code
  return { kind: 'move', to, evidence, lostReasonCode, postponedUntil }
}

// ─── Return date ──────────────────────────────────────────────────────────────

const warsawDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })
const isoDate = (y: number, m: number, d: number) =>
  `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/**
 * The date the client comes back. A month without a day is its first day; without a year, the next
 * such date after the message. Null when there is no month, no such date, or it has passed.
 */
export function returnDate(
  said: InquiryAnswer['return_date'],
  messageAt: string,
  today: string = warsawToday(),
): string | null {
  if (said?.month == null) return null
  const day = said.day ?? 1
  const written = warsawDate(messageAt)
  let date: string
  if (said.year != null) {
    date = isoDate(said.year, said.month, day)
  } else {
    const year = Number(written.slice(0, 4))
    date = isoDate(year, said.month, day)
    if (date < written) date = isoDate(year + 1, said.month, day)
  }
  return parseIsoDateStrict(date) && date >= today ? date : null
}

// ─── Price ────────────────────────────────────────────────────────────────────

const squash = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

/** The quoted price stands word for word in the message that is said to be the offer. */
function quotesPrice(answer: InquiryAnswer, evidence: ThreadEntry): boolean {
  const { offer } = answer
  if (offer == null || offer.message !== evidence.ref) return false
  const quote = squash(offer.price_quote)
  return /\d/.test(quote) && squash(evidence.text).includes(quote)
}

const CURRENCY_SIGNS: Record<string, RegExp> = {
  EUR: /€|\beur/i,
  USD: /\$|\busd|dollar/i,
  NZD: /\$|\bnzd/i,
  ISK: /\bisk|\bkr|króna|krona/i,
  NOK: /\bnok|\bkr/i,
  SEK: /\bsek|\bkr/i,
  DKK: /\bdkk|\bkr/i,
  GBP: /£|\bgbp|pound/i,
  PLN: /zł|\bpln/i,
}

/** Every amount written in a text, in hundredths: "1 200", "1.200,50", "1,200", "950". */
export function amountsIn(text: string): number[] {
  const found = text.match(/\d{1,3}(?:[ \u00a0\u202f.,'’]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)/g) ?? []
  return found.map(raw => {
    const decimals = /[.,](\d{1,2})$/.exec(raw)
    const whole = (decimals != null ? raw.slice(0, decimals.index) : raw).replace(/\D/g, '')
    return Number(whole) * 100 + (decimals != null ? Number(decimals[1].padEnd(2, '0')) : 0)
  })
}

/**
 * The price of the whole trip as we sent it to the client, or null. Accepted only when the number and
 * the currency stand in a delivered message of ours to the client; the model's word is not enough.
 */
export function sentPrice(answer: InquiryAnswer, thread: ThreadEntry[]): { cents: number; currency: string } | null {
  const { offer } = answer
  if (offer?.total_amount == null || offer.currency == null) return null
  const message = thread.find(e => e.ref === offer.message)
  if (message == null || !isOurMessage(message, 'client') || !message.delivered || !quotesPrice(answer, message)) return null

  const currency = offer.currency.trim().toUpperCase()
  const cents = Math.round(offer.total_amount * 100)
  if (cents <= 0 || !Object.hasOwn(CURRENCY_SIGNS, currency) || !CURRENCY_SIGNS[currency].test(message.text)) return null
  return amountsIn(offer.price_quote).includes(cents) ? { cents, currency } : null
}
