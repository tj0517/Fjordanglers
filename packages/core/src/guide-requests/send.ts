/**
 * Sending a guide request (FA-M.05, moved here from apps/web in FA-A.27 so both panels call the same code).
 *
 * The request record is created by `create_guide_request` (one row + one guide.request_sent event, in one
 * transaction). The guide gets the `/r/<token>` link: on WhatsApp (a `https://wa.me/<digits>?text=` link that
 * the admin sends from their own phone), or through the guide app (push, FA-M.12) and — when the guide has no
 * app either — by hand, through any channel the admin picks (channel `app`, tj 2026-12-21).
 *
 * The plain token exists only in the return value of sendGuideRequest() and in the push job handed to the
 * caller: it is never stored (only its sha256 is, by create_guide_request), logged, or put in an event or an
 * admin URL. Callers return it to the admin once and drop it.
 *
 * SERVER-ONLY. Callers check who is calling first (requireAdmin() / requireStaff()) and pass the service client.
 */

import type { DbClient } from '@fa/db/db-client'
import { getInquiryExperience } from '../inquiries/experience-lookup'
import { shortDates } from './text'
import { generateGuideRequestToken, hashGuideRequestToken, isGuideRequestToken } from './token'

export type GuideRequestChannel = 'whatsapp' | 'email' | 'app'

class GuideRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GuideRequestError'
  }
}

// ─── create / withdraw ────────────────────────────────────────────────────────

interface CreatedGuideRequest {
  requestId: string
  /** The plain link token — returned here once, never stored or logged. */
  token:     string
  sentAt:    string
  expiresAt: string
}

/** Call after the caller's guard; `adminId` is the caller's uid. Emits guide.request_sent. */
export async function createGuideRequest(
  client: DbClient,
  params: { inquiryId: string; guideId: string; channel: GuideRequestChannel; adminId: string },
): Promise<CreatedGuideRequest> {
  const { token, tokenHash } = generateGuideRequestToken()
  const { data, error } = await client.rpc('create_guide_request', {
    p_inquiry_id: params.inquiryId,
    p_guide_id:   params.guideId,
    p_channel:    params.channel,
    p_token_hash: tokenHash,
    p_admin_id:   params.adminId,
  })
  const row = data?.[0]
  if (error != null || row == null) {
    throw new GuideRequestError(`createGuideRequest failed: ${error?.message ?? 'no row returned'}`)
  }
  return { requestId: row.request_id, token, sentAt: row.sent_at, expiresAt: row.token_expires_at }
}

export type WithdrawOutcome = 'withdrawn' | 'not_found' | 'already_withdrawn'

/** Call after the caller's guard. The link stops working (withdrawn); emits guide.request_withdrawn. */
export async function withdrawGuideRequest(
  client: DbClient,
  params: { requestId: string; adminId: string },
): Promise<WithdrawOutcome> {
  const { data, error } = await client.rpc('withdraw_guide_request', {
    p_request_id: params.requestId,
    p_admin_id:   params.adminId,
  })
  if (error != null) throw new GuideRequestError(`withdrawGuideRequest failed: ${error.message}`)
  if (data === 'withdrawn' || data === 'not_found' || data === 'already_withdrawn') return data
  throw new GuideRequestError(`withdrawGuideRequest: unknown outcome ${String(data)}`)
}

/**
 * FA-M.05 D5 (a): after a new request is created, withdraw the inquiry's other open requests
 * (not withdrawn, not answered) — their links stop working. Runs after the create, so none of them
 * is the latest and none detaches the guide. Returns how many could not be withdrawn.
 */
export async function withdrawOtherOpenRequests(
  client: DbClient,
  params: { inquiryId: string; keepRequestId: string; adminId: string },
): Promise<{ withdrawn: number; failed: number }> {
  const { data, error } = await client
    .from('guide_requests')
    .select('id')
    .eq('inquiry_id', params.inquiryId)
    .neq('id', params.keepRequestId)
    .is('withdrawn_at', null)
    .is('answered_at', null)
  if (error != null) {
    console.error('[guide-requests] withdrawOtherOpenRequests: read failed:', error.message)
    return { withdrawn: 0, failed: 1 }
  }
  let withdrawn = 0
  let failed = 0
  for (const row of data) {
    try {
      const outcome = await withdrawGuideRequest(client, { requestId: row.id, adminId: params.adminId })
      if (outcome === 'withdrawn' || outcome === 'already_withdrawn') withdrawn++
      else failed++
    } catch (e) {
      console.error('[guide-requests] withdrawOtherOpenRequests: withdraw failed:', e instanceof Error ? e.message : e)
      failed++
    }
  }
  return { withdrawn, failed }
}

