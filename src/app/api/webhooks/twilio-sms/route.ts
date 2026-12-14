/**
 * POST /api/webhooks/twilio-sms — Twilio's incoming-message webhook (FA-S.02).
 *
 * 1. The request must carry a valid `X-Twilio-Signature` for TWILIO_WEBHOOK_URL (or
 *    NEXT_PUBLIC_APP_URL + this path) and TWILIO_AUTH_TOKEN. Anything else → 403, nothing stored.
 * 2. STOP / UNSUBSCRIBE (Twilio's opt-out words) → the phone is opted out for good
 *    (record_sms_opt_out + closer.sms_opted_out). Twilio itself answers the STOP on a toll-free number.
 * 3. A number that matches an open inquiry → messages row + message.received + closer.sms_received
 *    (one transaction), then the Closer's next turn runs after the response — or, when the bot
 *    will not answer, tj gets an e-mail (src/lib/closer-sms/notify.ts).
 *    No match → unmatched_messages (source 'sms') for a person.
 *
 * 2b. HELP / INFO → the fixed HELP_REPLY as TwiML, to anyone (opted out or not, known or not);
 *    not stored, the bot does not run.
 *
 * Otherwise the answer is an empty TwiML <Response/>: the bot's reply goes out through the API,
 * never as TwiML, so every SMS it sends passes the same filter and is stored the same way.
 */

import { after } from 'next/server'
import { env } from '@/lib/env'
import { matchInboundPhone } from '@/lib/inquiry-matcher'
import { createServiceClient } from '@/lib/supabase/server'
import { recordUnmatchedSms } from '@/lib/supabase/queries'
import { closerOnInboundMessage } from '@/lib/closer-runtime'
import { maskRecipient } from '@/lib/channels/console'
import { recordSmsInbound, recordSmsOptOut } from '@/lib/closer-sms/store'
import { HELP_REPLY, helpKeyword, optOutKeyword, parseTwilioInbound, validTwilioSignature } from '@/lib/closer-sms/twilio'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// The Closer's turn runs in after(): CLOSER_SETTLE_SECONDS wait + the model + Twilio.
export const maxDuration = 60

const PATH = '/api/webhooks/twilio-sms'

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function twiml(message?: string): Response {
  const inner = message != null ? `<Message>${xmlEscape(message)}</Message>` : ''
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, {
    status: 200, headers: { 'Content-Type': 'text/xml' },
  })
}

/** The URL Twilio signed: exactly what is pasted into the Twilio console. */
function webhookUrl(): string {
  return env.TWILIO_WEBHOOK_URL ?? `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}${PATH}`
}

export async function POST(req: Request): Promise<Response> {
  const token = env.TWILIO_AUTH_TOKEN
  if (token == null) {
    console.error('[twilio-sms] TWILIO_AUTH_TOKEN is not set — request refused')
    return new Response('Forbidden', { status: 403 })
  }

  const form = await req.formData().catch(() => null)
  if (form == null) return new Response('Bad Request', { status: 400 })
  const params: Record<string, string> = {}
  for (const [key, value] of form.entries()) if (typeof value === 'string') params[key] = value

  if (!validTwilioSignature(token, webhookUrl(), params, req.headers.get('x-twilio-signature'))) {
    console.warn('[twilio-sms] invalid signature — request refused, nothing stored')
    return new Response('Forbidden', { status: 403 })
  }

  const msg = parseTwilioInbound(params)
  if (msg == null) return twiml()

  const help = helpKeyword(msg.body)
  if (help != null) {
    console.log(`[twilio-sms] ${maskRecipient(msg.from)} asked for ${help}`)
    return twiml(HELP_REPLY)
  }

  const db = createServiceClient()
  const angler = (await matchInboundPhone(msg.from)).find(c => c.counterpart === 'angler') ?? null

  const keyword = optOutKeyword(msg.body)
  if (keyword != null) {
    await recordSmsOptOut(db, { phone: msg.from, keyword, inquiryId: angler?.inquiryId ?? null })
    console.log(`[twilio-sms] ${maskRecipient(msg.from)} opted out (${keyword})`)
    return twiml()
  }

  if (angler == null) {
    await recordUnmatchedSms(db, { from: msg.from, body: msg.body, messageSid: msg.messageSid })
    console.log(`[twilio-sms] ${maskRecipient(msg.from)} queued as unmatched`)
    return twiml()
  }

  const receivedAt = new Date()
  await recordSmsInbound(db, { inquiryId: angler.inquiryId, body: msg.body, externalId: msg.messageSid, occurredAt: receivedAt })
  const inquiryId = angler.inquiryId
  after(async () => {
    try {
      await closerOnInboundMessage(inquiryId, { receivedAt })
    } catch (err) {
      console.error('[twilio-sms] Closer error:', err)
    }
  })
  return twiml()
}
