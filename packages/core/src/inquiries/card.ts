/**
 * The card of one inquiry in the new panel (FA-A.23): facts, summary, the whole conversation, history.
 * SERVER-ONLY and guarded by the caller, like ./list. It returns only what the screen shows, and throws
 * when anything cannot be read; null means there is no such inquiry.
 */
import { namesOf } from '@fa/db/auth/names'
import type { DbClient } from '@fa/db/db-client'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import { storedAttachmentsOf } from '@fa/db/shared/message-attachments'
import type { ActorKind } from '../events/types'
import { openRefusals, shownRefunds, shownRefusal, twinsOf, type ShownRefund } from '../money/refunds'
import { experienceCountriesOf } from './experience-lookup'
import { silenceOf, warsawDayOf, type Silence } from './follow-up'
import {
  arrivalOf, authorOf, firstMessageChannel, latestOf, REACHED, tripFacts, type FirstMessageChannel, type MessageAuthor, type MessageChannel,
  type TripFacts,
} from './screen-facts'
import { canonicalStatus, nextStatuses, type InquiryStatus } from './state'

export interface CardMessage {
  id:      string
  from:    MessageAuthor
  /** `form` and `typed`: the text of the inquiry itself, always the first one. */
  channel: MessageChannel | FirstMessageChannel
  at:      string
  text:    string
  /** The guide it was written to or by, when the message names one (FA-A.38). */
  guideName: string | null
  /** Files that went out with it (FA-A.35); `path` says which one to open. */
  files:   { path: string; name: string; size: number }[]
}

export interface CardEvent {
  id:         string
  type:       string
  fromStatus: string | null
  toStatus:   string | null
  channel:    string | null
  payload:    Record<string, unknown>
  actor:      ActorKind
  /** The person of the team or the guide, when the event says which one. */
  actorName:  string | null
  /** The guide the event is about (`payload.guide_id`), when the event names one (FA-A.27). */
  guideName:  string | null
  at:         string
}

export interface InquiryCard extends TripFacts {
  id:             string
  name:           string
  /** Null: only a phone or an Instagram name is known (FA-A.37). */
  email:          string | null
  phone:          string | null
  /** Without @; for the team only. */
  instagram:      string | null
  /** As stored: an action sends it back, to say which phase the person saw. */
  status:         string
  /** Through canonicalStatus(). */
  phase:          string
  /** Where a person may move it: exactly nextStatuses(). */
  next:           readonly InquiryStatus[]
  depositPaid:    boolean
  /** Refunds of the deposit that count, oldest first (FA-A.40). */
  refunds:        ShownRefund[]
  /** Of those: marked by hand while Stripe has one of the same amount. */
  twinRefunds:    string[]
  /** Stripe refunds that do not fit the deposit, so they do not count. */
  refusedRefunds: { cents: number; currency: string; on: string }[]
  /** What can still be refunded, and since when; null without a paid deposit or once all of it is refunded. */
  refundable:     { cents: number; currency: string; paidOn: string } | null
  /** 'YYYY-MM-DD', only while postponed. */
  postponedUntil: string | null
  clientWrote:    boolean
  handedOver:     { at: string; by: string | null } | null
  /** In Polish; null until the AI has written one. */
  summary:        { headline: string; agreed: string[]; missing: string[]; nextStep: string | null } | null
  /** Oldest first, only what reached someone. */
  thread:         CardMessage[]
  /** Oldest first, everything the event log holds. */
  history:        CardEvent[]
  /** What this card shows reaches up to here; for markInquiryRead(). */
  seenThrough:    string
  /** Days of silence on each side, as on the list (FA-A.25). */
  silence:        Silence
  /** When the after-trip message last went out with our Trustpilot link (FA-A.38). */
  reviewLinkSentAt: string | null
  /** The dates the client asked for, 'YYYY-MM-DD', sorted (FA-A.27). */
  requestedDates: string[]
}

const COLUMNS = `
  id, angler_name, angler_email, angler_phone, angler_instagram, status, source, message, created_at, deposit_paid_at,
  deposit_amount_cents, deposit_currency, deposit_refunds(id, amount_cents, currency, refunded_on, stripe_refund_id, taken_back_at),
  postponed_until, postponed_from, postponed_client_wrote_at, handed_over_at, handed_over_by,
  trip_country, party_size, trip_length, brief, trip_id, experience_page_id, requested_dates,
  details:inquiry_trip_details(confirmed_party_size),
  ai:inquiry_ai_summaries(headline, details, trip_location, trip_party_size, trip_days)
` as const

type Timed = { id: string; occurred_at: string; created_at: string }
const oldestFirst = (a: Timed, b: Timed) =>
  Date.parse(a.occurred_at) - Date.parse(b.occurred_at)
  || Date.parse(a.created_at) - Date.parse(b.created_at)
  || a.id.localeCompare(b.id)

const texts = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v !== '') : [])

