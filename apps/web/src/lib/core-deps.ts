/**
 * What apps/web gives the inquiry engine (`@fa/core`): the package reads no environment variable and
 * knows no provider client, it gets them here, as arguments (docs/01-architecture.md §2a).
 *
 * SERVER-ONLY.
 */

import type { ChannelConfig } from '@fa/core/channels/config'
import type { RecordPastPaymentDeps } from '@fa/core/inquiries/history'
import { env } from '@/lib/env'
import { isEmailFaked, logFakeSend } from '@/lib/email-fake'
import { fetchEurRateOn } from '@/lib/fx'

/** For `sendMessage()`. Getters: each value is read when a message is sent, not when this module loads. */
export const channelConfig: ChannelConfig = {
  email: {
    get from()   { return env.FA_FROM_EMAIL },
    get apiKey() { return env.RESEND_API_KEY },
    isFaked:     () => isEmailFaked(),
    logFakeSend: (type, to) => logFakeSend(type, to),
  },
  whatsapp: {
    get phoneNumberId() { return env.WHATSAPP_PHONE_NUMBER_ID },
    get accessToken()   { return env.WHATSAPP_ACCESS_TOKEN },
  },
  instagram: {
    get accessToken() { return env.INSTAGRAM_ACCESS_TOKEN },
  },
}

/** For `recordPastPayment()`. The Stripe client is loaded only when a link has to be deactivated. */
export const pastPaymentDeps: RecordPastPaymentDeps = {
  fetchEurRateOn: (date, toCurrency) => fetchEurRateOn(date, toCurrency),
  async deactivatePaymentLink(linkId) {
    const { stripe } = await import('@/lib/stripe/client')
    await stripe.paymentLinks.update(linkId, { active: false })
  },
}
