/**
 * Guide requests (FA-M.03) — the data layer for one assignment sent to one guide.
 *
 *   findGuideRequestByToken         read by token, no side effects (the link page, FA-M.04)
 *   recordGuideRequestOpened        first opening of the link (only the first is recorded)
 *   answerGuideRequest              the guide answers through the link (once; same answer again = no-op)
 *   answerGuideRequestFromDashboard the signed-in dashboard (respondToAssignment, D2 b)
 *   listGuideRequestsForInquiry     the admin inquiry card's request timeline (FA-M.05; reminded_at since FA-M.06)
 *   acceptGuideRequestOnBehalf      admin records "accepted" for the guide (FA-M.05 D1 b; event actor = admin)
 *   detachGuideWithoutRequest     admin detaches a guide attached without an open request (FA-M.05 D3 a)
 *
 * Every write is one database function (supabase/migrations/20261117000000_add_guide_requests.sql)
 * that changes the request, keeps the `inquiries` summary in sync and writes its `inquiry_events`
 * row in the same transaction (tj D3 a). Callers check who is calling first: requireAdmin() for
 * create / withdraw, requireGuide() + ownership for the dashboard; for the link the token is the
 * credential. All functions take the service client.
 *
 * Creating and withdrawing a request (with its token) live in @fa/core/guide-requests/send since FA-A.27.
 *
 * Refusal precedence (fixed, tested): not_found > guide_removed > withdrawn > expired > already_answered.
 * The visitor of a link should see one generic message; the reason is for the admin.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@fa/db/database.types'
import { tripTimezone } from '@fa/db/shared/countries'
import { hashGuideRequestToken, isGuideRequestToken } from '@fa/core/guide-requests/token'
import { GUIDE_ANSWERS, GuideRequestAnswerSchema, type GuideAnswer } from './schema'

type Client = SupabaseClient<Database>

const GUIDE_REQUEST_REFUSALS = ['not_found', 'guide_removed', 'withdrawn', 'expired'] as const
type GuideRequestRefusal = typeof GUIDE_REQUEST_REFUSALS[number]

function isRefusal(value: string): value is GuideRequestRefusal {
  return (GUIDE_REQUEST_REFUSALS as readonly string[]).includes(value)
}

function isAnswer(value: string | null): value is GuideAnswer {
  return value != null && (GUIDE_ANSWERS as readonly string[]).includes(value)
}

class GuideRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GuideRequestError'
  }
}

// ─── find ─────────────────────────────────────────────────────────────────────

interface GuideRequestView {
  requestId:     string
  inquiryId:     string
  guideId:       string
  sentAt:        string
  expiresAt:     string
  firstOpenedAt: string | null
  answeredAt:    string | null
  answer:        GuideAnswer | null
  altDates:      string[]
  note:          string | null
}

export type FindResult = { ok: true; request: GuideRequestView } | { ok: false; reason: GuideRequestRefusal }

export async function findGuideRequestByToken(client: Client, token: string): Promise<FindResult> {
  if (!isGuideRequestToken(token)) return { ok: false, reason: 'not_found' }
  const { data, error } = await client.rpc('find_guide_request', { p_token_hash: hashGuideRequestToken(token) })
  const row = data?.[0]
  if (error != null || row == null) {
    throw new GuideRequestError(`findGuideRequestByToken failed: ${error?.message ?? 'no row returned'}`)
  }
  if (row.outcome !== 'ok') {
    if (!isRefusal(row.outcome)) throw new GuideRequestError(`unknown outcome ${row.outcome}`)
    return { ok: false, reason: row.outcome }
  }
  const answer: string | null = row.answer
  return {
    ok: true,
    request: {
      requestId:     row.request_id,
      inquiryId:     row.inquiry_id,
      guideId:       row.guide_id,
      sentAt:        row.sent_at,
      expiresAt:     row.token_expires_at,
      firstOpenedAt: row.first_opened_at,
      answeredAt:    row.answered_at,
      answer:        isAnswer(answer) ? answer : null,
      altDates:      row.alt_dates ?? [],
      note:          row.note,
    },
  }
}

// ─── open ─────────────────────────────────────────────────────────────────────

export type OpenResult = { ok: true; firstOpen: boolean } | { ok: false; reason: GuideRequestRefusal }

/** Records the first opening only (emits guide.request_opened then); later calls change nothing. */
export async function recordGuideRequestOpened(client: Client, token: string): Promise<OpenResult> {
  if (!isGuideRequestToken(token)) return { ok: false, reason: 'not_found' }
  const { data, error } = await client.rpc('open_guide_request', { p_token_hash: hashGuideRequestToken(token) })
  const row = data?.[0]
  if (error != null || row == null) {
    throw new GuideRequestError(`recordGuideRequestOpened failed: ${error?.message ?? 'no row returned'}`)
  }
  if (row.outcome === 'ok') return { ok: true, firstOpen: row.first_open }
  if (!isRefusal(row.outcome)) throw new GuideRequestError(`unknown outcome ${row.outcome}`)
  return { ok: false, reason: row.outcome }
}

