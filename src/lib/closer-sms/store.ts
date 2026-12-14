/**
 * FA-S.02 — the SMS channel's writes. Each is one database function that writes the row and its
 * events in one transaction (supabase/migrations/20261214000000_fa_s02_closer_sms.sql); nothing
 * here touches a table directly. Service-role client only — the callers are the Closer runtime,
 * the Twilio webhook and the admin action (which checks requireAdmin first).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

type Db = SupabaseClient<Database>

/** The bot's SMS went out: messages row (channel sms, drafted_by closer) + message.sent + closer.sms_sent. */
export async function recordSmsOutbound(db: Db, p: { inquiryId: string; body: string; externalId: string | null }): Promise<string> {
  const { data, error } = await db.rpc('record_closer_sms_outbound', {
    p_inquiry_id: p.inquiryId, p_body: p.body, p_external_id: p.externalId ?? '',
  })
  if (error != null) throw new Error(`recordSmsOutbound: ${error.message}`)
  return data
}

/** A client's SMS matched to an inquiry: messages row + message.received + closer.sms_received (a repeated SID once). */
export async function recordSmsInbound(
  db: Db,
  p: { inquiryId: string; body: string; externalId: string | null; occurredAt: Date },
): Promise<string> {
  const { data, error } = await db.rpc('record_closer_sms_inbound', {
    p_inquiry_id: p.inquiryId, p_body: p.body, p_external_id: p.externalId ?? '', p_occurred_at: p.occurredAt.toISOString(),
  })
  if (error != null) throw new Error(`recordSmsInbound: ${error.message}`)
  return data
}

/** STOP / UNSUBSCRIBE: the phone never gets another SMS. Returns false when it had opted out before. */
export async function recordSmsOptOut(db: Db, p: { phone: string; keyword: string; inquiryId: string | null }): Promise<boolean> {
  const { data, error } = await db.rpc('record_sms_opt_out', {
    p_phone: p.phone, p_keyword: p.keyword, ...(p.inquiryId != null ? { p_inquiry_id: p.inquiryId } : {}),
  })
  if (error != null) throw new Error(`recordSmsOptOut: ${error.message}`)
  return data
}

export type TakeoverMode = 'take_over' | 'stop'
export type TakeoverOutcome = 'taken_over' | 'already' | 'not_found'

/** tj takes the thread over (or stops the bot in it): closer.human_took_over, once per inquiry. */
export async function recordCloserTakeover(db: Db, p: { inquiryId: string; adminId: string; mode: TakeoverMode }): Promise<TakeoverOutcome> {
  const { data, error } = await db.rpc('record_closer_takeover', {
    p_inquiry_id: p.inquiryId, p_admin_id: p.adminId, p_mode: p.mode,
  })
  if (error != null) throw new Error(`recordCloserTakeover: ${error.message}`)
  if (data !== 'taken_over' && data !== 'already' && data !== 'not_found') throw new Error(`recordCloserTakeover: unexpected ${data}`)
  return data
}

/** Claims the inquiry's turn lease: the holder id, or null when another turn is running. */
export async function claimCloserTurn(db: Db, inquiryId: string, ttlSeconds = 120): Promise<string | null> {
  const { data, error } = await db.rpc('claim_closer_turn', { p_inquiry_id: inquiryId, p_ttl_seconds: ttlSeconds })
  if (error != null) throw new Error(`claimCloserTurn: ${error.message}`)
  return data ?? null
}

/** Frees the lease this holder took. */
export async function releaseCloserTurn(db: Db, inquiryId: string, holder: string): Promise<void> {
  const { error } = await db.rpc('release_closer_turn', { p_inquiry_id: inquiryId, p_holder: holder })
  if (error != null) throw new Error(`releaseCloserTurn: ${error.message}`)
}