// ─── the guide's WhatsApp number ──────────────────────────────────────────────

const E164 = /^\+[1-9]\d{7,14}$/

/**
 * The guide's WhatsApp number in E.164, or null when none is on file. `guide_contacts` is service_role
 * only (migration 20261004000000). Throws on a query error: "no number" must not hide a failed read.
 */
export async function guidePhoneOf(client: DbClient, guideId: string): Promise<string | null> {
  const { data, error } = await client.from('guide_contacts').select('phone_e164').eq('guide_id', guideId).maybeSingle()
  if (error != null) {
    console.error('[guide-contacts] getGuidePhone failed:', error)
    throw new Error(`guide_contacts read failed: ${error.message}`)
  }
  return data?.phone_e164 ?? null
}

/** Ids of the given guides that have a WhatsApp number on file (the panel's "Ask guide" options). */
export async function guidesWithPhone(client: DbClient, guideIds: readonly string[]): Promise<Set<string>> {
  if (guideIds.length === 0) return new Set()
  const { data, error } = await client.from('guide_contacts').select('guide_id, phone_e164').in('guide_id', [...guideIds])
  if (error != null) throw new Error(`guide_contacts read failed: ${error.message}`)
  return new Set(data.filter(row => row.phone_e164 != null && E164.test(row.phone_e164)).map(row => row.guide_id))
}

// ─── message ──────────────────────────────────────────────────────────────────

export interface GuideRequestMessageInput {
  guideFirstName: string | null
  partySize:      number | null
  /** Region of the experience, else the trip country; null when neither is known. */
  area:           string | null
  dates:          readonly string[]
  link:           string
  /** FA-A.27: the admin's note, WhatsApp text only (tj 2026-12-21) — never stored, never in the app. */
  note?:          string | null
}

/**
 * The WhatsApp text, in the wording of the approved push (docs/design/fa-m-guide-app/Push.dc.html):
 * "New request · Taupō, 14–15 Jan" / "2 anglers … Tap to accept, decline or suggest dates."
 * No client budget, no client name (FA-M.04 decision 2). A note goes in as its own paragraph before the
 * signature.
 */
export function buildGuideRequestMessage(input: GuideRequestMessageInput): string {
  const greeting = input.guideFirstName != null && input.guideFirstName !== '' ? `Hi ${input.guideFirstName},` : 'Hi,'
  const note = input.note?.trim() ?? ''
  return [
    greeting,
    '',
    requestHeadline(input),
    `${partyLine(input.partySize)}Tap to accept, decline or suggest dates:`,
    input.link,
    '',
    ...(note === '' ? [] : [note, '']),
    'FjordAnglers',
  ].join('\n')
}

/**
 * FA-M.06 — the one manual reminder, in the wording of the approved "Still waiting" push
 * (Push.dc.html, tj 2026-11-26). It carries no link: the token is stored only as a hash, so the
 * `/r/` link cannot be rebuilt — the text points the guide to the link in the earlier message in the
 * same WhatsApp chat. Same facts as the request message (first name, area, dates, party size).
 */
export function buildGuideReminderMessage(input: Omit<GuideRequestMessageInput, 'link' | 'note'>): string {
  const greeting = input.guideFirstName != null && input.guideFirstName !== '' ? `Hi ${input.guideFirstName},` : 'Hi,'
  return [
    greeting,
    '',
    `Still waiting · ${requestPlace(input)}`,
    `${partyLine(input.partySize)}The client is waiting for an answer — the link is in my message above. One tap is enough.`,
    '',
    'FjordAnglers',
  ].join('\n')
}

/**
 * The push text (FA-M.12), same wording as the WhatsApp message and Push.dc.html: title
 * "New request · Taupō, 14–15 Jan", body "2 anglers. Tap to accept, decline or suggest dates."
 * No level / method (tj 2026-11-25: as the WhatsApp text), no link — the link is the click target.
 */