// ─── answer ───────────────────────────────────────────────────────────────────

interface StoredAnswer {
  requestId:  string | null
  answer:     GuideAnswer
  altDates:   string[]
  note:       string | null
  answeredAt: string
}

export type AnswerResult =
  | { status: 'answered'; stored: StoredAnswer; summaryUpdated: boolean }
  /** The same answer again — nothing written, the stored answer returned. */
  | { status: 'unchanged'; stored: StoredAnswer }
  /** A different answer to an answered request — refused, the first answer stands. */
  | { status: 'already_answered'; stored: StoredAnswer }
  | { status: 'date_not_in_future' }
  | { status: 'invalid'; issues: string[] }
  | { status: 'refused'; reason: GuideRequestRefusal | 'not_assigned' }

type AnswerRow = Database['public']['Functions']['answer_guide_request']['Returns'][number]

function toResult(row: AnswerRow | undefined, op: string): AnswerResult {
  if (row == null) throw new GuideRequestError(`${op}: no row returned`)
  const outcome = row.outcome
  if (outcome === 'date_not_in_future') return { status: 'date_not_in_future' }
  if (outcome === 'not_assigned') return { status: 'refused', reason: 'not_assigned' }
  if (isRefusal(outcome)) return { status: 'refused', reason: outcome }

  const answer: string | null = row.answer
  if (!isAnswer(answer)) throw new GuideRequestError(`${op}: outcome ${outcome} without an answer`)
  const stored: StoredAnswer = {
    requestId:  row.request_id,
    answer,
    altDates:   row.alt_dates ?? [],
    note:       row.note,
    answeredAt: row.answered_at,
  }
  if (outcome === 'answered') return { status: 'answered', stored, summaryUpdated: row.summary_updated }
  if (outcome === 'unchanged') return { status: 'unchanged', stored }
  if (outcome === 'already_answered') return { status: 'already_answered', stored }
  throw new GuideRequestError(`${op}: unknown outcome ${outcome}`)
}

/**
 * The guide answers through the link. `input` is untrusted ({ answer, altDates?, note? }) and is
 * validated here; "after today" is checked in the database in the trip country's time zone.
 */
export async function answerGuideRequest(client: Client, token: string, input: unknown): Promise<AnswerResult> {
  if (!isGuideRequestToken(token)) return { status: 'refused', reason: 'not_found' }

  const parsed = GuideRequestAnswerSchema.safeParse(input)
  if (!parsed.success) {
    return { status: 'invalid', issues: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`) }
  }

  const found = await findGuideRequestByToken(client, token)
  if (!found.ok) return { status: 'refused', reason: found.reason }

  const { data: inquiry, error: inquiryError } = await client
    .from('inquiries')
    .select('trip_country')
    .eq('id', found.request.inquiryId)
    .single()
  if (inquiryError != null) {
    throw new GuideRequestError(`answerGuideRequest: inquiry read failed: ${inquiryError.message}`)
  }

  const { data, error } = await client.rpc('answer_guide_request', {
    p_token_hash: hashGuideRequestToken(token),
    p_answer:     parsed.data.answer,
    p_alt_dates:  parsed.data.altDates,
    p_note:       parsed.data.note ?? '',
    p_timezone:   tripTimezone(inquiry.trip_country),
  })
  if (error != null) throw new GuideRequestError(`answerGuideRequest failed: ${error.message}`)
  return toResult(data?.[0], 'answerGuideRequest')
}

/**
 * Dashboard Accept / Decline (D2 b). Call after requireGuide() and the ownership check. Answers the
 * guide's latest request on the inquiry (not blocked by expiry); an assignment from before FA-M.03
 * has no request — the summary is written as before and the event carries no request_id.
 */
export async function answerGuideRequestFromDashboard(
  client: Client,
  params: { inquiryId: string; guideId: string; answer: 'accepted' | 'declined'; note?: string | null },
): Promise<AnswerResult> {
  const parsed = GuideRequestAnswerSchema.safeParse({ answer: params.answer, note: params.note })
  if (!parsed.success) {
    return { status: 'invalid', issues: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`) }
  }
  const { data, error } = await client.rpc('answer_guide_request_for_guide', {
    p_inquiry_id: params.inquiryId,
    p_guide_id:   params.guideId,
    p_answer:     parsed.data.answer,
    p_note:       parsed.data.note ?? '',
  })
  if (error != null) throw new GuideRequestError(`answerGuideRequestFromDashboard failed: ${error.message}`)
  return toResult(data?.[0], 'answerGuideRequestFromDashboard')
}

