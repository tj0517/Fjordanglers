/**
 * Twilio SMS webhook — FA-A.24. A client's (or a guide's) SMS reaches the inquiry card's thread.
 *
 * 1. The signature: `X-Twilio-Signature` over the exact public URL (TWILIO_SMS_WEBHOOK_URL, default
 *    NEXT_PUBLIC_APP_URL + /api/webhooks/sms) and the form fields, with TWILIO_AUTH_TOKEN. No token, no
 *    signature or a wrong one → 403 and nothing is read further or stored.
 * 2. The sender is matched as WhatsApp's is (lib/inquiry-matcher). One inquiry: the message and
 *    message.received in one transaction (record_inbound_sms). None or several: the unmatched list
 *    (tj 2026-12-21). The same Twilio message id twice is stored once.
 * 3. Answers 200 with an empty TwiML reply (no auto-answer to the client). Errors say nothing internal.
 *
 * Setup (tj): Twilio console → Phone Numbers → the number → Messaging → "A message comes in" → Webhook,
 * HTTP POST, the URL above. Numbers in logs are masked.
 */
import { createServiceClient } from '@fa/db/server'
import { maskPhone, parseTwilioInbound, verifyTwilioSignature } from '@fa/core/channels/sms'
import { applyAnglerMessage } from '@fa/core/inquiries/incoming-message'
import { recordInboundSms } from '@fa/core/messages/inbound-sms'
import { env } from '@/lib/env'
import { funnelDeps } from '@/lib/core-deps'
import { matchInboundPhone } from '@/lib/inquiry-matcher'
import { scheduleInquiryAi } from '@/lib/inquiry-ai'

export const dynamic = 'force-dynamic'

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>'
const twiml = () => new Response(EMPTY_TWIML, { status: 200, headers: { 'Content-Type': 'text/xml' } })
const refuse = (status: number, text: string) => new Response(text, { status, headers: { 'Content-Type': 'text/plain' } })

function webhookUrl(): string {
  return env.TWILIO_SMS_WEBHOOK_URL ?? new URL('/api/webhooks/sms', env.NEXT_PUBLIC_APP_URL).toString()
}

export async function POST(req: Request): Promise<Response> {
  const raw = await req.text()
  const fields = Object.fromEntries(new URLSearchParams(raw))

  if (!verifyTwilioSignature(webhookUrl(), fields, req.headers.get('x-twilio-signature'), env.TWILIO_AUTH_TOKEN)) {
    console.warn('[sms-webhook] signature missing or wrong — rejected')
    return refuse(403, 'Forbidden')
  }

  const sms = parseTwilioInbound(fields)
  if (sms == null) return twiml()   // a status callback or something that is not an SMS

  try {
    const db = createServiceClient()
    const result = await recordInboundSms(db, sms, await matchInboundPhone(sms.from))
    if (result.kind === 'stored') {
      if (result.counterpart === 'angler') {
        try {
          await applyAnglerMessage(db, {
            inquiryId: result.inquiryId, channel: 'sms', source: 'webhook', receivedAt: sms.occurredAt.toISOString(), funnel: funnelDeps,
          })
        } catch (err) {
          console.error('[sms-webhook] angler message phase error:', err instanceof Error ? err.message : 'unknown error')
        }
      }
      scheduleInquiryAi(result.inquiryId)
      console.log(`[sms-webhook] ${result.counterpart} ${maskPhone(sms.from)} → inquiry ${result.inquiryId}`)
    } else {
      console.log(`[sms-webhook] ${maskPhone(sms.from)}: ${result.kind === 'unmatched' ? `unmatched (${result.candidates} candidates)` : 'already stored'}`)
    }
    return twiml()
  } catch (err) {
    console.error('[sms-webhook] not stored:', err instanceof Error ? err.message : 'unknown error')
    // Twilio retries on an error; the id keeps a retry from storing twice.
    return refuse(500, 'Error')
  }
}
