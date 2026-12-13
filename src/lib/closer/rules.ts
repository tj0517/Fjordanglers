/**
 * Closer — hard rules. FA-S.01.
 *
 * Everything here is code, not prompt. The model is asked to follow the same rules, but
 * nothing the model writes reaches a client unless it passes `checkDraft`, and the bot
 * cannot write at all unless `sendGate` allows it. Each rule has a test with a draft or a
 * thread that breaks it (src/lib/closer/rules.test.ts).
 *
 * Pure: no database, no model, no channel.
 */

import { parsePhoneNumberFromString } from 'libphonenumber-js'
import type { ConversationState } from './state'

// ─── Limits ───────────────────────────────────────────────────────────────────

export const MAX_SMS_CHARS = 320
/** First message + one reminder, then silence until the client writes. */
export const MAX_UNANSWERED = 2
export const REMINDER_AFTER_MS = 20 * 60 * 60 * 1000
/** Quiet hours for reminders, client's local time: 21:00–08:00. */
export const QUIET_FROM_HOUR = 21
export const QUIET_TO_HOUR = 8

export const SIGNATURE = '– FjordAnglers assistant'

// ─── Who may write now ────────────────────────────────────────────────────────

export type SendKind = 'first' | 'reply' | 'reminder'

export type GateResult = { allowed: true } | { allowed: false; reason: string }

/**
 * Whether the bot may send a message of this kind now. Checked before the model is called
 * (no cost when the answer is no) and again just before sending.
 */
export function sendGate(state: ConversationState, kind: SendKind, now: Date): GateResult {
  const f = state.facts
  if (state.optedOut) return { allowed: false, reason: 'client opted out' }
  if (state.handedOff) return { allowed: false, reason: 'handed off to a person' }
  if (f.humanHasWritten) return { allowed: false, reason: 'a person has written in the thread' }

  switch (kind) {
    case 'first':
      // Always allowed right after the inquiry, quiet hours or not — but only once.
      if (f.botHasWritten) return { allowed: false, reason: 'first message already sent' }
      return { allowed: true }

    case 'reply':
      // At most one bot message per client message.
      if (!f.clientWaiting) return { allowed: false, reason: 'no unanswered client message' }
      return { allowed: true }

    case 'reminder': {
      if (f.botSinceLastClient === 0) return { allowed: false, reason: 'nothing to remind about' }
      if (f.botSinceLastClient >= MAX_UNANSWERED) {
        return { allowed: false, reason: `${MAX_UNANSWERED} messages without a reply — silent` }
      }
      if (f.lastBotAt == null || now.getTime() - f.lastBotAt.getTime() < REMINDER_AFTER_MS) {
        return { allowed: false, reason: 'less than 20 h since the last bot message' }
      }
      const quiet = isQuietHours(state.inquiry.phone, now)
      if (quiet !== false) {
        return { allowed: false, reason: quiet === 'unknown' ? 'client timezone unknown — no reminders' : 'quiet hours in the client timezone' }
      }
      return { allowed: true }
    }
  }
}

// ─── Quiet hours ──────────────────────────────────────────────────────────────

/**
 * Every timezone a phone country spans. A reminder goes only when it is daytime in all of
 * them (a US number could be in New York or in Los Angeles; we cannot tell from the number).
 * A country not listed is "unknown" and gets no reminder at all.
 */
