/**
 * SMS channel adapter on Twilio — FA-A.24. Numbers in the USA and Canada only (+1).
 *
 * The +1 rule and the "configured" rule live here, server-side: `send()` refuses any number that is not
 * +1 before it looks at the settings or calls the provider, and the panel only shows what
 * `smsAvailability()` says. Twilio's REST API is called with `fetch` (no SDK).
 *
 * Inbound: `verifyTwilioSignature()` checks `X-Twilio-Signature` against the exact public URL of the
 * webhook, then `parseTwilioInbound()` reads the form fields.
 *
 * SERVER-ONLY. Settings come in as `SmsConfig`; the package reads no env.
 */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { SmsConfig } from './config'
import type { InboundMessage, SendParams, SendResult } from './types'

/** Thrown before anything is sent: the number is not +1, or Twilio has no settings. */
export class SmsRefusedError extends Error {
  constructor(readonly reason: SmsUnavailable) {
    super(SMS_UNAVAILABLE_TEXT[reason])
    this.name = 'SmsRefusedError'
  }
}

export type SmsUnavailable = 'no_phone' | 'not_us_canada' | 'not_configured'

/** One line under the SMS option, for a person. */
export const SMS_UNAVAILABLE_TEXT: Record<SmsUnavailable, string> = {
  no_phone:       'The client has no phone number.',
  not_us_canada:  'SMS goes only to numbers saved with +1 (USA/Canada).',
  not_configured: 'SMS is not set up yet (no Twilio account).',
}

/**
 * The number as `+1XXXXXXXXXX`, or null when it is not a USA/Canada number saved with +1.
 * Spaces, dashes, dots and brackets are formatting; nothing else is guessed (tj 2026-12-21: a number
 * without "+1" — "1 555…" or ten bare digits — is not treated as +1). The area code and the exchange
 * cannot start with 0 or 1 (NANP).
 */
export function usCanadaNumber(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim().replace(/[\s().-]/g, '')
  return /^\+1[2-9]\d{2}[2-9]\d{6}$/.test(s) ? s : null
}

export function smsConfigured(config: SmsConfig): boolean {
  return Boolean(config.accountSid && config.authToken && config.from)
}

/** Whether a card may offer SMS, and why not. The number is judged first, so its reason shows even before Twilio exists. */
export function smsAvailability(phone: string | null | undefined, configured: boolean): { ok: true } | { ok: false; reason: SmsUnavailable } {
  if (!(phone ?? '').trim()) return { ok: false, reason: 'no_phone' }
  if (usCanadaNumber(phone) == null) return { ok: false, reason: 'not_us_canada' }
  if (!configured) return { ok: false, reason: 'not_configured' }
  return { ok: true }
}

/** "•••0001": enough to tell numbers apart in a log, never the whole number. */
export function maskPhone(raw: string | null | undefined): string {
  const digits = (raw ?? '').replace(/\D/g, '')
  return digits.length < 4 ? '•••' : `•••${digits.slice(-4)}`
}

export const smsAdapter = {
  /** Twilio sends a text to any number at any time; only the +1 rule applies. */
  canSendFreeform(_lastInboundAt: Date | null): boolean {
    return true
  },

  async send(params: SendParams, config: SmsConfig): Promise<SendResult> {
    const to = usCanadaNumber(params.to)
    if (to == null) throw new SmsRefusedError('not_us_canada')
    if (!smsConfigured(config)) throw new SmsRefusedError('not_configured')
    const body = params.body.trim()
    if (body === '') throw new Error('[sms-adapter] empty text')

    if (config.isFaked()) {
      config.logFakeSend('sms', maskPhone(to))
      return { externalId: `SM${randomBytes(16).toString('hex')}`, threadKey: to }
    }

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid ?? '')}/Messages.json`,
      {
        method:  'POST',
        headers: {
          Authorization:  `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body:  new URLSearchParams({ To: to, From: config.from ?? '', Body: body }).toString(),
        cache: 'no-store',
      },
    )
    if (!response.ok) {
      // Twilio's error names a code and a message; the number it may echo stays out of the log.
      const answer = await response.json().catch(() => null) as { code?: number; message?: string } | null
      throw new Error(`[sms-adapter] Twilio HTTP ${response.status}${answer?.code != null ? ` (code ${answer.code})` : ''}`)
    }
    const result = await response.json() as { sid?: string }
    return { externalId: result.sid ?? null, threadKey: to }
  },
}

/**
 * Twilio's webhook signature: base64 HMAC-SHA1, keyed with the auth token, of the full URL followed by
 * every POST field name and value, sorted by name. `url` must be the exact address set in the Twilio
 * console. False for anything missing or malformed; compared in constant time.
 */
export function verifyTwilioSignature(
  url: string,
  fields: Readonly<Record<string, string>>,
  signature: string | null | undefined,
  authToken: string | undefined,
): boolean {
  if (!authToken || !signature) return false
  const data = url + Object.keys(fields).sort().map(k => k + fields[k]).join('')
  const expected = Buffer.from(createHmac('sha1', authToken).update(data, 'utf8').digest('base64'))
  const given = Buffer.from(signature)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/** The SMS in a Twilio webhook, or null when it is not one (no sid, no sender). */
export function parseTwilioInbound(fields: Readonly<Record<string, string>>): InboundMessage | null {
  const sid = fields.MessageSid ?? fields.SmsSid
  const from = fields.From
  if (!sid || !/^(SM|MM)[0-9a-f]{32}$/.test(sid) || !from) return null
  const media = Number(fields.NumMedia ?? '0')
  const text = (fields.Body ?? '').trim()
  return {
    from,
    body:       text !== '' ? text : media > 0 ? '[Picture or file received by SMS — not shown here]' : '',
    externalId: sid,
    occurredAt: new Date(),
    media:      null,
    threadKey:  from,
  }
}
