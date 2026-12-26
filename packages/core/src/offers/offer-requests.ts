/**
 * The order of an offer (FA-A.42): asked of a person of the team by a day, ready, sent or withdrawn; and
 * each person's "Today".
 *
 * SERVER-ONLY, guarded by the caller, as ./client-offer.ts. Each change is one database function: the
 * change and its event in one transaction (20261225200000_fa_a42_offer_requests.sql). At most one order of
 * a client is open; what a person accepted is stored as it was and nothing changes it afterwards.
 *
 * The e-mail to the person who prepares the offer is sent by the site. An order starts with it 'sending';
 * the site records what became of it. A try that said nothing for two minutes counts as failed.
 */
import { z } from 'zod'
import { namesOf } from '@fa/db/auth/names'
import type { DbClient } from '@fa/db/db-client'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import type { EventActor } from '../events/emit'
import { call, CareError, personOf } from '../inquiries/care-write'
import { parseIsoDateStrict, warsawToday } from '../inquiries/dates'
import { experienceCountriesOf } from '../inquiries/experience-lookup'
import { tripFacts } from '../inquiries/screen-facts'
import { ANGLERS_MAX, deadlineGroup, daysLate, SHORT_MAX, WANTS_MAX, type DeadlineGroup } from './request-text'

/** As offer_request_email_again() in the database. */
const EMAIL_SILENT_MS = 2 * 60_000
const OPEN = ['asked', 'ready'] as const
/** Such a client is on nobody's list and gets no order; the order itself stays as it was. */
const GONE = ['lost', 'cancelled']

const day = z.string().refine(parseIsoDateStrict)
const optional = (max: number) => z.string().trim().max(max).transform(text => (text === '' ? null : text)).nullable()

/** What "Accept and ask" sends: the fields as the person left them. */
export const OfferRequestInput = z.object({
  inquiryId:  z.uuid(),
  assigneeId: z.uuid(),
  deadline:   day,
  wants:      optional(WANTS_MAX),
  dates:      optional(SHORT_MAX),
  anglers:    z.number().int().min(1).max(ANGLERS_MAX).nullable(),
  budget:     optional(SHORT_MAX),
})
export type OfferRequestInput = z.infer<typeof OfferRequestInput>
export const OfferDeadlineInput = z.object({ inquiryId: z.uuid(), requestId: z.uuid(), deadline: day })
export const OfferRequestRef = z.object({ inquiryId: z.uuid(), requestId: z.uuid() })
export type OfferRequestRef = z.infer<typeof OfferRequestRef>

type By = { actor: EventActor }
/** Of the inquiry: its client, and what tripFacts() tells the country from. */
const TRIP = `
    angler_name, status, trip_country, party_size, trip_length, brief, trip_id, experience_page_id,
    details:inquiry_trip_details(confirmed_party_size),
    ai:inquiry_ai_summaries(trip_location, trip_party_size, trip_days)
` as const
const refOf = ({ inquiryId, requestId, actor }: OfferRequestRef & By) => ({ p_inquiry_id: inquiryId, p_actor: personOf(actor), p_request_id: requestId })

/** "Accept and ask". Returns the order; its e-mail has not been sent yet. */
export async function askForOffer(client: DbClient, { actor, ...input }: OfferRequestInput & By): Promise<string> {
  const person = personOf(actor)
  let made: string | null = null
  await call(async () => {
    const answer = await client.rpc('offer_request_add', {
      p_inquiry_id: input.inquiryId, p_actor: person, p_assignee: input.assigneeId, p_deadline: input.deadline,
      p_wants: input.wants ?? undefined, p_trip_dates: input.dates ?? undefined, p_anglers: input.anglers ?? undefined, p_budget: input.budget ?? undefined,
    })
    made = answer.data
    return answer
  })
  if (made == null) throw new Error('offer request: no id')
  return made
}

export const changeOfferDeadline = (client: DbClient, { deadline, ...ref }: z.infer<typeof OfferDeadlineInput> & By) =>
  call(() => client.rpc('offer_request_deadline', { ...refOf(ref), p_deadline: deadline }))
export const withdrawOfferRequest = (client: DbClient, ref: OfferRequestRef & By) => call(() => client.rpc('offer_request_withdraw', refOf(ref)))
/** "Offer ready": refused without a current file uploaded after the order. */
export const markOfferReady = (client: DbClient, ref: OfferRequestRef & By) => call(() => client.rpc('offer_request_ready', refOf(ref)))
/** "Mark as sent": it went out another way. */
export const markOfferSent = (client: DbClient, ref: OfferRequestRef & By) => call(() => client.rpc('offer_request_mark_sent', refOf(ref)))
/** "Send again": takes the next try of the e-mail; of two clicks one gets it. */
export const retryOfferEmail = (client: DbClient, ref: OfferRequestRef & By) => call(() => client.rpc('offer_request_email_again', refOf(ref)))