// ─── the guide's own list (FA-M.13) ───────────────────────────────────────────

/**
 * `waiting`: not answered yet and the trip is still assigned to this guide (answerable from the
 * dashboard — expiry blocks only the link). `closed`: not answered, not withdrawn, but the trip is no
 * longer assigned to this guide.
 */
export type GuideRequestListStatus = GuideAnswer | 'waiting' | 'withdrawn' | 'closed'

export interface GuideRequestListItem {
  inquiryId:        string
  /** null for an assignment from before FA-M.03 (no request record). */
  requestId:        string | null
  status:           GuideRequestListStatus
  /** When the guide was asked: the request's sent_at, or the old assignment's assigned_at. */
  askedAt:          string
  answeredAt:       string | null
  altDates:         string[]
  anglerName:       string
  anglerCountry:    string | null
  requestedDates:   string[]
  /** Null: the client has not said yet (FA-A.37). */
  partySize:        number | null
  tripId:           string | null
  experiencePageId: string | null
  /** The trip page (and its Accept / Decline) opens only while the trip is assigned to this guide. */
  canOpen:          boolean
}

/**
 * "My Trips" is for accepting and declining (tj 2026-12-23): once the client has paid, the trip leaves
 * the list and its page. A guide's clients are read through @fa/core/inquiries/guide-clients (FA-A.34).
 */
export const PAID_INQUIRY_STATUSES = '("paid","handed_over","completed")'
/** Nor are trips FA cancelled or lost shown in the list (as on the page before FA-M.13). */
const HIDDEN_INQUIRY_STATUSES = '("cancelled","lost","paid","handed_over","completed")'

/**
 * The signed-in guide's requests, newest first (tj 2026-11-18, decision B): every request record sent
 * to this guide — the latest one per trip — plus assignments from before FA-M.03 that have no request
 * record (status from the assignment's `guide_acceptance`). Call with the guide id from
 * requireGuide() / the session only; the service client sees every guide.
 */
export async function listGuideRequestsForGuide(client: Client, guideId: string): Promise<GuideRequestListItem[]> {
  const { data: requests, error: requestsError } = await client
    .from('guide_requests')
    .select(`id, inquiry_id, sent_at, answer, answered_at, alt_dates, withdrawn_at,
      inquiries!inner (angler_name, angler_country, requested_dates, party_size, status,
        assigned_guide_id, trip_id, experience_page_id)`)
    .eq('guide_id', guideId)
    .not('inquiries.status', 'in', HIDDEN_INQUIRY_STATUSES)
    .order('sent_at', { ascending: false })
  if (requestsError != null) throw new GuideRequestError(`listGuideRequestsForGuide: requests read failed: ${requestsError.message}`)

  const items: GuideRequestListItem[] = []
  const seen = new Set<string>()
  for (const r of requests ?? []) {
    if (seen.has(r.inquiry_id)) continue          // ordered newest first: the latest request per trip wins
    seen.add(r.inquiry_id)
    const q = r.inquiries
    const canOpen = q.assigned_guide_id === guideId
    const status: GuideRequestListStatus =
      r.withdrawn_at != null ? 'withdrawn'
        : isAnswer(r.answer) ? r.answer
        : canOpen ? 'waiting'
        : 'closed'
    items.push({
      inquiryId: r.inquiry_id, requestId: r.id, status, askedAt: r.sent_at, answeredAt: r.answered_at,
      altDates: r.alt_dates ?? [], anglerName: q.angler_name, anglerCountry: q.angler_country,
      requestedDates: q.requested_dates ?? [], partySize: q.party_size,
      tripId: q.trip_id, experiencePageId: q.experience_page_id, canOpen,
    })
  }

  const { data: assigned, error: assignedError } = await client
    .from('inquiries')
    .select('id, angler_name, angler_country, requested_dates, party_size, guide_acceptance, assigned_at, created_at, trip_id, experience_page_id')
    .eq('assigned_guide_id', guideId)
    .not('status', 'in', HIDDEN_INQUIRY_STATUSES)
  if (assignedError != null) throw new GuideRequestError(`listGuideRequestsForGuide: assignments read failed: ${assignedError.message}`)

  for (const q of assigned ?? []) {
    if (seen.has(q.id)) continue                    // has a request record — listed above
    items.push({
      inquiryId: q.id, requestId: null,
      status: isAnswer(q.guide_acceptance) ? q.guide_acceptance : 'waiting',
      askedAt: q.assigned_at ?? q.created_at, answeredAt: null, altDates: [],
      anglerName: q.angler_name, anglerCountry: q.angler_country,
      requestedDates: q.requested_dates ?? [], partySize: q.party_size,
      tripId: q.trip_id, experiencePageId: q.experience_page_id, canOpen: true,
    })
  }

  return items.sort((a, b) => Date.parse(b.askedAt) - Date.parse(a.askedAt))
}

