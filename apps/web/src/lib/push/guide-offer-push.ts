/**
 * What we tell a guide about a client, when a person asks for it in the panel: the offer is ready
 * ("Notify guide", FA-M.24), or the trip has new dates ("Notify" after "Change dates", FA-A.38). SERVER-ONLY.
 *
 * Everything is worked out here from the inquiry alone: may it be sent at all (the same rule the panel's
 * button shows), to whom, the text and the address. The text has no client name and no
 * amount: it is read on a locked screen. Every call sends, also about a version the guide was told about.
 *
 * Reaching one device counts as sent and writes one event, with the person as the actor; reaching none
 * writes nothing. Endpoints, names and texts never go into the event or a log line.
 */
import type { DbClient } from '@fa/db/db-client'
import { emitEvent } from '@fa/core/events/emit'
import { DATES_PUSH_EVENT, readGuideNotice } from '@fa/core/inquiries/guide-notice'
import { guideClientPath, OFFER_PUSH_EVENT, readOfferNotice, type OfferNoticeBlock } from '@fa/core/offers/guide-offer'
import { tripDatesText } from '@fa/core/offers/text'
import { vapidConfigFromEnv, warnPushOffOnce, type VapidConfig } from './config'
import { pushSender, sendToDevices } from './deliver'
import type { PushSender } from './sender'
import { listPushSubscriptionsForGuide } from './subscriptions'

const NOTICES = {
  offer: { title: 'Trip details are ready', event: OFFER_PUSH_EVENT, read: readOfferNotice },
  dates: { title: 'Trip dates changed', event: DATES_PUSH_EVENT, read: readGuideNotice },
} as const
export type NoticeSubject = keyof typeof NOTICES

export type GuidePushResult = { status: 'sent' } | { status: 'not_sent' } | { status: 'blocked'; reason: OfferNoticeBlock }

export async function notifyGuide(
  client: DbClient,
  { inquiryId, actorId, about }: { inquiryId: string; actorId: string; about: NoticeSubject },
  deps: { config?: VapidConfig; sender?: PushSender } = {},
): Promise<GuidePushResult> {
  const { title, event, read } = NOTICES[about]
  const { blocked, guide, assignmentNo, dates } = await read(client, inquiryId)
  if (blocked != null || guide == null) return { status: 'blocked', reason: blocked ?? 'client_not_visible' }
  if (about === 'dates' && dates == null) return { status: 'not_sent' }

  const config = deps.config ?? vapidConfigFromEnv()
  if (!config.ok) {
    warnPushOffOnce()
    return { status: 'not_sent' }
  }
  const devices = await listPushSubscriptionsForGuide(client, guide.id)
  // No tag: a second notification must alert again, not quietly take the place of the first.
  const payload = {
    title,
    ...(dates == null ? {} : { body: tripDatesText(dates.start, dates.end) }),
    url: guideClientPath(inquiryId),
  }
  const delivery = await sendToDevices(client, deps.sender ?? pushSender(config), devices, payload, `${about} of inquiry ${inquiryId}`)
  if (delivery.sent === 0) return { status: 'not_sent' }

  const record = () => emitEvent(client, {
    inquiryId, type: event, actor: { kind: 'admin', id: actorId }, source: 'app', channel: 'app',
    payload: { guide_id: guide.id, assignment_no: assignmentNo, ...delivery },
  })
  // It went out: saying "didn't go out" now would make the person send a second one.
  await record().catch(record).catch((error: unknown) => {
    console.error(`[push] ${about} of inquiry ${inquiryId}: sent, but not recorded (${error instanceof Error ? error.name : 'unknown'})`)
  })
  return { status: 'sent' }
}
