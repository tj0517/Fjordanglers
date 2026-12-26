/** One push to every device of a guide (FA-M.12, FA-M.24). SERVER-ONLY. */
import type { DbClient } from '@fa/db/db-client'
import { webPushSender, type PushSender, type VapidKeys } from './sender'
import { arePushesFaked, fakePushSender } from './fake'
import { removeGonePushSubscriptions, type StoredPushSubscription } from './subscriptions'

/** The real push services, or the local stand-in while PUSH_DEV_FAKE is set. */
export const pushSender = (config: VapidKeys): PushSender => (arePushesFaked() ? fakePushSender : webPushSender(config))

/** `failed` counts the gone ones too; `removed` is how many of those were deleted. */
export interface Delivery { sent: number; failed: number; removed: number }

/**
 * Sends in parallel, each bounded by the sender's timeout, then deletes the subscriptions the push
 * service says are gone (404/410). `what` names the push in a log line: an id, never a text or an address.
 */
export async function sendToDevices(
  client: DbClient, sender: PushSender, devices: readonly StoredPushSubscription[], payload: object, what: string,
): Promise<Delivery> {
  const text = JSON.stringify(payload)
  const outcomes = await Promise.all(devices.map(device => sender.send(device, text).catch(() => 'failed' as const)))
  const sent = outcomes.filter(o => o === 'sent').length
  const goneIds = devices.filter((_, i) => outcomes[i] === 'gone').map(device => device.id)
  let removed = 0
  try {
    removed = await removeGonePushSubscriptions(client, goneIds)
  } catch {
    console.error(`[push] ${what}: could not remove ${goneIds.length} gone subscription(s)`)
  }
  return { sent, failed: outcomes.length - sent, removed }
}