const COUNTRY_ZONES: Record<string, string[]> = {
  US: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'],
  CA: ['America/Halifax', 'America/Toronto', 'America/Winnipeg', 'America/Edmonton', 'America/Vancouver'],
  MX: ['America/Mexico_City', 'America/Tijuana'],
  BR: ['America/Sao_Paulo'],
  AR: ['America/Argentina/Buenos_Aires'],
  CL: ['America/Santiago'],
  AU: ['Australia/Sydney', 'Australia/Adelaide', 'Australia/Brisbane', 'Australia/Perth'],
  NZ: ['Pacific/Auckland'],
  GB: ['Europe/London'], IE: ['Europe/Dublin'], PT: ['Europe/Lisbon'], IS: ['Atlantic/Reykjavik'],
  NO: ['Europe/Oslo'], SE: ['Europe/Stockholm'], DK: ['Europe/Copenhagen'], FI: ['Europe/Helsinki'],
  DE: ['Europe/Berlin'], AT: ['Europe/Vienna'], CH: ['Europe/Zurich'], NL: ['Europe/Amsterdam'],
  BE: ['Europe/Brussels'], LU: ['Europe/Luxembourg'], FR: ['Europe/Paris'], ES: ['Europe/Madrid'],
  IT: ['Europe/Rome'], PL: ['Europe/Warsaw'], CZ: ['Europe/Prague'], SK: ['Europe/Bratislava'],
  HU: ['Europe/Budapest'], SI: ['Europe/Ljubljana'], HR: ['Europe/Zagreb'], EE: ['Europe/Tallinn'],
  LV: ['Europe/Riga'], LT: ['Europe/Vilnius'], GR: ['Europe/Athens'], RO: ['Europe/Bucharest'],
  ZA: ['Africa/Johannesburg'], IL: ['Asia/Jerusalem'], AE: ['Asia/Dubai'], SG: ['Asia/Singapore'],
  HK: ['Asia/Hong_Kong'], JP: ['Asia/Tokyo'],
}

export function phoneCountry(phone: string | null): string | null {
  if (phone == null || phone.trim() === '') return null
  const cleaned = phone.trim().replace(/^00/, '+')
  const parsed = parsePhoneNumberFromString(cleaned.startsWith('+') ? cleaned : `+${cleaned}`)
  return parsed?.country ?? null
}

export function zonesForPhone(phone: string | null): string[] | null {
  const country = phoneCountry(phone)
  return country != null ? COUNTRY_ZONES[country] ?? null : null
}

function hourIn(zone: string, at: Date): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(at)
  return Number(h)
}

/** true / false, or 'unknown' when the timezone cannot be told from the number (no reminder then). */
export function isQuietHours(phone: string | null, at: Date): boolean | 'unknown' {
  const zones = zonesForPhone(phone)
  if (zones == null) return 'unknown'
  return zones.some(zone => {
    const h = hourIn(zone, at)
    return h >= QUIET_FROM_HOUR || h < QUIET_TO_HOUR
  })
}

/** The first moment at or after `from` when a reminder may go (hourly steps), or null if never within 48 h. */
export function nextDaytime(phone: string | null, from: Date): Date | null {
  for (let i = 0; i <= 48; i++) {
    const t = new Date(from.getTime() + i * 60 * 60 * 1000)
    if (isQuietHours(phone, t) === false) return i === 0 ? t : new Date(Math.floor(t.getTime() / 3_600_000) * 3_600_000)
  }
  return null
}

// ─── What a draft may say ─────────────────────────────────────────────────────

export type RuleId =
  | 'length'
  | 'one_question'
  | 'availability_claim'
  | 'action_promise'
  | 'link'
  | 'reply_x'
  | 'commission'
  | 'price_not_in_knowledge'
  | 'signature'
  | 'person_name'
  | 'first_disclosure'
  | 'empty'

export interface Violation {
  rule:   RuleId
  detail: string
}

export interface DraftContext {
  /** The first message of the thread — must say an assistant writes and a person takes over. */
  isFirst:       boolean
  /** Bodies of the agent_knowledge entries the bot was given for this inquiry. */
  knowledgeText: string
}

const AVAILABILITY = [
  /\b(is|are|'s|'re|will be|would be)\s+(still\s+)?(free|available|open)\b/i,
  /\bavailab(le|ility)\s+(on|for)\s+(the\s+)?\d/i,
  /\bavailable on\b/i,
  /\b(has|have|got)\s+(a\s+)?(free\s+)?(slot|opening|space|spot)s?\b/i,
  /\b(date|day)\s+(is|are)\s+(confirmed|booked|held|reserved)\b/i,
]

