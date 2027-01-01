/**
 * Which follow-up a message to the client is, written into its event when it goes out (FA-A.47). The
 * ladder is worked out from messages and events (inquiries/follow-up); this record says that a step was
 * sent since then, and lets the steps be compared later. SERVER-ONLY.
 *
 * It never stops a message: when it cannot be worked out, the message goes out without it and counts by
 * its day alone.
 */
import type { DbClient } from '@fa/db/db-client'
import { emitEvent, type EventActor } from '../events/emit'
import { stepOfMessage, warsawDayOf, type ClientMessage, type FollowUpStep } from '../inquiries/follow-up'
import { readStandingFacts } from '../inquiries/standing'

type Mark = { follow_up: FollowUpStep | 0 }

/** For the `message.sent` of a message that is about to go out now. */
export async function followUpMark(client: DbClient, inquiryId: string): Promise<Mark | Record<string, never>> {
  try {
    const facts = await readStandingFacts(client, inquiryId)
    const step = facts == null ? null : stepOfMessage(facts, new Date().toISOString())
    return step == null ? {} : { follow_up: step }
  } catch (err) {
    console.error(`[follow-up] ${inquiryId}: the step was not worked out:`, err instanceof Error ? err.message : 'unknown error')
    return {}
  }
}

/**
 * For a message of ours that a database function has already stored with its event: a copy from our own
 * mailbox, or a screenshot. Only one sent today or yesterday: an old conversation added now is no record
 * of what was sent since FA-A.47.
 */
export async function noteFollowUp(client: DbClient, inquiryId: string, isIt: (message: ClientMessage) => boolean, actor: EventActor): Promise<void> {
  try {
    const facts = await readStandingFacts(client, inquiryId)
    const index = facts?.withClient.findIndex(m => m.direction === 'outbound' && isIt(m)) ?? -1
    if (facts == null || index < 0) return
    const message = facts.withClient[index]
    if (message.step != null || warsawDayOf(message.at) < warsawDayOf(Date.now() - 86_400_000)) return
    const step = stepOfMessage({ ...facts, withClient: facts.withClient.slice(index + 1) }, message.at)
    if (step == null) return
    await emitEvent(client, {
      inquiryId, type: 'message.follow_up_set', actor, source: 'app', channel: 'app', messageId: message.id, payload: { follow_up: step },
    })
  } catch (err) {
    console.error(`[follow-up] ${inquiryId}: the step was not noted:`, err instanceof Error ? err.message : 'unknown error')
  }
}
