'use server'

/**
 * FA-S.02 — tj's controls over a Closer thread in the admin panel.
 *
 *   takeOverCloserThread(id, 'take_over') — tj is answering this client himself
 *   takeOverCloserThread(id, 'stop')      — stop the bot here, no other change
 *
 * Both write closer.human_took_over once (record_closer_takeover); after it the bot is silent in
 * the thread — the runtime reads the event before every turn. requireAdmin() first.
 */

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/guards'
import { createServiceClient } from '@/lib/supabase/server'
import { recordCloserTakeover, type TakeoverMode } from '@/lib/closer-sms/store'
import { summariseCloserThread, type CloserThreadSummary } from '@/lib/closer-sms/threads'
import { getCloserEvents, getCloserThread, getCloserThreadList, type CloserThreadRow } from '@/lib/supabase/queries'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type CloserTakeoverResult =
  | { success: true; already: boolean }
  | { success: false; error: string }

export async function takeOverCloserThread(inquiryId: string, mode: TakeoverMode): Promise<CloserTakeoverResult> {
  const { userId } = await requireAdmin()
  if (!UUID.test(inquiryId)) return { success: false, error: 'Invalid id.' }
  if (mode !== 'take_over' && mode !== 'stop') return { success: false, error: 'Invalid mode.' }

  const outcome = await recordCloserTakeover(createServiceClient(), { inquiryId, adminId: userId, mode })
  if (outcome === 'not_found') return { success: false, error: 'Inquiry not found.' }
  revalidatePath('/admin/closer')
  return { success: true, already: outcome === 'already' }
}

export interface CloserThreadItem extends CloserThreadSummary {
  inquiryId:  string
  firstName:  string
  country:    string | null
  createdAt:  string
}

/** The threads the bot has worked on in the last 30 days, newest inquiry first. Read only. */
export async function listCloserThreads(): Promise<CloserThreadItem[]> {
  await requireAdmin()
  const rows = await getCloserThreadList(createServiceClient())
  return rows.map(r => ({
    inquiryId: r.inquiryId,
    firstName: r.anglerName.trim().split(/\s+/)[0] ?? '',
    country:   r.country,
    createdAt: r.createdAt,
    ...summariseCloserThread(r.events),
  }))
}

export interface CloserTranscriptLine {
  at:     string
  who:    'client' | 'bot' | 'tj' | 'agent' | 'note'
  text:   string
  channel: string | null
}

function lineFromMessage(m: CloserThreadRow): CloserTranscriptLine {
  const who = m.direction === 'inbound' ? 'client' : m.drafted_by === 'closer' ? 'bot' : m.drafted_by === 'agent' ? 'agent' : 'tj'
  return { at: m.occurred_at, who, text: m.body, channel: m.channel }
}

const NOTE: Record<string, (p: Record<string, unknown>) => string | null> = {
  'closer.turn_decided':     p => p.action === 'send' ? (p.send_error != null ? `bot: send failed (${String(p.send_error)})` : null)
                                  : p.action === 'blocked' ? `bot silent: ${String(p.gate_reason ?? '')}` : null,
  'closer.handed_off':       p => `handed to a person: ${String(p.reason ?? '')}`,
  'closer.sms_opted_out':    p => `client replied ${String(p.keyword ?? 'STOP')} — no more SMS`,
  'closer.human_took_over':  p => p.mode === 'stop' ? 'tj stopped the bot here' : 'tj took the thread over',
}

/** One thread: every message on the inquiry plus the bot's decisions, oldest first. Read only. */
export async function getCloserTranscript(inquiryId: string): Promise<CloserTranscriptLine[]> {
  await requireAdmin()
  if (!UUID.test(inquiryId)) return []
  const db = createServiceClient()
  const [thread, events] = await Promise.all([getCloserThread(db, inquiryId), getCloserEvents(db, inquiryId)])
  const notes = events.flatMap(e => {
    const text = NOTE[e.type]?.((e.payload ?? {}) as Record<string, unknown>) ?? null
    return text == null ? [] : [{ at: e.occurred_at, who: 'note' as const, text, channel: null }]
  })
  return [...thread.map(lineFromMessage), ...notes].sort((a, b) => a.at.localeCompare(b.at))
}
