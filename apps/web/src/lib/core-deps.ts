/**
 * What apps/web gives the inquiry engine (`@fa/core`): the package reads no environment variable and
 * holds no provider client, it gets them here, as arguments (docs/01-architecture.md §2a).
 *
 * SERVER-ONLY.
 */

import type Stripe from 'stripe'
import type { AiConfig } from '@fa/core/ai/config'
import type { AutoSendDeps } from '@fa/core/ai/auto-send'
import type { ChannelConfig } from '@fa/core/channels/config'
import type { AiPassDeps } from '@fa/core/inquiries/ai-pass'
import type { FunnelDeps } from '@fa/core/inquiries/funnel-facts'
import type { RecordPastPaymentDeps } from '@fa/core/inquiries/history'
import { fetchEurRateOn } from '@fa/core/eur-rate'
import { createStripeClient } from '@fa/core/stripe/client'
import { areProvidersFaked, fakeStripe } from './provider-fake'
import { deactivateDepositLink, type DepositLinkDeps } from '@fa/core/stripe/deposit-link'
import { env } from '@/lib/env'
import { isEmailFaked, logFakeSend } from '@/lib/email-fake'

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
  sms: {
    get accountSid() { return env.TWILIO_ACCOUNT_SID },
    get authToken()  { return env.TWILIO_AUTH_TOKEN },
    get from()       { return env.TWILIO_SMS_FROM },
    // PROVIDERS_DEV_FAKE: a local SMS is logged, never sent (production refuses to start with it).
    isFaked:     () => areProvidersFaked(),
    logFakeSend: (type, to) => console.info(`[sms] PROVIDERS_DEV_FAKE=1 — not sent: ${type} to ${to}`),
  },
}

let stripeClient: Stripe | undefined

/**
 * The site's one Stripe client, also for the webhook routes and the Connect status check. Created on
 * first use, not when this module loads: the inquiry form and the inbound e-mail import this file too
 * and must not depend on Stripe. With PROVIDERS_DEV_FAKE=1 it is the local fake (FA-A.26).
 */
export const stripe = new Proxy({} as Stripe, {
  get: (_target, key) => Reflect.get(stripeClient ??= areProvidersFaked() ? fakeStripe() : createStripeClient(env.STRIPE_SECRET_KEY), key),
})

/** For everything in `@fa/core/ai`. Read at call time, like the channel settings. */
export const aiConfig: AiConfig = {
  get anthropicApiKey()  { return env.ANTHROPIC_API_KEY },
  get autoSendDailyCap() { return env.AI_AUTO_SEND_DAILY_CAP },
}

/** For `autoSendReply()`. */
export const autoSendDeps: AutoSendDeps = { ai: aiConfig, channels: channelConfig }

/** For every phase change (`transition()` and what calls it): the funnel facts of its event (FA-A.21). */
export const funnelDeps: FunnelDeps = {
  get readAiFacts() { return env.AI_PHASE_ENABLED },
  fetchEurRateOn,
}

/** For the AI pass over an inquiry. Started only through lib/inquiry-ai.ts and its cron, which check the switch. */
export const aiPassDeps: AiPassDeps = {
  get anthropicApiKey() { return env.ANTHROPIC_API_KEY },
  funnel: funnelDeps,
}

/** For `createDepositLink()` and `updateDepositLinkDetails()`. */
export const depositLinkDeps: DepositLinkDeps = {
  stripe,
  get siteUrl() { return env.NEXT_PUBLIC_APP_URL },
  ai: aiConfig,
  funnel: funnelDeps,
}

/** For `recordPastPayment()`. */
export const pastPaymentDeps: RecordPastPaymentDeps = {
  fetchEurRateOn,
  deactivatePaymentLink: linkId => deactivateDepositLink(stripe, linkId),
}
