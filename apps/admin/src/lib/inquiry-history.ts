/** How the history on the inquiry card words an event (FA-A.23). */
import type { CardEvent } from '@fa/core/inquiries/card'
import { guideAmountText } from '@fa/core/inquiries/client-ready'
import { formatDepositAmount } from '@fa/core/inquiries/deposit'
import { isLostReasonCode, LOST_REASON_LABELS } from '@fa/core/inquiries/state'
import { dayMonth, shortDates } from '@fa/core/guide-requests/text'
import { tripDatesText } from '@fa/core/offers/text'
import { OFFER_FIELD_LABELS, OFFER_FIELDS } from '@fa/core/offers/fields'
import { dateText, dayOf, phaseText } from './inquiry-list'

/** Types whose own name, with spaces, would read badly; every other type is shown by its name. */
const LABELS: Record<string, string> = {
  'inquiry.created':                      'Inquiry arrived',
  'message.received':                     'Message received',
  'guide.contacted':                      'First message to the guide',
  'guide.offer_received':                 'Offer received from the guide',
  'guide.notified_paid':                  'Guide told about the deposit',
  'guide.unassigned':                     'Guide detached',
  'trip.no_dates_allowed':                'No dates allowed: voucher',
  'guide.request_push_sent':              'Guide notified about the request',
  'guide.offer_push_sent':                'Guide notified about the offer',
  'guide.dates_push_sent':                'Guide notified about the new dates',
  'guide.request_reminded':               'Guide reminded about the request',
  'review.link_sent':                     'Review link sent',
  'incident.opened':                      'Problem added',
  'incident.resolved':                    'Problem resolved',
  'offer.file_added':                     'Client offer file added',
  'offer.file_replaced':                  'Client offer file replaced',
  'offer.file_removed':                   'Client offer file removed',
  'offer.read_started':                   'Reading the client offer file',
  'offer.field_picked':                   'Client offer: option picked',
  'offer.field_typed':                    'Client offer: field typed',
  'offer.request_withdrawn':              'Request for an offer withdrawn',
  'offer.request_ready':                  'Offer ready to send',
  'offer.request_email_retried':          'E-mail about the offer: sent again',
  'offer.presented':                      'Offer presented to the client',
  'offer.accepted':                       'Client accepted the offer',
  'offer.declined':                       'Client declined the offer',
  'payment.link_details_updated':         'Payment link description changed',
  'contacts.exchanged':                   'Handed over',
  'inquiry.client_wrote_while_postponed': 'Client wrote while postponed',
  'inquiry.history_corrected':            'Arrival date corrected',
  'inquiry.brief_updated':                'Trip details changed',
  'inquiry.follow_up_skipped':            'No last follow-up',
  'inquiry.contact_added':                'E-mail added',
}