function buildGuideRequestPushText(input: GuideMessageFacts): { title: string; body: string } {
  return { title: requestHeadline(input), body: `${partyLine(input.partySize)}Tap to accept, decline or suggest dates.` }
}

function requestPlace(input: { area: string | null; dates: readonly string[] }): string {
  const where = input.area != null ? `${input.area}, ` : ''
  return `${where}${shortDates(input.dates)}`
}

function requestHeadline(input: { area: string | null; dates: readonly string[] }): string {
  return `New request · ${requestPlace(input)}`
}

function partyLine(partySize: number | null): string {
  return partySize != null && partySize > 0 ? `${partySize} ${partySize === 1 ? 'angler' : 'anglers'}. ` : ''
}

/** wa.me link for an E.164 number (validated again here — never built from unchecked input). */
export function waMeUrl(phoneE164: string, text: string): string {
  if (!E164.test(phoneE164)) throw new Error('waMeUrl: not an E.164 number')
  return `https://wa.me/${phoneE164.slice(1)}?text=${encodeURIComponent(text)}`
}

// ─── the facts a guide message carries ───────────────────────────────────────

interface GuideMessageFacts {
  partySize: number | null
  /** Region of the experience, else the trip country (an inquiry without one takes the guide's — D4). */
  area:      string | null
  dates:     readonly string[]
}

export type LoadFactsResult =
  | { ok: true; guideFirstName: string | null; facts: GuideMessageFacts }
  | { ok: false; reason: 'guide_not_found' | 'inquiry_not_found' }

/**
 * What the request message, the push and the reminder (FA-M.06) say about the trip — and nothing more:
 * the guide's first name, area, dates, party size. No angler name or contact, no budget.
 */
export async function loadGuideRequestFacts(
  client: DbClient,
  params: { inquiryId: string; guideId: string },
): Promise<LoadFactsResult> {
  const { data: guide, error: guideError } = await client
    .from('guides')
    .select('full_name, country')
    .eq('id', params.guideId)
    .maybeSingle()
  if (guideError != null) throw new Error(`loadGuideRequestFacts: guide read failed: ${guideError.message}`)
  if (guide == null) return { ok: false, reason: 'guide_not_found' }

  const { data: inquiry, error: inquiryError } = await client
    .from('inquiries')
    .select('party_size, requested_dates, trip_country, experience_page_id, trip_id')
    .eq('id', params.inquiryId)
    .maybeSingle()
  if (inquiryError != null) throw new Error(`loadGuideRequestFacts: inquiry read failed: ${inquiryError.message}`)
  if (inquiry == null) return { ok: false, reason: 'inquiry_not_found' }

  const experience = await getInquiryExperience({
    experience_page_id: inquiry.experience_page_id,
    trip_id:            inquiry.trip_id,
  })
  const region = experience?.region.trim() ?? ''
  // An inquiry without a country takes the guide's in create_guide_request (D4) — say the same here.
  const country = inquiry.trip_country?.trim() || guide.country?.trim() || ''

  return {
    ok: true,
    guideFirstName: guide.full_name.trim().split(/\s+/)[0] ?? null,
    facts: {
      partySize: inquiry.party_size,
      area:      region !== '' ? region : country !== '' ? country : null,
      dates:     inquiry.requested_dates ?? [],
    },
  }
}

// ─── send ─────────────────────────────────────────────────────────────────────

/** What the push to the guide's phones needs (FA-M.12). `path` is `/r/<token>`: secret, push payload only. */
export interface GuideRequestPushJob {
  inquiryId: string
  requestId: string
  guideId:   string
  title:     string
  body:      string
  path:      string
}

export type SendGuideRequestResult =
  /**
   * waUrl: the wa.me link, only on channel whatsapp. link: the plain request link (on the site).
   * previousStillActive: an earlier open request could not be withdrawn (D5) — its link still works.
   */
  | { ok: true; requestId: string; channel: 'whatsapp' | 'app'; waUrl: string | null; link: string; path: string; previousStillActive: boolean }
  | { ok: false; reason: 'no_whatsapp_number' | 'guide_not_found' | 'inquiry_not_found' }

export interface SendGuideRequestHooks {
  /**
   * FA-M.12: hands the push job to whoever runs it after the response. Called once, after the request is
   * committed. Whatever it does — throw included — never changes the send's result: the request, its
   * event and the link stand.
   */
  schedulePush?: (job: GuideRequestPushJob) => void
}