/** What became of the e-mail. A try that is settled already stays as it is. */
export async function settleOfferEmail(client: DbClient, { inquiryId, requestId }: OfferRequestRef, sent: boolean): Promise<void> {
  try {
    await call(() => client.rpc('offer_request_email_done', { p_inquiry_id: inquiryId, p_request_id: requestId, p_sent: sent }))
  } catch (error) {
    if (!(error instanceof CareError && error.stale)) throw error
  }
}

/** What the e-mail says and whose account it goes to. Null when no try of it is under way. Throws without an address. */
export async function readOfferRequestMail(client: DbClient, { inquiryId, requestId }: OfferRequestRef) {
  const { data: row, error } = await client.from('offer_requests')
    .select(`assignee_id, deadline, inquiry:inquiries!inner(${TRIP})`)
    .eq('id', requestId).eq('inquiry_id', inquiryId).eq('state', 'asked').eq('email_state', 'sending').maybeSingle()
  if (error != null) throw new Error(`offer request: ${error.message}`)
  if (row == null) return null
  const [countries, account] = await Promise.all([
    experienceCountriesOf([{ id: inquiryId, ...row.inquiry }]),
    client.auth.admin.getUserById(row.assignee_id),
  ])
  const to = account.data.user?.email
  if (to == null || to === '') throw new Error('the person who prepares the offer has no address')
  return {
    to, inquiryId, client: row.inquiry.angler_name, deadline: row.deadline,
    country: tripFacts(row.inquiry, countries.get(inquiryId) ?? null).country,
  }
}

/** A reply that carried an offer file has gone out: closes the order that file answers, if there is one. */
export async function closeOfferRequestWith(
  client: DbClient, { inquiryId, messageId, fileId, actor }: { inquiryId: string; messageId: string; fileId: string } & By,
): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('offer_request_sent_with', { p_inquiry_id: inquiryId, p_actor: person, p_message_id: messageId, p_file_id: fileId }))
}

// ─── The card ─────────────────────────────────────────────────────────────────

export interface TeamMember { id: string; name: string }

/** Everyone an offer can be asked of, by name. */
async function teamMembers(client: DbClient): Promise<TeamMember[]> {
  const { data, error } = await client.from('profiles').select('id').in('role', ['admin', 'staff'])
  if (error != null) throw new Error(`team: ${error.message}`)
  const names = await namesOf(data.map(p => p.id))
  return Object.entries(names).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
}

export interface CardOfferRequest {
  id:       string
  state:    (typeof OPEN)[number]
  /** Null for a deleted account. */
  assignee: string | null
  deadline: string
  readyAt:  string | null
  readyBy:  string | null
  email:    'sending' | 'sent' | 'failed'
}

export interface CardOfferRequests {
  open:     CardOfferRequest | null
  /** False for a lost or cancelled client. */
  canAsk:   boolean
  team:     TeamMember[]
}

/** The open order of an inquiry and whom an offer can be asked of; null when there is no such inquiry. */
export async function readOfferRequests(client: DbClient, inquiryId: string): Promise<CardOfferRequests | null> {
  const asking = client.from('offer_requests').select('id, state, assignee_id, deadline, ready_at, ready_by, email_state, email_started_at')
    .eq('inquiry_id', inquiryId).in('state', OPEN).maybeSingle().then(found => found)
  const [inquiry, open, team, people] = await Promise.all([
    client.from('inquiries').select('status').eq('id', inquiryId).maybeSingle(),
    asking,
    teamMembers(client),
    asking.then(({ data }) => namesOf([...new Set([data?.assignee_id, data?.ready_by].filter(id => id != null))])),
  ])
  const error = inquiry.error ?? open.error
  if (error != null) throw new Error(`offer requests: ${error.message}`)
  if (inquiry.data == null) return null
  const canAsk = !GONE.includes(inquiry.data.status)
  if (open.data == null) return { open: null, canAsk, team }

  const row = open.data
  const silent = row.email_state === 'sending' && Date.now() - Date.parse(row.email_started_at) > EMAIL_SILENT_MS
  return {
    canAsk, team,
    open: {
      id: row.id, state: row.state === 'ready' ? 'ready' : 'asked', assignee: people[row.assignee_id] ?? null, deadline: row.deadline,
      readyAt: row.ready_at, readyBy: people[row.ready_by ?? ''] ?? null,
      email: silent || row.email_state === 'failed' ? 'failed' : row.email_state === 'sent' ? 'sent' : 'sending',
    },
  }
}

