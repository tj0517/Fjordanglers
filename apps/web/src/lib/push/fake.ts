/**
 * PUSH_DEV_FAKE — a local stand-in for the push services, for the browser tests (FA-M.24). A switch of
 * its own: a preview may fake the AI and the mail and still send one real push.
 *
 * With the flag set nothing leaves the machine: a push counts as sent, unless the device's address ends
 * in "-fails" (the push service refuses) or "-gone" (the subscription no longer exists).
 *
 * Production refuses to start with the flag set — see assertNoPushFakeInProduction() in src/lib/env.ts.
 *
 * SERVER-ONLY.
 */
import type { PushSender } from './sender'

export const arePushesFaked = (): boolean => process.env.PUSH_DEV_FAKE === '1'

export const fakePushSender: PushSender = {
  async send({ endpoint }) {
    console.info('[push] PUSH_DEV_FAKE=1 — not sent')
    if (endpoint.endsWith('-fails')) return 'failed'
    return endpoint.endsWith('-gone') ? 'gone' : 'sent'
  },
}
