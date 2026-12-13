/**
 * Closer — conversation state. FA-S.01.
 *
 * What the bot knows about one inquiry: the form (brief, country, trip page, trip length) and the
 * whole thread, and from them the checklist of what is still missing before FA can send an offer.
 *
 * Pure: no database, no model, no channel. The caller loads the inquiry and its messages
 * (src/lib/supabase/queries.ts) and passes them in, so the same state serves the replay script,
 * the live SMS channel (FA-S.02) and the tests.
 *
 * The brief is read loosely on purpose: `inquiries.brief` has had three shapes in two months
 * (skill/priority required → optional, wading fields replaced), and the bot must read all of them.
 * A field it cannot read is simply "not known" — it is asked, never guessed.
 */

// ─── Input ────────────────────────────────────────────────────────────────────

/** Who wrote a message, as the bot sees the thread. */
export type CloserAuthor =
  | 'client'  // the angler
  | 'bot'     // the Closer itself (drafted_by = 'closer')
  | 'agent'   // the e-mail agent (drafted_by = 'agent', sent by the agent)
  | 'human'   // tj / Krzychu / Lukas writing by hand (any other outbound)

export interface CloserMessage {
  author:  CloserAuthor
  channel: string
  body:    string
  at:      Date
}

export interface CloserInquiry {
  id:             string
  /** First name only — the bot never needs more, and the replay never prints more. */
  firstName:      string
  tripCountry:    string | null
  /** inquiries.trip_length: '1' | '2-3' | '4-7' | '7+' | null */
  tripLength:     string | null
  /** Title of the trip page the client came from — a hint, never the client's choice. */
  pageTitle:      string | null
  pageSlug:       string | null
  /** inquiries.brief as stored (any shape, or null). */
  brief:          unknown
  /** What the client typed in the form, without the brief summary. */
  formText:       string | null
  requestedDates: string[]
  partySize:      number | null
  /** E.164 or as typed; used only for the quiet-hours timezone. */
  phone:          string | null
  createdAt:      Date
  status:         string
}

// ─── What the bot needs before an offer ───────────────────────────────────────

export type TripKind = 'day' | 'multi'

export type ChecklistItem =
  | 'exact_date'      // day trip: a concrete date, not only a month
  | 'anglers'         // both: how many will fish
  | 'price_accepted'  // day trip: the client accepted the price range
  | 'stay'            // day trip in a pickup country: where they stay
  | 'month_or_dates'  // multi-day: a month or dates
  | 'days'            // multi-day: how many days
  | 'target'          // multi-day: the main target (species / style)

/** What the bot has learned — from the form, or extracted by the model from the client's messages. */
export interface Extracted {
  exact_date:     string | null
  month:          string | null
  days:           number | null
  anglers:        number | null
  price_accepted: boolean | null
  stay:           string | null
  target:         string | null
}

export const EMPTY_EXTRACTED: Extracted = {
  exact_date: null, month: null, days: null, anglers: null,
  price_accepted: null, stay: null, target: null,
}

/**
 * Countries where a day trip needs to know where the client stays, because the guide's pick-up
 * or meeting point depends on it. From agent_knowledge (2026-12-13):
 *   Iceland — "pick-up and drop-off included"
 *   Chile   — "pick-up from Punta Arenas or Puerto Natales"
 *   New Zealand — only the South Island (meet in Lumsden, car needed); the North Island entry
 *                 says "never ask a client about accommodation".
 * Countries without a Destination entry are not here: the bot does not ask what it cannot use.
 */
export function stayNeeded(inquiry: Pick<CloserInquiry, 'tripCountry' | 'pageTitle' | 'pageSlug'>): boolean {
  const country = inquiry.tripCountry?.toLowerCase() ?? ''
  if (country === 'iceland' || country === 'chile') return true
  if (country === 'new zealand') {
    const where = `${inquiry.pageTitle ?? ''} ${inquiry.pageSlug ?? ''}`.toLowerCase()
    return /south[\s-]island|southland|lumsden|queenstown/.test(where)
  }
  return false
}

// ─── The brief, read loosely ──────────────────────────────────────────────────

interface LooseBrief {
  datesMode:  'exact' | 'flexible' | null
  dateFrom:   string | null
  flexMonth:  string | null
  days:       number | null
  anglers:    number | null
  budgetAck:  boolean | null
  species:    string[] | null
  speciesAny: boolean
}

function readBrief(raw: unknown): LooseBrief | null {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const b = raw as Record<string, unknown>
  const str  = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : null)
  const num  = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    datesMode:  b.dates_mode === 'exact' || b.dates_mode === 'flexible' ? b.dates_mode : null,
    dateFrom:   str(b.date_from),
    flexMonth:  str(b.flex_month),
    days:       num(b.days),
    anglers:    num(b.anglers),
    budgetAck:  typeof b.budget_ack === 'boolean' ? b.budget_ack : null,
    species:    Array.isArray(b.species) ? b.species.filter((s): s is string => typeof s === 'string') : null,
    speciesAny: b.species_any === true,
  }
}

