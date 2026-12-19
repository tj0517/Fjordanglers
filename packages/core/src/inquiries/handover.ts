/**
 * The handover tick (FA-A.20): contacts were exchanged between the angler and the guide.
 * It records who and when and leaves the phase alone — `completed` does not need it.
 */

import { emitEvent, type EventActor, type EventClient } from '../events/emit'
import type { EventChannel } from '../events/types'
import { canonicalStatus } from './state'

export class HandoverError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HandoverError'
  }
}

export async function markHandedOver(
  client: EventClient,
  inquiryId: string,
  opts: { actor: EventActor & { id: string }; channel?: EventChannel | null; messageId?: string | null },
): Promise<void> {
  const { data: current, error } = await client
    .from('inquiries')
    .select('status, handed_over_at')
    .eq('id', inquiryId)
    .maybeSingle()
  if (error != null) throw new HandoverError(`Could not read inquiry ${inquiryId}: ${error.message}`)
  if (current == null) throw new HandoverError('Inquiry not found')
  if (current.handed_over_at != null) throw new HandoverError('Contacts are already exchanged')
  if (canonicalStatus(current.status) !== 'paid') {
    throw new HandoverError(`Contacts are exchanged on a paid inquiry — this one is ${current.status}`)
  }

  // Compare-and-set: of two clicks exactly one sets the tick and writes the event.
  const at = new Date().toISOString()
  const { data: updated, error: updateError } = await client
    .from('inquiries')
    .update({ handed_over_at: at, handed_over_by: opts.actor.id })
    .eq('id', inquiryId)
    .eq('status', current.status)
    .is('handed_over_at', null)
    .select('id')
    .maybeSingle()
  if (updateError != null) throw new HandoverError(`Could not save the handover: ${updateError.message}`)
  if (updated == null) throw new HandoverError('The inquiry changed in the meantime — reload and try again')

  try {
    await emitEvent(client, {
      inquiryId,
      type:       'contacts.exchanged',
      actor:      opts.actor,
      source:     'app',
      channel:    opts.channel ?? null,
      messageId:  opts.messageId ?? null,
      occurredAt: at,
    })
  } catch (eventError) {
    await client
      .from('inquiries')
      .update({ handed_over_at: null, handed_over_by: null })
      .eq('id', inquiryId)
      .eq('handed_over_at', at)
    throw new HandoverError(`Could not record the handover, so it was undone: ${(eventError as Error).message}`)
  }
}
