/**
 * An SMS from a client or a guide, after the webhook checked Twilio's signature (FA-A.24).
 *
 * One matching inquiry: record_inbound_sms() stores the message, moves last_contact_at and writes
 * message.received in one transaction. No match, or several (tj 2026-12-21): the unmatched list, as
 * WhatsApp and e-mail do. Either way the same Twilio message id twice is stored once (messages.external_id
 * is unique; unmatched_messages_sms_sid_key) and reported as `duplicate`.
 *
 * SERVER-ONLY.
 */
import type { DbClient } from '@fa/db/db-client'
import type { InboundMessage } from '../channels/types'

export interface SmsCandidate {
  inquiryId:     string
  counterpart:   'angler' | 'guide'
  counterpartId: string | null
}

export type InboundSmsResult =
  | { kind: 'stored'; inquiryId: string; counterpart: 'angler' | 'guide'; messageId: string }
  | { kind: 'unmatched'; candidates: number }
  | { kind: 'duplicate' }

const UNIQUE_VIOLATION = '23505'

export async function recordInboundSms(
  client: DbClient,
  sms: InboundMessage,
  candidates: readonly SmsCandidate[],
): Promise<InboundSmsResult> {
  const sid = sms.externalId
  if (sid == null) throw new Error('[inbound-sms] no Twilio message id')

  if (candidates.length === 1) {
    const [match] = candidates
    const { data, error } = await client.rpc('record_inbound_sms', {
      p_inquiry_id:     match.inquiryId,
      p_counterpart:    match.counterpart,
      p_body:           sms.body,
      p_message_sid:    sid,
      p_counterpart_id: match.counterpartId ?? undefined,
    })
    if (error != null) throw new Error(`[inbound-sms] ${error.message}`)
    if (data == null) return { kind: 'duplicate' }
    return { kind: 'stored', inquiryId: match.inquiryId, counterpart: match.counterpart, messageId: data }
  }

  const { error } = await client.from('unmatched_messages').insert({
    source:          'sms',
    from_identifier: sms.from,
    content:         sms.body,
    raw_payload:     { message_sid: sid, candidates: candidates.map(c => c.inquiryId) },
  })
  if (error?.code === UNIQUE_VIOLATION) return { kind: 'duplicate' }
  if (error != null) throw new Error(`[inbound-sms] unmatched: ${error.message}`)
  return { kind: 'unmatched', candidates: candidates.length }
}
