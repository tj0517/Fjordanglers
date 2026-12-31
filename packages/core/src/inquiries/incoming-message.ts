/**
 * What a message from the angler does to the phase (FA-A.20).
 *
 *   new        → qualifying ("Collecting info"), whoever wrote before and whether or not the
 *                agent is switched on
 *   postponed  → phase and return date stay; the "client wrote" mark is set, a human decides
 *   lost, went silent → back to the phase it came from (FA-A.47); a classic Lost stays lost
 *   any other  → nothing
 *
 * Every path that stores an angler message calls this one function after the message is in
 * `messages`: the e-mail and WhatsApp webhooks and the two matching actions. A repeated
 * delivery is stopped before that by the unique `messages.external_id`, and calling this
 * twice changes nothing the second time.
 */

import { emitEvent, type EventClient } from '../events/emit'
import type { EventChannel, EventSource } from '../events/types'
import type { FunnelDeps } from './funnel-facts'
import { REACHED } from './screen-facts'
import { lostKindOf, transition, type InquiryStatus } from './state'

export type AnglerMessageEffect = 'collecting_info' | 'back_from_silent' | 'marked' | 'none'

export interface AnglerMessageParams {
  inquiryId:  string
  channel:    EventChannel
  source:     EventSource
  /** When the message arrived; the mark carries this time. */
  receivedAt: string
  funnel?:    FunnelDeps
}

/** Where a silent client's inquiry goes back to: nothing gets closer to money by itself. */
const BACK_TO: Record<string, InquiryStatus> = {
  qualifying: 'qualifying', waiting_guide: 'waiting_guide', offer_presented: 'offer_presented', awaiting_payment: 'offer_presented',
}

/** Null: the message is older than our last one, so the client has not answered it (a message linked later). */
async function backFromSilent(client: EventClient, inquiryId: string, receivedAt: string): Promise<InquiryStatus | null> {
  const [ours, lost] = await Promise.all([
    client.from('messages').select('occurred_at').eq('inquiry_id', inquiryId).eq('direction', 'outbound').eq('counterpart', 'angler')
      .eq('automatic', false).in('status', REACHED).order('occurred_at', { ascending: false }).limit(1),
    client.from('inquiry_events').select('from_status').eq('inquiry_id', inquiryId).eq('type', 'status.changed').eq('to_status', 'lost')
      .order('occurred_at', { ascending: false }).limit(1),
  ])
  const error = ours.error ?? lost.error
  if (error != null) throw new Error(`Could not read inquiry ${inquiryId}: ${error.message}`)
  const last = ours.data?.at(0)
  if (last != null && Date.parse(receivedAt) <= Date.parse(last.occurred_at)) return null
  return BACK_TO[lost.data?.at(0)?.from_status ?? ''] ?? 'qualifying'
}

export async function applyAnglerMessage(
  client: EventClient,
  params: AnglerMessageParams,
): Promise<AnglerMessageEffect> {
  const { inquiryId, channel, source, receivedAt, funnel } = params
  const actor = { kind: 'system' as const }

  // The second round is for a phase that changed between the read and the write — two
  // messages at once, or a person clicking at the same moment.
  for (let round = 1; ; round++) {
    const { data: current, error } = await client
      .from('inquiries')
      .select('status, lost_reason_code, postponed_client_wrote_at')
      .eq('id', inquiryId)
      .maybeSingle()
    if (error != null) throw new Error(`Could not read inquiry ${inquiryId}: ${error.message}`)
    if (current == null) throw new Error(`Inquiry ${inquiryId} not found`)

    if (current.status === 'new') {
      try {
        await transition(client, inquiryId, 'qualifying', {
          actor, source, channel, reason: 'The client wrote', funnel,
        })
        return 'collecting_info'
      } catch (err) {
        if (round >= 2) throw err
        continue
      }
    }

    if (lostKindOf(current) === 'silent') {
      const to = await backFromSilent(client, inquiryId, receivedAt)
      if (to == null) return 'none'
      try {
        await transition(client, inquiryId, to, { actor, source, channel, reason: 'The client wrote', expectedFrom: 'lost', funnel })
        return 'back_from_silent'
      } catch (err) {
        if (round >= 2) throw err
        continue
      }
    }

    if (current.status !== 'postponed' || current.postponed_client_wrote_at != null) return 'none'

    const { data: marked, error: markError } = await client
      .from('inquiries')
      .update({ postponed_client_wrote_at: receivedAt })
      .eq('id', inquiryId)
      .eq('status', 'postponed')
      .is('postponed_client_wrote_at', null)
      .select('id')
      .maybeSingle()
    if (markError != null) throw new Error(`Could not mark inquiry ${inquiryId}: ${markError.message}`)
    if (marked == null) {
      if (round >= 2) return 'none'
      continue
    }

    try {
      await emitEvent(client, {
        inquiryId, type: 'inquiry.client_wrote_while_postponed', actor, source, channel, occurredAt: receivedAt,
      })
    } catch (err) {
      await client
        .from('inquiries')
        .update({ postponed_client_wrote_at: null })
        .eq('id', inquiryId)
        .eq('postponed_client_wrote_at', receivedAt)
      throw err
    }
    return 'marked'
  }
}