function summaryOf(ai: { headline: string | null; details: unknown } | null): InquiryCard['summary'] {
  if (ai?.headline == null) return null
  const details = (ai.details ?? {}) as { agreed?: unknown; missing?: unknown; next_step?: unknown }
  return {
    headline: ai.headline,
    agreed:   texts(details.agreed),
    missing:  texts(details.missing),
    nextStep: typeof details.next_step === 'string' && details.next_step !== '' ? details.next_step : null,
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** `payload.guide_id` when it is an id; a payload is not trusted to hold one. */
function guideIdOf(payload: unknown): string | null {
  const id = payload != null && typeof payload === 'object' && 'guide_id' in payload ? payload.guide_id : null
  return typeof id === 'string' && UUID.test(id) ? id : null
}

async function guideNames(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {}
  const { data, error } = await createServiceClient().from('guides').select('id, full_name').in('id', ids)
  if (error != null) throw new Error(`guides: ${error.message}`)
  return Object.fromEntries(data.map(g => [g.id, g.full_name]))
}

async function readRow(db: DbClient, inquiryId: string) {
  const { data, error } = await db.from('inquiries').select(COLUMNS).eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`inquiry: ${error.message}`)
  return data
}

/** `now`: the screen's clock, for the silence counters. */
export async function readInquiryCard(inquiryId: string, now: number = Date.now()): Promise<InquiryCard | null> {
  const db = createServiceClient()
  const inquiry = readRow(db, inquiryId)
  const [row, messages, events, countries, refusals] = await Promise.all([
    inquiry,
    readAll(after => db.from('messages').select('id, body, channel, direction, counterpart, counterpart_id, automatic, media, occurred_at, created_at', COUNTED)
      .eq('inquiry_id', inquiryId).in('status', REACHED).gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('inquiry_events')
      .select('id, type, from_status, to_status, channel, payload, actor_kind, actor_id, occurred_at, created_at', COUNTED)
      .eq('inquiry_id', inquiryId).gt('id', after).order('id').limit(PAGE)),
    experienceCountriesOf(inquiry.then(found => (found == null ? [] : [found]))),
    openRefusals(db, inquiryId),
  ])
  if (row == null) return null
  messages.sort(oldestFirst)
  events.sort(oldestFirst)

  const actors = (kind: string) => [...new Set(events.filter(e => e.actor_kind === kind).map(e => e.actor_id).filter(id => id != null))]
  const [people, guides] = await Promise.all([
    namesOf([...new Set([...actors('admin'), ...(row.handed_over_by != null ? [row.handed_over_by] : [])])]),
    guideNames([...new Set([...actors('guide'), ...events.map(e => guideIdOf(e.payload)), ...messages.map(m => m.counterpart_id)].filter(id => id != null))]),
  ])

  // Newest first among what counts for a silence: an automatic mail never breaks one.
  const spoken = messages.filter(m => !m.automatic).reverse()
  const phase = canonicalStatus(row.status)
  const silence = silenceOf({
    phase,
    createdAt:      row.created_at,
    lastWithClient: spoken.find(m => m.counterpart === 'angler'),
    lastWithGuide:  spoken.find(m => m.counterpart === 'guide'),
    today:          warsawDayOf(now),
  })

  const refunds = shownRefunds(row.deposit_refunds)
  const left = (row.deposit_amount_cents ?? 0) - refunds.reduce((sum, r) => sum + r.cents, 0)

  const form = row.message?.trim() ?? ''
  return {
    ...tripFacts(row, countries.get(row.id) ?? null),
    id:             row.id,
    name:           row.angler_name,
    email:          row.angler_email?.trim() || null,
    phone:          row.angler_phone?.trim() || null,
    instagram:      row.angler_instagram,
    status:         row.status,
    phase,
    next:           nextStatuses(row.status, row.postponed_from),
    depositPaid:    row.deposit_paid_at != null,
    refunds,
    twinRefunds:    twinsOf(refunds),
    refusedRefunds: row.deposit_paid_at == null ? [] : refusals.map(shownRefusal),
    refundable:     row.deposit_paid_at == null || row.deposit_currency == null || left <= 0
      ? null : { cents: left, currency: row.deposit_currency, paidOn: warsawDayOf(Date.parse(row.deposit_paid_at)) },
    postponedUntil: row.postponed_until,
    clientWrote:    row.postponed_client_wrote_at != null,
    handedOver:     row.handed_over_at == null ? null : { at: row.handed_over_at, by: people[row.handed_over_by ?? ''] ?? null },
    summary:        summaryOf(row.ai),
    thread:         [
      ...(form === '' ? [] : [{ id: 'form', from: 'client' as const, channel: firstMessageChannel(row.source), at: row.created_at, text: form, guideName: null, files: [] }]),
      ...messages.map((m): CardMessage => ({
        id: m.id, from: authorOf(m), channel: m.channel as MessageChannel, at: m.occurred_at, text: m.body,
        guideName: guides[m.counterpart_id ?? ''] ?? null,
        files: storedAttachmentsOf(m.media).map(({ path, name, size }) => ({ path, name, size })),
      })),
    ],
    history:        events.map((e): CardEvent => ({
      id:         e.id,
      type:       e.type,
      fromStatus: e.from_status,
      toStatus:   e.to_status,
      channel:    e.channel,
      payload:    (e.payload ?? {}) as Record<string, unknown>,
      actor:      e.actor_kind as ActorKind,
      actorName:  (e.actor_kind === 'guide' ? guides : people)[e.actor_id ?? ''] ?? null,
      guideName:  guides[guideIdOf(e.payload) ?? ''] ?? null,
      at:         e.occurred_at,
    })),
    seenThrough:    latestOf(
      arrivalOf(row.created_at, events.find(e => e.type === 'inquiry.created')),
      ...messages.map(m => m.created_at),
    ),
    silence,
    reviewLinkSentAt: events.findLast(e => e.type === 'review.link_sent')?.occurred_at ?? null,
    requestedDates: [...(row.requested_dates ?? [])].sort(),
  }
}
