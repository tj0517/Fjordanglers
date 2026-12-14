/**
 * FA-S.02 — Twilio's side of the SMS channel, pure: webhook signature, inbound form, STOP words.
 *
 * Signature (https://www.twilio.com/docs/usage/webhooks/webhooks-security): HMAC-SHA1 with the
 * account's auth token over the full webhook URL followed by every POST parameter, sorted by name,
 * as name+value with no separators; base64. Compared in constant time.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'

export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params).sort().reduce((acc, key) => acc + key + params[key], url)
  return createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64')
}

export function validTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string | null,
): boolean {
  if (signature == null || signature === '' || authToken === '') return false
  const expected = Buffer.from(twilioSignature(authToken, url, params))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

export interface TwilioInbound {
  from:       string
  body:       string
  messageSid: string | null
}

/** The fields we use from Twilio's incoming-message POST, or null when it is not one. */
export function parseTwilioInbound(params: Record<string, string>): TwilioInbound | null {
  const from = params.From?.trim() ?? ''
  if (!/^\+[1-9]\d{6,14}$/.test(from)) return null
  return { from, body: params.Body ?? '', messageSid: params.MessageSid?.trim() || null }
}

/**
 * Twilio's standard opt-out words (they stop delivery at the carrier too). A message that is one
 * of them, alone, opts the phone out for good (tj 2026-12-14). START / UNSTOP do not undo it here.
 */
const OPT_OUT_WORDS = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT']

export function optOutKeyword(body: string): string | null {
  const word = body.trim().replace(/[.!\s]+$/, '').toUpperCase()
  return OPT_OUT_WORDS.includes(word) ? word : null
}

/** Twilio's standard help words. Alone in a message, they get HELP_REPLY (tj 2026-12-14). */
const HELP_WORDS = ['HELP', 'INFO']

export function helpKeyword(body: string): string | null {
  const word = body.trim().replace(/[.!?\s]+$/, '').toUpperCase()
  return HELP_WORDS.includes(word) ? word : null
}

/** The fixed answer to HELP (wording from tj 2026-12-14; toll-free verification). */
export const HELP_REPLY = 'FjordAnglers: replies about your fishing trip inquiry. Contact: contact@fjordanglers.com. Reply STOP to opt out.'