// ─── the admin inquiry card (FA-M.05) ─────────────────────────────────────────

/** One request on the admin inquiry card's timeline. Never carries the token or its hash. */
export interface InquiryGuideRequest {
  requestId:     string
  guideId:       string | null
  guideName:     string | null
  channel:       string
  sentAt:        string
  expiresAt:     string
  /** The link has expired (computed at read time, on the server). */
  expired:       boolean
  firstOpenedAt: string | null
  answeredAt:    string | null
  answer:        GuideAnswer | null
  altDates:      string[]
  note:          string | null
  withdrawnAt:   string | null
  /** FA-M.06: when the admin recorded the manual WhatsApp reminder. */
  remindedAt:    string | null
}

/** Every request sent for the inquiry, newest first. Call after requireAdmin() (service client). */
export async function listGuideRequestsForInquiry(client: Client, inquiryId: string): Promise<InquiryGuideRequest[]> {
  const { data, error } = await client
    .from('guide_requests')
    .select(`id, guide_id, channel, sent_at, token_expires_at, first_opened_at, answered_at, answer,
      alt_dates, note, withdrawn_at, reminded_at, guides (full_name)`)
    .eq('inquiry_id', inquiryId)
    .order('sent_at', { ascending: false })
  if (error != null) throw new GuideRequestError(`listGuideRequestsForInquiry failed: ${error.message}`)
  const now = Date.now()
  return (data ?? []).map(r => ({
    requestId:     r.id,
    guideId:       r.guide_id,
    guideName:     r.guides?.full_name ?? null,
    channel:       r.channel,
    sentAt:        r.sent_at,
    expiresAt:     r.token_expires_at,
    expired:       Date.parse(r.token_expires_at) <= now,
    firstOpenedAt: r.first_opened_at,
    answeredAt:    r.answered_at,
    answer:        isAnswer(r.answer) ? r.answer : null,
    altDates:      r.alt_dates ?? [],
    note:          r.note,
    withdrawnAt:   r.withdrawn_at,
    remindedAt:    r.reminded_at,
  }))
}

// ─── admin: accept on the guide's behalf / unassign without a request (FA-M.05) ──

export type AcceptOnBehalfOutcome = 'answered' | 'unchanged' | 'already_answered' | GuideRequestRefusal

/**
 * Call after requireAdmin(). Records "accepted" for the guide (trip agreed outside the link). The
 * event names the admin as the actor (on_behalf_of_guide); inquiries.guide_responded_at stays NULL.
 * Not blocked by expiry; refused when withdrawn / guide removed / not found.
 */
export async function acceptGuideRequestOnBehalf(
  client: Client,
  params: { requestId: string; adminId: string },
): Promise<AcceptOnBehalfOutcome> {
  const { data, error } = await client.rpc('accept_guide_request_on_behalf', {
    p_request_id: params.requestId,
    p_admin_id:   params.adminId,
  })
  if (error != null) throw new GuideRequestError(`acceptGuideRequestOnBehalf failed: ${error.message}`)
  const outcome = data?.[0]?.outcome
  if (outcome === 'answered' || outcome === 'unchanged' || outcome === 'already_answered') return outcome
  if (outcome != null && isRefusal(outcome)) return outcome
  throw new GuideRequestError(`acceptGuideRequestOnBehalf: unknown outcome ${String(outcome)}`)
}

export type DetachOutcome = 'unassigned' | 'not_found' | 'no_guide' | 'has_open_request'

/**
 * Call after requireAdmin(). Detaches a guide attached without an open request (assignments from
 * before FA-M.03); emits guide.unassigned. A guide with an open request is detached by withdrawing it.
 */
export async function detachGuideWithoutRequest(
  client: Client,
  params: { inquiryId: string; adminId: string },
): Promise<DetachOutcome> {
  const { data, error } = await client.rpc('unassign_guide_without_request', {
    p_inquiry_id: params.inquiryId,
    p_admin_id:   params.adminId,
  })
  if (error != null) throw new GuideRequestError(`detachGuideWithoutRequest failed: ${error.message}`)
  if (data === 'unassigned' || data === 'not_found' || data === 'no_guide' || data === 'has_open_request') return data
  throw new GuideRequestError(`detachGuideWithoutRequest: unknown outcome ${String(data)}`)
}
