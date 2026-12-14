/**
 * SMS channel — FA-S.02 (tj 2026-12-14): Twilio, from the US toll-free number.
 *
 * `send` posts one message to Twilio's Messages API (plain fetch, no SDK) and returns its SID.
 * It refuses any number that is not a valid US or Canadian number: every other country stays on
 * e-mail. The account SID and auth token come from env only and never appear in a log or an error
 * (an error carries Twilio's status and error code, the recipient masked to its last 3 digits).
 *
 * Inbound SMS arrive at /api/webhooks/twilio-sms; `parseInbound` reads Twilio's form fields.
 */

import { smsRecipient } from '@/lib/closer/rules'
import { parseTwilioInbound } from '@/lib/closer-sms/twilio'
import { maskRecipient } from './console'
import type { ChannelAdapter, InboundMessage, SendParams, SendResult } from './types'

export interface TwilioConfig {
  accountSid: string
  authToken:  string
  /** The toll-free number, E.164. */
  from:       string
  /** Injected in tests; the global fetch otherwise. */
  fetchImpl?: typeof fetch
}

export class SmsSendError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SmsSendError'
  }
}

export function twilioSmsAdapter(config: TwilioConfig): ChannelAdapter {
  const doFetch = config.fetchImpl ?? fetch
  return {
    canSendFreeform(): boolean {
      return true
    },

    async send(params: SendParams): Promise<SendResult> {
      const to = smsRecipient(params.to)
      if (to == null) throw new SmsSendError(`[sms] ${maskRecipient(params.to)} is not a US/Canadian number — not sent`)

      const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`
      const response = await doFetch(url, {
        method:  'POST',
        headers: {
          Authorization:  `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body:  new URLSearchParams({ To: to, From: config.from, Body: params.body }).toString(),
        cache: 'no-store',
      })

      const json = await response.json().catch(() => null) as { sid?: string; code?: number; message?: string } | null
      if (!response.ok || json?.sid == null) {
        throw new SmsSendError(`[sms] Twilio HTTP ${response.status}${json?.code != null ? ` code ${json.code}` : ''} — not sent to ${maskRecipient(to)}`)
      }
      return { externalId: json.sid, threadKey: to }
    },

    parseInbound(raw: Record<string, unknown>): InboundMessage | null {
      const params = Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string'))
      const msg = parseTwilioInbound(params)
      if (msg == null) return null
      return { from: msg.from, body: msg.body, externalId: msg.messageSid, occurredAt: new Date(), media: null, threadKey: msg.from }
    },
  }
}