// ─── "Today" ──────────────────────────────────────────────────────────────────

interface TodayRow { requestId: string; inquiryId: string; client: string; country: string | null; deadline: string }

export interface OfferToPrepare extends TodayRow {
  dates:            string | null
  anglers:          number | null
  wants:            string | null
  budget:           string | null
  group:            DeadlineGroup
  daysLate:         number
  /** When the client last wrote after the order; null when they did not. */
  clientWroteAgain: string | null
  /** A file uploaded after the order is there, so "Offer ready" works. */
  hasFile:          boolean
}
interface OfferToSend extends TodayRow { by: string | null; readyAt: string }
interface OfferAwaited extends TodayRow { assignee: string | null }

export interface Today {
  day:      string
  /** Asked of this person, the most urgent first. */
  prepare:  OfferToPrepare[]
  /** Asked for by this person and ready. */
  ready:    OfferToSend[]
  /** Asked for by this person, being prepared by someone else. */
  waiting:  OfferAwaited[]
}

/** Everything on the person's own "Today", each order once: the number in the menu (tj, 2026-12-25). */
const mineOf = (userId: string) => `and(state.eq.asked,or(assignee_id.eq.${z.uuid().parse(userId)},asked_by.eq.${userId})),and(state.eq.ready,asked_by.eq.${userId})`
const gone = `(${GONE.join(',')})`

export async function countToday(client: DbClient, userId: string): Promise<number> {
  const { count, error } = await client.from('offer_requests').select('id, inquiry:inquiries!inner(status)', { count: 'exact', head: true })
    .or(mineOf(userId)).not('inquiry.status', 'in', gone)
  if (error != null) throw new Error(`today: ${error.message}`)
  return count ?? 0
}

const COLUMNS = `
  id, inquiry_id, assignee_id, asked_by, asked_at, wants, trip_dates, anglers, budget, deadline, state, stale_file_id, ready_at, ready_by,
  inquiry:inquiries!inner(${TRIP},
    files:client_offer_files(id, retired_at),
    wrote:messages!messages_inquiry_id_fkey(occurred_at)
  )
` as const

/** The lists of the signed-in person. Throws when anything cannot be read. */
export async function readToday(client: DbClient, userId: string, today: string = warsawToday()): Promise<Today> {
  const asking = readAll(after => client.from('offer_requests').select(COLUMNS, COUNTED)
    .or(mineOf(userId)).not('inquiry.status', 'in', gone)
    .eq('inquiry.wrote.direction', 'inbound').eq('inquiry.wrote.counterpart', 'angler')
    .order('occurred_at', { referencedTable: 'inquiry.wrote', ascending: false }).limit(1, { referencedTable: 'inquiry.wrote' })
    .is('inquiry.files.retired_at', null)
    .gt('id', after).order('id').limit(PAGE))
  const [rows, countries, people] = await Promise.all([
    asking,
    experienceCountriesOf(asking.then(found => found.map(r => ({ id: r.inquiry_id, ...r.inquiry })))),
    asking.then(found => namesOf([...new Set(found.flatMap(r => [r.assignee_id, r.ready_by]).filter(id => id != null))])),
  ])
  const base = (row: (typeof rows)[number]): TodayRow => ({
    requestId: row.id, inquiryId: row.inquiry_id, client: row.inquiry.angler_name, deadline: row.deadline,
    country:   tripFacts(row.inquiry, countries.get(row.inquiry_id) ?? null).country,
  })
  const urgent = rows.sort((a, b) => a.deadline.localeCompare(b.deadline) || Date.parse(a.asked_at) - Date.parse(b.asked_at))
  const asked = urgent.filter(r => r.state === 'asked')
  return {
    day: today,
    prepare: asked.filter(r => r.assignee_id === userId).map(row => {
      const wrote = row.inquiry.wrote.at(0)?.occurred_at
      return {
        ...base(row), dates: row.trip_dates, anglers: row.anglers, wants: row.wants, budget: row.budget,
        group: deadlineGroup(row.deadline, today), daysLate: daysLate(row.deadline, today),
        clientWroteAgain: wrote != null && Date.parse(wrote) > Date.parse(row.asked_at) ? wrote : null,
        hasFile: row.inquiry.files.some(f => f.id !== row.stale_file_id),
      }
    }),
    ready: urgent.filter(r => r.state === 'ready' && r.ready_at != null)
      .map(row => ({ ...base(row), by: people[row.ready_by ?? ''] ?? null, readyAt: row.ready_at! })),
    waiting: asked.filter(r => r.assignee_id !== userId).map(row => ({ ...base(row), assignee: people[row.assignee_id] ?? null })),
  }
}