export interface SendGuideRequestParams {
  inquiryId: string
  guideId:   string
  /** The caller's uid. */
  adminId:   string
  /** The public site's origin: the link points there, never at the admin domain. */
  appUrl:    string
  /**
   * `whatsapp`: a wa.me link from the guide's number. `app`: the link goes by push / by hand.
   * With `whatsapp`, a guide without a number is refused (`refuse`, the old panel) or sent through the app
   * (`app`, the new panel: tj 2026-12-21).
   */
  via:            'whatsapp' | 'app'
  withoutNumber?: 'refuse' | 'app'
  /** WhatsApp text only. */
  note?:          string | null
}

/**
 * Creates the request (one row + one guide.request_sent event, in one transaction) and returns its link
 * — and the wa.me link when it goes out on WhatsApp. Then (D5 a) withdraws the inquiry's other open
 * requests; a failure there is reported, not hidden. Last, the push to the guide's phones is handed to
 * `hooks.schedulePush` (FA-M.12), which runs it after the response.
 */
export async function sendGuideRequest(
  client: DbClient,
  params: SendGuideRequestParams,
  hooks: SendGuideRequestHooks = {},
): Promise<SendGuideRequestResult> {
  const phone = params.via === 'whatsapp' ? await guidePhoneOf(client, params.guideId) : null
  if (params.via === 'whatsapp' && phone == null && params.withoutNumber !== 'app') return { ok: false, reason: 'no_whatsapp_number' }
  const channel = phone != null ? 'whatsapp' : 'app'

  const loaded = await loadGuideRequestFacts(client, { inquiryId: params.inquiryId, guideId: params.guideId })
  if (!loaded.ok) return loaded

  const created = await createGuideRequest(client, {
    inquiryId: params.inquiryId,
    guideId:   params.guideId,
    channel,
    adminId:   params.adminId,
  })

  const previous = await withdrawOtherOpenRequests(client, {
    inquiryId: params.inquiryId, keepRequestId: created.requestId, adminId: params.adminId,
  })

  const path = `/r/${created.token}`
  const link = `${params.appUrl.replace(/\/+$/, '')}${path}`
  const { facts, guideFirstName } = loaded
  const waUrl = phone == null ? null : waMeUrl(phone, buildGuideRequestMessage({ ...facts, guideFirstName, link, note: params.note }))

  if (hooks.schedulePush != null) {
    try {
      hooks.schedulePush({
        inquiryId: params.inquiryId, requestId: created.requestId, guideId: params.guideId,
        ...buildGuideRequestPushText(facts), path,
      })
    } catch {
      console.error(`[push] request ${created.requestId}: could not schedule the push; the request itself was sent`)
    }
  }
  return { ok: true, requestId: created.requestId, channel, waUrl, link, path, previousStillActive: previous.failed > 0 }
}

/**
 * The push job of a request that was just sent, rebuilt by the site for the panel (FA-A.27: the panel does
 * not hold the push keys). `path` is trusted only when its token hashes to the request's stored hash, so the
 * caller cannot point a guide's phone anywhere else. Null when it does not, or when the request is not
 * the inquiry's or is withdrawn.
 */
export async function pushJobOf(
  client: DbClient,
  params: { inquiryId: string; requestId: string; path: string },
): Promise<GuideRequestPushJob | null> {
  const token = /^\/r\/([A-Za-z0-9_-]+)$/.exec(params.path)?.[1]
  if (token == null || !isGuideRequestToken(token)) return null
  const { data, error } = await client.from('guide_requests')
    .select('guide_id, inquiry_id, token_hash, withdrawn_at').eq('id', params.requestId).maybeSingle()
  if (error != null) throw new GuideRequestError(`pushJobOf: request read failed: ${error.message}`)
  if (data?.guide_id == null || data.inquiry_id !== params.inquiryId || data.withdrawn_at != null) return null
  if (data.token_hash !== hashGuideRequestToken(token)) return null

  const guideId = data.guide_id
  const loaded = await loadGuideRequestFacts(client, { inquiryId: params.inquiryId, guideId })
  if (!loaded.ok) return null
  return {
    inquiryId: params.inquiryId, requestId: params.requestId, guideId,
    ...buildGuideRequestPushText(loaded.facts), path: params.path,
  }
}
