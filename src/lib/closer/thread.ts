/**
 * Closer — from database rows to the core's input. FA-S.01. Pure.
 *
 * Shared by the runtime (src/lib/closer-runtime.ts) and the replay (scripts/closer-replay.ts), so
 * both build exactly the same state from the same rows.
 *
 *   toCloserInquiry   — an inquiries row (+ trip page title) → CloserInquiry
 *   threadToMessages  — messages rows → CloserMessage[] (who wrote what; quoted e-mail cut off)
 *   priorCloserState  — closer.* events → the bot's own turns, what it extracted, whether it handed off
 */

import { anglerTextFromMessage } from '@/lib/inquiries/brief'
import type { CloserInquiryRow, CloserThreadRow } from '@/lib/supabase/queries'
import { EMPTY_EXTRACTED, mergeExtracted, type AskedTopic, type CloserInquiry, type CloserMessage, type Extracted } from './state'

export function toCloserInquiry(row: CloserInquiryRow, pageTitle: string | null): CloserInquiry {
  return {
    id:             row.id,
    firstName:      row.angler_name.trim().split(/\s+/)[0] || 'there',
    tripCountry:    row.trip_country,
    tripLength:     row.trip_length,
    pageTitle,
    pageSlug:       row.page_slug,
    brief:          row.brief,
    formText:       anglerTextFromMessage(row.message),
    requestedDates: row.requested_dates ?? [],
    partySize:      row.party_size,
    phone:          row.angler_phone,
    createdAt:      new Date(row.created_at),
    status:         row.status,
  }
}

/** Cut what an e-mail client quotes under a reply, and the subject line the inbound import puts on top. */
export function stripQuoted(body: string): string {
  const lines = body.replace(/\r/g, '').split('\n')
  const out: string[] = []
  for (const [idx, line] of lines.entries()) {
    if (idx === 0 && /^\*\*.*\*\*$/.test(line.trim())) continue
    if (/^\s*>/.test(line)) break
    if (/^\s*On .{5,200}wrote:\s*$/i.test(line)) break
    if (/^\s*(-{2,}\s*Original Message|From:\s|Sent from my |Von:\s|Od:\s)/i.test(line)) break
    out.push(line)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function authorOf(row: Pick<CloserThreadRow, 'direction' | 'drafted_by'>): CloserMessage['author'] {
  if (row.direction === 'inbound') return 'client'
  if (row.drafted_by === 'closer') return 'bot'
  if (row.drafted_by === 'agent') return 'agent'
  return 'human'
}

export function threadToMessages(rows: CloserThreadRow[]): CloserMessage[] {
  return rows
    .map(r => ({
      author:  authorOf(r),
      channel: r.channel,
      body:    r.direction === 'inbound' ? stripQuoted(r.body) : r.body,
      at:      new Date(r.occurred_at),
    }))
    .filter(m => m.body !== '')
}

// ─── The bot's own past, from its events ──────────────────────────────────────

export interface CloserEventRow {
  type:        string
  occurred_at: string
  payload:     Record<string, unknown> | null
}

export interface PriorCloserState {
  /**
   * Turns where the bot "sent" while the channel was the console (FA-S.01: nothing reaches the
   * client, no `messages` row). They count for the hard rules (one per client message, max
   * unanswered) as bot messages; the text is not kept.
   */
  consoleMessages: CloserMessage[]
  extracted:       Extracted
  handedOff:       boolean
  /** What each earlier bot SMS asked about, in order (the turn events' `asked`). */
  asked:           AskedTopic[]
  /** tj took the thread over or stopped the bot in it (closer.human_took_over, FA-S.02). */
  takenOver:       boolean
  /** The client replied STOP (closer.sms_opted_out, FA-S.02). */
  optedOut:        boolean
}

const ASKED_TOPICS = new Set<string>(['exact_date', 'anglers', 'stay', 'month_or_dates', 'days', 'target', 'other'])

const CONSOLE_PLACEHOLDER = '[SMS printed to the console, not sent]'

export function priorCloserState(events: CloserEventRow[]): PriorCloserState {
  let extracted: Extracted = { ...EMPTY_EXTRACTED }
  let handedOff = false
  let takenOver = false
  let optedOut = false
  const consoleMessages: CloserMessage[] = []
  const asked: AskedTopic[] = []
  for (const e of [...events].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))) {
    const p = e.payload ?? {}
    if (e.type === 'closer.handed_off') handedOff = true
    if (e.type === 'closer.human_took_over') takenOver = true
    if (e.type === 'closer.sms_opted_out') optedOut = true
    if (e.type !== 'closer.turn_decided') continue
    if (p.extracted != null && typeof p.extracted === 'object') {
      extracted = mergeExtracted(extracted, p.extracted as Partial<Extracted>)
    }
    if (p.action === 'send' && typeof p.asked === 'string' && ASKED_TOPICS.has(p.asked)) asked.push(p.asked as AskedTopic)
    const spoke = p.action === 'send' || (p.action === 'handoff' && typeof p.chars === 'number' && p.chars > 0)
    if (spoke && p.channel === 'console') {
      consoleMessages.push({ author: 'bot', channel: 'console', body: CONSOLE_PLACEHOLDER, at: new Date(e.occurred_at) })
    }
  }
  return { consoleMessages, extracted, handedOff, asked, takenOver, optedOut }
}
