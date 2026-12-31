/**
 * Reads what ./follow-up decides on (FA-A.47). One set of columns and one conversion for the list, the
 * card, the drafts, the sending and the morning cron, so all of them see the same follow-up.
 * SERVER-ONLY and guarded by the caller.
 *
 * The database picks the newest rows of each inquiry inside the read of the inquiries, so the number of
 * messages never matters: reading `messages` itself would stop at 1000 rows.
 */
import type { DbClient } from '@fa/db/db-client'
import {
  standingOf, warsawDayOf, type ClientMessage, type FollowUpStep, type Standing, type StandingFacts,
} from './follow-up'
import { REACHED } from './screen-facts'
import { canonicalStatus, lostKindOf } from './state'
import { isMove } from './whose-move'

/** Of the newest messages with the client. A ladder is three follow-ups, with room for the additions between them. */
const MESSAGES = 30
const EVENTS = 60

export const STANDING_COLUMNS = `
  status, lost_reason_code, message, created_at, deposit_payment_link_id, deposit_paid_at,
  reading:inquiry_ai_summaries(read_at, whose_move:details->>whose_move, next_step:details->>next_step),
  with_client:messages!messages_inquiry_id_fkey(id, direction, occurred_at, created_at),
  last_with_guide:messages!messages_inquiry_id_fkey(direction, occurred_at),
  trail:inquiry_events!inquiry_events_inquiry_id_fkey(
    type, from_status, to_status, source, occurred_at, message_id,
    evidence:payload->>evidence_message_id, follow_up:payload->>follow_up, last_follow_up_on:payload->>last_follow_up_on
  )
` as const

/** The events a ladder is read from; a sent message only when its event says something about it. */
const TRAIL = [
  'type.in.("offer.presented","offer.request_sent","payment.link_sent","message.follow_up_set","inquiry.follow_up_skipped")',
  'and(type.eq."status.changed",or(to_status.in.("offer_presented","awaiting_payment","lost"),from_status.in.("postponed","lost")))',
  'and(type.eq."message.sent",or(payload->>follow_up.not.is.null,payload->>offer.not.is.null))',
].join(',')

interface Query {
  in(column: string, values: readonly string[]): this
  eq(column: string, value: string | boolean): this
  or(filters: string, options: { referencedTable: string }): this
  order(column: string, options: { referencedTable: string; ascending: boolean }): this
  limit(count: number, options: { referencedTable: string }): this
}

/** The filters that go with STANDING_COLUMNS: only what reached someone, no automatic mail, newest first. */
export function withStanding<Q extends Query>(query: Q): Q {
  const newest = (referencedTable: string) => ({ referencedTable, ascending: false })
  return query
    .in('with_client.status', REACHED).eq('with_client.counterpart', 'angler').eq('with_client.automatic', false)
    .order('occurred_at', newest('with_client')).order('created_at', newest('with_client')).order('id', newest('with_client'))
    .limit(MESSAGES, { referencedTable: 'with_client' })
    .in('last_with_guide.status', REACHED).eq('last_with_guide.counterpart', 'guide').eq('last_with_guide.automatic', false)
    .order('occurred_at', newest('last_with_guide')).order('created_at', newest('last_with_guide')).order('id', newest('last_with_guide'))
    .limit(1, { referencedTable: 'last_with_guide' })
    .or(TRAIL, { referencedTable: 'trail' })
    .order('occurred_at', newest('trail')).order('created_at', newest('trail'))
    .limit(EVENTS, { referencedTable: 'trail' })
}

interface TrailEvent {
  type: string; from_status: string | null; to_status: string | null; source: string; occurred_at: string; message_id: string | null
  evidence: string | null; follow_up: string | null; last_follow_up_on: string | null
}

/** A row read with STANDING_COLUMNS. */
export interface StandingRow {
  status: string; lost_reason_code: string | null; message: string | null; created_at: string
  deposit_payment_link_id: string | null; deposit_paid_at: string | null
  reading:         { read_at: string | null; whose_move: string | null; next_step: string | null } | null
  with_client:     { id: string; direction: string; occurred_at: string; created_at: string }[]
  last_with_guide: { direction: string; occurred_at: string }[]
  trail:           TrailEvent[]
}

const STEPS: Record<string, FollowUpStep | 0> = { 0: 0, 1: 1, 2: 2, 3: 3, last: 'last' }

export function standingFactsOf(row: StandingRow): StandingFacts {
  const { trail } = row
  const steps = new Map(trail.flatMap(e => (e.follow_up == null ? [] : [[e.message_id, STEPS[e.follow_up] ?? null] as const])))
  const changed = (is: (e: TrailEvent) => boolean) => trail.find(e => e.type === 'status.changed' && is(e))
  const returned = changed(e => e.from_status === 'postponed')
  const lost = changed(e => e.to_status === 'lost')

  return {
    phase:         canonicalStatus(row.status),
    lostKind:      lostKindOf(row),
    createdAt:     row.created_at,
    hasForm:       (row.message ?? '').trim() !== '',
    linkActive:    row.deposit_payment_link_id != null && row.deposit_paid_at == null,
    withClient:    row.with_client.map((m): ClientMessage => ({
      id: m.id, direction: m.direction, at: m.occurred_at, arrivedAt: m.created_at, step: steps.get(m.id) ?? null,
    })),
    lastWithGuide: row.last_with_guide.map(m => ({ direction: m.direction, at: m.occurred_at })).at(0) ?? null,
    sentOut:       trail.flatMap((e): StandingFacts['sentOut'] => {
      const at = { at: e.occurred_at, messageId: e.evidence ?? e.message_id }
      if (e.type === 'payment.link_sent' || (e.type === 'status.changed' && e.to_status === 'awaiting_payment')) return [{ kind: 'link', ...at }]
      const isOffer = ['offer.presented', 'offer.request_sent'].includes(e.type) || (e.type === 'message.sent' && e.follow_up == null)
      return isOffer || (e.type === 'status.changed' && e.to_status === 'offer_presented') ? [{ kind: 'offer', ...at }] : []
    }),
    returned:      returned == null ? null : { at: returned.occurred_at, byDate: returned.source === 'cron' },
    restoredAt:    changed(e => e.from_status === 'lost')?.occurred_at ?? null,
    lost:          lost == null ? null : { at: lost.occurred_at, from: lost.from_status, lastFollowUpOn: lost.last_follow_up_on },
    skippedAt:     trail.find(e => e.type === 'inquiry.follow_up_skipped')?.occurred_at ?? null,
    read:          row.reading?.read_at == null ? null : {
      at:       row.reading.read_at,
      move:     isMove(row.reading.whose_move) ? row.reading.whose_move : null,
      nextStep: row.reading.next_step?.trim() || null,
    },
  }
}

/** The facts of one inquiry; null when there is no such inquiry. */
export async function readStandingFacts(client: DbClient, inquiryId: string): Promise<StandingFacts | null> {
  const { data, error } = await withStanding(client.from('inquiries').select(STANDING_COLUMNS).eq('id', inquiryId)).maybeSingle()
  if (error != null) throw new Error(`standing: ${error.code}`)
  return data == null ? null : standingFactsOf(data)
}

/** Where one inquiry stands today. */
export async function readStanding(client: DbClient, inquiryId: string, now: number = Date.now()): Promise<Standing | null> {
  const facts = await readStandingFacts(client, inquiryId)
  return facts == null ? null : standingOf(facts, warsawDayOf(now))
}