/** What the form already answered — the bot never asks for these. */
export function extractedFromForm(inquiry: CloserInquiry): Extracted {
  const brief = readBrief(inquiry.brief)
  const out: Extracted = { ...EMPTY_EXTRACTED }

  if (brief?.datesMode === 'exact' && brief.dateFrom != null) {
    out.exact_date = brief.dateFrom
    out.month = brief.dateFrom.slice(0, 7)
  } else if (brief?.datesMode === 'flexible' && brief.flexMonth != null) {
    out.month = brief.flexMonth
  } else if (inquiry.requestedDates.length > 0) {
    // v1 forms: the days the client clicked.
    out.exact_date = inquiry.requestedDates[0] ?? null
    out.month = out.exact_date?.slice(0, 7) ?? null
  }

  if (brief?.days != null) out.days = brief.days
  else if (inquiry.tripLength === '1') out.days = 1

  out.anglers = brief?.anglers ?? inquiry.partySize ?? null

  // Only a fixed page asks for budget_ack; `true` is "I accept the price shown".
  if (brief?.budgetAck === true) out.price_accepted = true

  if (brief?.species != null && brief.species.length > 0) out.target = brief.species.join(', ')
  else if (brief?.speciesAny === true) out.target = 'no preference'

  return out
}

/** Later knowledge wins over earlier; null never erases what is known. */
export function mergeExtracted(base: Extracted, update: Partial<Extracted> | null | undefined): Extracted {
  if (update == null) return base
  const out = { ...base }
  for (const key of Object.keys(EMPTY_EXTRACTED) as (keyof Extracted)[]) {
    const v = update[key]
    if (v !== null && v !== undefined && v !== '') (out[key] as unknown) = v
  }
  return out
}

export function tripKindOf(inquiry: CloserInquiry, known: Extracted): TripKind {
  if (known.days != null) return known.days <= 1 ? 'day' : 'multi'
  if (inquiry.tripLength === '1') return 'day'
  if (inquiry.tripLength != null) return 'multi'
  const brief = readBrief(inquiry.brief)
  if (brief?.days != null) return brief.days <= 1 ? 'day' : 'multi'
  // Unknown length: the day-trip checklist asks for less that cannot be used later.
  return 'day'
}

/**
 * The checklist, in the order the bot asks. `hasPriceKnowledge` false (no Destination entry for the
 * country, tj 2026-12-13): the bot cannot state a price, so "price accepted" is not asked — the
 * thread goes to a person once the date and anglers are known.
 */
export function missingForOffer(inquiry: CloserInquiry, known: Extracted, hasPriceKnowledge = true): ChecklistItem[] {
  const kind = tripKindOf(inquiry, known)
  const missing: ChecklistItem[] = []
  if (kind === 'day') {
    if (known.exact_date == null) missing.push('exact_date')
    if (known.anglers == null) missing.push('anglers')
    if (hasPriceKnowledge && known.price_accepted !== true) missing.push('price_accepted')
    if (stayNeeded(inquiry) && known.stay == null) missing.push('stay')
  } else {
    if (known.month == null && known.exact_date == null) missing.push('month_or_dates')
    if (known.days == null) missing.push('days')
    if (known.anglers == null) missing.push('anglers')
    if (known.target == null) missing.push('target')
  }
  return missing
}

// ─── Thread counters the hard rules read ──────────────────────────────────────

export interface ThreadFacts {
  /** Any bot message ever in this thread. */
  botHasWritten:           boolean
  /** Bot messages after the last client message (or since the start, if the client never wrote). */
  botSinceLastClient:      number
  lastClientAt:            Date | null
  lastBotAt:               Date | null
  /** The last message in the thread is the client's, and the bot has not answered it. */
  clientWaiting:           boolean
  /** A person wrote to the client by hand (any channel) — the bot stays silent from then on. */
  humanHasWritten:         boolean
}

export function threadFacts(messages: CloserMessage[]): ThreadFacts {
  const sorted = [...messages].sort((a, b) => a.at.getTime() - b.at.getTime())
  let botSinceLastClient = 0
  let lastClientAt: Date | null = null
  let lastBotAt: Date | null = null
  let botHasWritten = false
  let humanHasWritten = false
  for (const m of sorted) {
    if (m.author === 'client') { botSinceLastClient = 0; lastClientAt = m.at }
    if (m.author === 'bot') { botSinceLastClient += 1; lastBotAt = m.at; botHasWritten = true }
    if (m.author === 'human') humanHasWritten = true
  }
  const last = sorted.at(-1)
  return {
    botHasWritten,
    botSinceLastClient,
    lastClientAt,
    lastBotAt,
    clientWaiting: last?.author === 'client',
    humanHasWritten,
  }
}

// ─── The whole state ──────────────────────────────────────────────────────────

export interface ConversationState {
  inquiry:  CloserInquiry
  messages: CloserMessage[]
  kind:     TripKind
  known:    Extracted
  missing:  ChecklistItem[]
  facts:    ThreadFacts
  /** The bot handed the thread to a person; it never writes again. */
  handedOff: boolean
  /** The client asked to stop (FA-S.02 sets it from STOP/UNSUBSCRIBE). */
  optedOut:  boolean
  /** There is a Destination entry for the country — the bot may state prices from it. */
  hasPriceKnowledge: boolean
}

export function buildState(params: {
  inquiry:    CloserInquiry
  messages:   CloserMessage[]
  /** Everything the model extracted from earlier client messages. */
  extracted?: Partial<Extracted> | null
  handedOff?: boolean
  optedOut?:  boolean
  /** Default true. False when agent_knowledge has no Destination entry for the country. */
  hasPriceKnowledge?: boolean
}): ConversationState {
  const { inquiry, messages } = params
  const known = mergeExtracted(extractedFromForm(inquiry), params.extracted)
  const hasPriceKnowledge = params.hasPriceKnowledge ?? true
  return {
    inquiry,
    messages,
    kind:      tripKindOf(inquiry, known),
    known,
    missing:   missingForOffer(inquiry, known, hasPriceKnowledge),
    facts:     threadFacts(messages),
    handedOff: params.handedOff ?? false,
    optedOut:  params.optedOut ?? false,
    hasPriceKnowledge,
  }
}