/**
 * A promise of something the bot cannot do: it does not reach out, check, book or call.
 * The bot hands over to a person; "a person from our team will reply" is a statement about
 * someone else and is allowed, "I'll check now" / "we'll reach out" are not.
 */
const ACTION_PROMISE = /\b(I|we)\s*('ll|’ll| will| am going to| are going to|'m going to|’m going to|'re going to|’re going to| shall)\s+(now\s+)?(reach out|check|contact|ask|confirm|look|get back|message|text|call|ring|book|reserve|hold|send|email|e-mail|write|find|sort|arrange|organi[sz]e|secure|lock)\b/i
const ACTION_NOW = /\b(I'm|I am|we're|we are)\s+(now\s+)?(checking|contacting|reaching out|asking|booking|reserving|looking into)\b/i

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|is|nz|cl|ar|no|se|fi|pl|de|uk|eu|app|me|link|ly)\b(\/\S*)?)/i
const REPLY_X = [
  /\b(reply|respond|text|send|answer|type|write)\s+(back\s+)?(with\s+)?["'“‘„«]/i,
  /\b(reply|respond|text|answer|type)\s+(back\s+)?(with\s+)?(yes|no|y|n|stop|ok|\d)\b/i,
]
const COMMISSION = /commission/i
/** People who must never appear as the writer: the founders. */
const PERSON_NAMES = /\b(Tymon|Krzychu|Krzysztof|Lukas|Łukasz|Lukasz)\b/i

const CURRENCY = '(?:USD|NZD|EUR|ISK|CLP|ARS|NOK|SEK|DKK|GBP|AUD|CAD|US\\$|NZ\\$|A\\$|C\\$|\\$|€|£|kr)'
const NUM = '\\d{1,3}(?:[ ,.]\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?\\s?[kK]\\b|\\d+(?:\\.\\d+)?'
/** "about 1,500 per day", "2000 a day", "1500/day" — a number large enough to be money, with a price unit. */
const PRICE_UNIT   = /(\d{1,3}(?:[ ,.]\d{3})+|\d{3,})\s?(?:\/\s?day|per\s+(?:day|person|angler|trip|group)|a\s+day|for\s+the\s+(?:day|group|two|trip))/gi

/** "1,500" / "1.500" / "1 500" / "1.5k" → 1500. */
export function normaliseAmount(raw: string): number | null {
  const s = raw.trim()
  const k = /^(\d+(?:\.\d+)?)\s?[kK]$/.exec(s)
  if (k != null) return Math.round(Number(k[1]) * 1000)
  if (/^\d{1,3}(?:[ ,.]\d{3})+(?:\.\d+)?$/.test(s)) {
    const [whole] = s.split(/\.(?=\d{1,2}$)/)
    return Number((whole ?? s).replace(/[ ,.]/g, ''))
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export interface Amount {
  amount:   number
  /** ISO code, or null when the text gives none or only "$" (USD, NZD, AUD… cannot be told apart). */
  currency: string | null
}

function currencyCode(raw: string | undefined): string | null {
  if (raw == null) return null
  const r = raw.toUpperCase()
  if (r === '€') return 'EUR'
  if (r === '£') return 'GBP'
  if (r === 'US$') return 'USD'
  if (r === 'NZ$') return 'NZD'
  if (r === 'A$') return 'AUD'
  if (r === 'C$') return 'CAD'
  if (r === '$' || r === 'KR') return null
  return r
}

const CUR_RE = new RegExp(`^${CURRENCY}$`, 'i')

/** Every money amount in a text, with its currency where the text names one. */
export function amountsIn(text: string): Amount[] {
  const found = new Map<string, Amount>()
  const add = (rawNum: string | undefined, rawCur: string | undefined) => {
    const n = normaliseAmount(rawNum ?? '')
    if (n == null || n <= 0) return
    const currency = rawCur != null && CUR_RE.test(rawCur.trim()) ? currencyCode(rawCur.trim()) : null
    const key = `${n}|${currency ?? ''}`
    if (!found.has(key)) found.set(key, { amount: n, currency })
  }
  for (const m of text.matchAll(new RegExp(`(${CURRENCY})\\s?(${NUM})`, 'g'))) add(m[2], m[1])
  for (const m of text.matchAll(new RegExp(`(${NUM})\\s?(${CURRENCY})`, 'g'))) add(m[1], m[2])
  for (const m of text.matchAll(new RegExp(`(${CURRENCY})\\s?(?:${NUM})\\s?(?:–|-|to)\\s?(${NUM})`, 'g'))) add(m[2], m[1])
  for (const m of text.matchAll(PRICE_UNIT)) add(m[1], undefined)
  // A bare amount that also appeared with a currency is the same amount.
  const withCur = new Set([...found.values()].filter(a => a.currency != null).map(a => a.amount))
  return [...found.values()].filter(a => a.currency != null || !withCur.has(a.amount))
}

/**
 * Is this amount in the knowledge? With a currency, the knowledge must give the same amount in
 * the same currency; without one ("$", or a bare "1,500 per day"), the same amount in any currency.
 */
export function amountInKnowledge(a: Amount, knowledge: Amount[]): boolean {
  return knowledge.some(k => k.amount === a.amount && (a.currency == null || k.currency == null || k.currency === a.currency))
}

function countQuestions(text: string): number {
  return (text.match(/[?？]/g) ?? []).length
}

/**
 * All the reasons a draft may not be sent. Empty = it may go.
 * The text checked is the full SMS, signature included.
 */
export function checkDraft(text: string, ctx: DraftContext): Violation[] {
  const v: Violation[] = []
  const body = text.trim()

  if (body === '') return [{ rule: 'empty', detail: 'empty message' }]

  if (body.length > MAX_SMS_CHARS) v.push({ rule: 'length', detail: `${body.length} chars > ${MAX_SMS_CHARS}` })

  const q = countQuestions(body)
  if (q > 1) v.push({ rule: 'one_question', detail: `${q} questions` })

  for (const re of AVAILABILITY) {
    const m = re.exec(body)
    if (m != null) { v.push({ rule: 'availability_claim', detail: m[0] }); break }
  }

  const promise = ACTION_PROMISE.exec(body) ?? ACTION_NOW.exec(body)
  if (promise != null) v.push({ rule: 'action_promise', detail: promise[0] })

  const link = LINK.exec(body)
  if (link != null) v.push({ rule: 'link', detail: link[0] })

  for (const re of REPLY_X) {
    const m = re.exec(body)
    if (m != null) { v.push({ rule: 'reply_x', detail: m[0] }); break }
  }

  if (COMMISSION.test(body)) v.push({ rule: 'commission', detail: 'commission' })

  const known = amountsIn(ctx.knowledgeText)
  for (const a of amountsIn(body)) {
    if (!amountInKnowledge(a, known)) {
      v.push({ rule: 'price_not_in_knowledge', detail: `${a.amount}${a.currency != null ? ` ${a.currency}` : ''}` })
    }
  }

  if (!body.endsWith(SIGNATURE)) v.push({ rule: 'signature', detail: `must end with "${SIGNATURE}"` })

  const person = PERSON_NAMES.exec(body)
  if (person != null) v.push({ rule: 'person_name', detail: person[0] })

  if (ctx.isFirst) {
    const saysAssistant = /\bassistant\b/i.test(body.replace(SIGNATURE, ''))
    const saysPerson = /\b(a person|a human|someone from (our|the) team|a (member of|team member)|our team|a real person|one of us)\b/i.test(body)
    if (!saysAssistant || !saysPerson) {
      v.push({ rule: 'first_disclosure', detail: 'first message must say an assistant is writing and a person takes over' })
    }
  }

  return v
}

/** The SMS as sent: the model's text, then the signature on its own line. */
export function withSignature(text: string): string {
  const t = text.trim().replace(new RegExp(`\\s*${SIGNATURE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), '')
  return `${t}\n${SIGNATURE}`
}
