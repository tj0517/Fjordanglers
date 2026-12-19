/**
 * A request sent to a guide from the panel means we wait for a guide (FA-A.21): the phase follows
 * without the model. Same switch as the AI pass; the app checks it before calling.
 */

import type { DbClient } from '@fa/db/db-client'
import type { FunnelDeps } from './funnel-facts'
import { transition } from './state'

const MOVES_FROM = ['new', 'qualifying', 'offer_presented']

/** Returns whether the phase changed. Throws when it should have and could not. */
export async function applyGuideRequest(
  client: DbClient,
  inquiryId: string,
  funnel: FunnelDeps,
): Promise<boolean> {
  const { data, error } = await client.from('inquiries').select('status').eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`Could not read inquiry ${inquiryId}: ${error.message}`)
  if (data == null || !MOVES_FROM.includes(data.status)) return false

  await transition(client, inquiryId, 'waiting_guide', {
    // Not the admin: `guide.request_sent` already counts the click (M11).
    actor: { kind: 'system' }, reason: 'Wysłano zapytanie do przewodnika', expectedFrom: data.status, funnel,
  })
  return true
}