const nameOf = (type: string) => {
  const words = type.replace(/[._]/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

/** What the history knows beyond one event (FA-A.27). */
export interface HistoryContext {
  /** The dates the client asked for: what a guide who is "available" said yes to. */
  dates?:         readonly string[]
  /** Requests answered or withdrawn since: they no longer wait. */
  closedRequests?: ReadonlySet<string>
}

/** Ids of the requests the log shows answered or withdrawn. */
export function closedRequestsOf(events: readonly CardEvent[]): Set<string> {
  return new Set(events
    .filter(e => e.type === 'guide.request_answered' || e.type === 'guide.request_withdrawn')
    .map(e => text(e.payload.request_id))
    .filter(id => id != null))
}

const offerField = (value: unknown) => OFFER_FIELDS.find(field => field === value)
const READ_RESULTS: Record<string, string> = { done: 'Client offer file read', no_text: 'Client offer file has no text to read' }

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || 'Guide'
const isoDates = (value: unknown) => (Array.isArray(value) ? value.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) : [])

/** The link of a request lives for some days; after that nobody can answer it. */
export const requestExpired = (payload: Record<string, unknown>, now: number) => Date.parse(text(payload.expires_at) ?? '') <= now

/** "available 10 Feb" / "declined" / "suggests 12 Feb, 14 Feb"; null for an answer nobody knows. */
export function answerOf(answer: string | null, payload: Record<string, unknown>, dates: readonly string[]): string | null {
  switch (answer) {
    case 'accepted':    return `available${dates.length > 0 ? ` ${shortDates(dates)}` : ''}`
    case 'declined':    return 'declined'
    case 'other_dates': {
      const alt = isoDates(payload.alt_dates)
      return `suggests ${alt.length > 0 ? [...alt].sort().map(dayMonth).join(', ') : 'other dates'}`
    }
    default:            return null
  }
}

/** "EUR 2 000 (Guiding, 4 days EUR 1 600; Boat EUR 400)". */
function guideAmountDetails({ amount_cents: cents, currency, lines }: Record<string, unknown>): string | null {
  if (typeof cents !== 'number' || typeof currency !== 'string') return null
  const parts = (Array.isArray(lines) ? lines : []).flatMap((line: unknown) =>
    (line != null && typeof line === 'object' && 'name' in line && 'cents' in line && typeof line.name === 'string' && typeof line.cents === 'number'
      ? [`${line.name} ${guideAmountText(line.cents, currency)}`] : []))
  return `${guideAmountText(cents, currency)}${parts.length === 0 ? '' : ` (${parts.join('; ')})`}`
}

/** "3–6 May 2027" of two days of a payload; null when they are not days. */
function trip(start: unknown, end: unknown): string | null {
  const [from, to] = [isoDates([start]), isoDates([end])]
  return from.length + to.length < 2 ? null : tripDatesText(from[0], to[0])
}

/** Which follow-up a message was (FA-A.47). */
const stepText = (step: unknown) => (step === 'last' ? 'last follow-up' : step === 1 || step === 2 || step === 3 ? `follow-up ${step} of 3` : null)

export function eventText(
  { type, fromStatus, toStatus, payload, guideName }: CardEvent,
  now: number,
  context: HistoryContext = {},
): { what: string; details: string | null } {
  const day = (value: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(text(value) ?? '') ? dateText(String(value).slice(0, 10), dayOf(now)) : null)
  const amount = typeof payload.amount_cents === 'number' && typeof payload.currency === 'string'
    ? formatDepositAmount(payload.amount_cents, payload.currency) : null
  const join = (...parts: (string | null)[]) => parts.filter(part => part != null).join(' · ') || null

  switch (type) {
    case 'status.changed': {
      const until = day(payload.postponed_until)
      return {
        what:    `Phase: ${[fromStatus, toStatus].filter(s => s != null).map(phaseText).join(' → ')}`,
        details: join(until == null ? null : `returns ${until}`, day(payload.last_follow_up_on) == null ? null : `last follow-up ${day(payload.last_follow_up_on)}`, text(payload.reason), text(payload.note)),
      }
    }
    case 'trip.dates_changed':
      return { what: `Trip dates changed: ${[trip(payload.from_start, payload.from_end), trip(payload.trip_start, payload.trip_end)].filter(d => d != null).join(' → ')}`, details: null }
    case 'inquiry.return_date_changed':
      return { what: `Return date: ${[day(payload.from), day(payload.to)].filter(d => d != null).join(' → ')}`, details: null }
    case 'inquiry.lost': {
      const code = text(payload.lost_reason_code) ?? ''
      return { what: isLostReasonCode(code) ? `Lost: ${LOST_REASON_LABELS[code]}` : 'Lost', details: text(payload.note) }
    }
    case 'message.sent':
      return { what: payload.by_hand === true ? 'Message sent by hand from a phone' : 'Message sent', details: stepText(payload.follow_up) }
    case 'message.follow_up_set':
      return { what: 'Message sent outside the panel', details: stepText(payload.follow_up) ?? 'not a follow-up' }
    case 'inquiry.qualified_set':
      return { what: payload.value === true ? 'Marked as qualified' : 'Marked as not qualified', details: null }
    case 'offer.custom_set':
      return { what: payload.value === true ? 'Marked: has a custom offer' : 'Unmarked: no custom offer', details: null }
    case 'offer.requested':
      return { what: 'Offer asked for', details: join(day(payload.deadline) == null ? null : `due ${day(payload.deadline)}`, payload.marked === true ? 'marked: has a custom offer' : null) }
    case 'offer.request_deadline_changed':
      return { what: `Deadline of the offer: ${[day(payload.from), day(payload.to)].filter(d => d != null).join(' → ')}`, details: null }
    case 'offer.request_sent':
      return { what: payload.by_hand === true ? 'Offer marked as sent' : 'Offer sent to the client', details: null }
    case 'offer.request_emailed':
      return { what: payload.sent === true ? 'E-mail about the offer sent' : 'The e-mail about the offer didn\'t go out', details: null }
    case 'offer.file_read':
      return {
        what:    READ_RESULTS[text(payload.state) ?? ''] ?? 'Client offer file could not be read',
        details: payload.state === 'done' && typeof payload.fields_read === 'number' ? `${payload.fields_read} of ${OFFER_FIELDS.length} fields` : null,
      }
    case 'offer.field_picked':
    case 'offer.field_typed':
    case 'offer.field_ticked': {
      const field = offerField(payload.field)
      const ticked = payload.value === true ? 'Client offer: field confirmed' : 'Client offer: field no longer confirmed'
      return { what: LABELS[type] ?? ticked, details: field == null ? null : OFFER_FIELD_LABELS[field] }
    }
    case 'offer.published':
      return {
        what:    'Client offer confirmed for the guide',
        details: Array.isArray(payload.fields) ? join(...payload.fields.map(f => { const field = offerField(f); return field == null ? null : OFFER_FIELD_LABELS[field] })) : null,
      }
    case 'agent.auto_send_decided':
      return {
        what:    payload.sent === true ? 'Bot sent its reply' : 'Bot did not send its reply',
        details: Array.isArray(payload.reasons) ? join(...payload.reasons.map(text)) : null,
      }
    case 'conversation.added':
      return { what: 'Conversation added from screenshots', details: typeof payload.messages === 'number' ? `${payload.messages} ${payload.messages === 1 ? 'message' : 'messages'}` : null }
    case 'payment.received':   return { what: 'Deposit received', details: amount }
    case 'payment.refunded':   return { what: 'Refund', details: join(amount, day(payload.refunded_on), payload.stripe_refund_id == null ? 'marked by hand' : 'made in Stripe') }
    case 'payment.refund_taken_back': return { what: 'Refund taken back', details: join(amount, day(payload.refunded_on)) }
    case 'payment.refund_failed':     return { what: 'Refund did not go through in Stripe', details: join(amount, day(payload.refunded_on)) }
    case 'payment.refund_refused':    return { what: 'Refund in Stripe not counted', details: join(amount, day(payload.refunded_at), text(payload.reason)) }
    case 'payment.link_sent':  return { what: 'Payment link created', details: amount }
    case 'deposit.amount_set': return { what: 'Deposit amount set', details: amount }
    case 'guide.assigned':
      return { what: `${payload.previous_guide_id == null ? 'Guide assigned' : 'Guide changed'}${guideName == null ? '' : `: ${guideName}`}`, details: null }
    case 'guide.amount_set':
      return { what: 'Guide amount set', details: guideAmountDetails(payload) }
    case 'guide.request_sent': {
      const id = text(payload.request_id)
      const open = id != null && context.closedRequests != null && !context.closedRequests.has(id)
      // With WhatsApp the panel makes the request and the person sends it from their phone (FA-A.46).
      const what = payload.channel === 'whatsapp' ? 'Request created for' : 'Request sent to'
      return { what: `${what} ${firstName(guideName)}`, details: open ? (requestExpired(payload, now) ? 'no answer, link expired' : 'waiting') : null }
    }
    case 'guide.request_answered': {
      const answer = answerOf(text(payload.answer), payload, context.dates ?? [])
      return { what: answer == null ? `${firstName(guideName)} answered the request` : `${firstName(guideName)}: ${answer}`, details: null }
    }
    default:
      return { what: LABELS[type] ?? nameOf(type), details: null }
  }
}

const ACTORS: Record<CardEvent['actor'], string | null> = { admin: null, guide: 'Guide', system: 'System', agent: 'AI', angler: 'Client' }

/** Null when the log does not say which person it was. */
export const eventWho = (event: CardEvent) => event.actorName ?? ACTORS[event.actor]
