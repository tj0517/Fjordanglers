/**
 * What a message from the angler does to the phase (FA-A.20).
 *
 *   new        → qualifying ("Collecting info"), whoever wrote before and whether or not the
 *                agent is switched on
 *   postponed  → phase and return date stay; the "client wrote" mark is set, a human decides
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
import { transition } from './state'

export type AnglerMessageEffect = 'collecting_info' | 'marked' | 'none'

export interface AnglerMessageParams {
  inquiryId:  string
  channel:    EventChannel
  source:     EventSource
  /** When the message arrived; the mark carries this time. */
  receivedAt: string
  funnel?:    FunnelDeps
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
      .select('status, postponed_client_wrote_at')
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
