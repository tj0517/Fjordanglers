/**
 * "Notify guide" (FA-M.24): the push that tells a guide a client's offer is ready. SERVER-ONLY.
 *
 * Everything is worked out here from the inquiry alone: may it be sent at all (readOfferNotice, the rule
 * the panel's button shows), to whom, the text and the address. The text has no client name and no
 * amount: it is read on a locked screen. Every call sends, also about a version the guide was told about.
 *
 * Reaching one device counts as sent and writes one event, with the person as the actor; reaching none
 * writes nothing. Endpoints, names and texts never go into the event or a log line.
 */
import type { DbClient } from '@fa/db/db-client'
import { emitEvent } from '@fa/core/events/emit'
import { guideClientPath, OFFER_PUSH_EVENT, readOfferNotice, type OfferNoticeBlock } from '@fa/core/offers/guide-offer'
import { tripDatesText } from '@fa/core/offers/text'
import { vapidConfigFromEnv, warnPushOffOnce, type VapidConfig } from './config'
import { pushSender, sendToDevices } from './deliver'
import type { PushSender } from './sender'
import { listPushSubscriptionsForGuide } from './subscriptions'

export type GuideOfferPushResult = { status: 'sent' } | { status: 'not_sent' } | { status: 'blocked'; reason: OfferNoticeBlock }

export async function notifyGuideOfOffer(
  client: DbClient,
  { inquiryId, actorId }: { inquiryId: string; actorId: string },
  deps: { config?: VapidConfig; sender?: PushSender } = {},
): Promise<GuideOfferPushResult> {
  const { blocked, guide, assignmentNo, dates } = await readOfferNotice(client, inquiryId)
  if (blocked != null || guide == null) return { status: 'blocked', reason: blocked ?? 'client_not_visible' }

  const config = deps.config ?? vapidConfigFromEnv()
  if (!config.ok) {
    warnPushOffOnce()
    return { status: 'not_sent' }
  }
  const devices = await listPushSubscriptionsForGuide(client, guide.id)
  // No tag: a second notification must alert again, not quietly take the place of the first.
  const payload = {
    title: 'Trip details are ready',
    ...(dates == null ? {} : { body: tripDatesText(dates.start, dates.end) }),
    url: guideClientPath(inquiryId),
  }
  const delivery = await sendToDevices(client, deps.sender ?? pushSender(config), devices, payload, `offer of inquiry ${inquiryId}`)
  if (delivery.sent === 0) return { status: 'not_sent' }

  const record = () => emitEvent(client, {
    inquiryId, type: OFFER_PUSH_EVENT, actor: { kind: 'admin', id: actorId }, source: 'app', channel: 'app',
    payload: { guide_id: guide.id, assignment_no: assignmentNo, ...delivery },
  })
  // It went out: saying "didn't go out" now would make the person send a second one.
  await record().catch(record).catch((error: unknown) => {
    console.error(`[push] offer of inquiry ${inquiryId}: sent, but not recorded (${error instanceof Error ? error.name : 'unknown'})`)
  })
  return { status: 'sent' }
}
