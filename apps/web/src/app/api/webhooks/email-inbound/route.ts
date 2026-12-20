/**
 * Email inbound webhook — Resend Inbound
 *
 * Resend's inbound webhook payload does NOT include the email body by design.
 * After receiving the `email.received` event, we fetch the full email content
 * (html + text) via the Resend Receiving API using the email_id.
 *
 * Setup:
 *  1. Resend dashboard → Inbound → Create email (e.g. leads@fjordanglers.com)
 *  2. Webhook URL: https://www.fjordanglers.com/api/webhooks/email-inbound
 *  3. Copy signing secret → RESEND_INBOUND_SECRET env var
 */

import crypto from 'crypto'
import { z } from 'zod'
import type { Json } from '@fa/db/database.types'
import { env } from '@/lib/env'
import { createServiceClient } from '@fa/db/server'
import { matchInquiryByEmail, matchInquiryByRecipient } from '@/lib/inquiry-matcher'
import { emitEvent } from '@fa/core/events/emit'
import { headerLine } from '@fa/core/channels/email-ids'
import { fetchReceivedEmail, type ReceivedEmail } from '@fa/core/channels/resend-lookup'
import { matchEmailByIds } from '@fa/core/messages/email-thread'
import { applyAnglerMessage } from '@fa/core/inquiries/incoming-message'
import { autoSendReply } from '@fa/core/ai/auto-send'
import { autoSendDeps, channelConfig, funnelDeps } from '@/lib/core-deps'
import { scheduleInquiryAi } from '@/lib/inquiry-ai'

// ─── FA outbound address set ──────────────────────────────────────────────────

/**
 * Returns the set of lower-cased FA-owned email addresses (bare address only).
 * A mail whose `from` is in this set is treated as outbound (tj replied from Zoho).
 * Default: hello@fjordanglers.com + FA_EMAIL; override with FA_OUTBOUND_ADDRESSES.
 */
function getFaOutboundAddresses(): Set<string> {
  const raw = env.FA_OUTBOUND_ADDRESSES
  if (raw) {
    return new Set(
      raw.split(',').map(a => extractEmail(a.trim())).filter(Boolean),
    )
  }
  return new Set([
    'hello@fjordanglers.com',
    extractEmail(env.FA_EMAIL ?? 'contact@fjordanglers.com'),
  ])
}

// ─── Payload schema ───────────────────────────────────────────────────────────
//
// All fields are optional at the schema level so that malformed payloads (e.g.
// missing email_id) still parse and are handled with 200 OK instead of 400,
// preserving the original inbound behaviour. Fields are checked manually below.

const emailDataSchema = z.object({
  email_id:   z.string().optional(),
  from:       z.string().optional(),
  to:         z.array(z.string()).optional(),
  subject:    z.string().optional(),
  text:       z.string().optional(),
  message_id: z.string().optional(),
})

const payloadSchema = z.object({
  type: z.string().optional(),
  data: emailDataSchema.optional(),
})

type ParsedEmailData = z.infer<typeof emailDataSchema>

// ─── POST handler ─────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  const rawBody = await req.text()

  // Verify Resend inbound signature (svix-style)
  if (env.RESEND_INBOUND_SECRET) {
    const svixId        = req.headers.get('svix-id')        ?? ''
    const svixTimestamp = req.headers.get('svix-timestamp') ?? ''
    const svixSignature = req.headers.get('svix-signature') ?? ''

    if (svixId && svixTimestamp && svixSignature) {
      const toSign   = `${svixId}.${svixTimestamp}.${rawBody}`
      const secretKey = Buffer.from(
        env.RESEND_INBOUND_SECRET.replace(/^whsec_/, ''),
        'base64',
      )
      const computed = 'v1,' + crypto
        .createHmac('sha256', secretKey)
        .update(toSign)
        .digest('base64')

      const sigs  = svixSignature.split(' ')
      const valid = sigs.some(s => s === computed)
      if (!valid) {
        console.warn('[email-inbound] Signature verification failed')
        return new Response('Invalid signature', { status: 401 })
      }
    }
  }

  // Parse JSON first — keep the original object for raw_payload storage.
  let rawPayload: unknown
  try {
    rawPayload = JSON.parse(rawBody)
  } catch {
    return new Response('Bad JSON', { status: 400 })
  }

  // Schema validation is lenient (all optional); unknown shape → treat as not email.received
  const parseResult = payloadSchema.safeParse(rawPayload)
  if (!parseResult.success) {
    return new Response('OK', { status: 200 })
  }
  const parsed = parseResult.data

  if (parsed.type !== 'email.received') {
    return new Response('OK', { status: 200 })
  }

  const emailData = parsed.data
  if (!emailData?.email_id) {
    console.warn('[email-inbound] Missing email_id in payload')
    return new Response('OK', { status: 200 })
  }

  const fromRaw    = emailData.from ?? ''
  const fromEmail  = extractEmail(fromRaw)
  const senderName = extractName(fromRaw)
  // A subject is one line, whatever the sender put in it.
  const subject    = headerLine(emailData.subject ?? '')

  if (!fromEmail) {
    console.warn('[email-inbound] Could not parse from address:', fromRaw)
    return new Response('OK', { status: 200 })
  }

  // ── Outbound detection ──────────────────────────────────────────────────────
  // If the sender is a known FA address, this is a copy of a Zoho outbound mail.
  // Match by recipient (to), not by sender.
  if (getFaOutboundAddresses().has(fromEmail)) {
    // emailData.email_id is guaranteed non-null — checked above
    return handleOutbound(emailData as ParsedEmailData & { email_id: string }, subject)
  }

  // ── Inbound path ────────────────────────────────────────────────────────────

  // Filter automated/system senders
  const autoSenders = [
    'noreply', 'no-reply', 'mailer-daemon', 'postmaster',
    'dmarc', 'bounce', 'notifications', 'do-not-reply', 'donotreply',
  ]
  if (autoSenders.some(s => fromEmail.includes(s))) {
    console.log('[email-inbound] Auto-sender filtered:', fromEmail)
    return new Response('OK', { status: 200 })
  }

  // The webhook carries no body: the mail itself — text and the ids it cites — is read from Resend.
  const mail     = await readMail(emailData)
  const bodyText = mail.text

  if (!bodyText) {
    console.log('[email-inbound] Empty body after fetch — skipping:', fromEmail)
    return new Response('OK', { status: 200 })
  }

  const supabase  = createServiceClient()
  // First by the mail it answers: that also finds a reply sent from another address, and tells a
  // guide's reply from a client's. Then, as before, by the sender's address.
  const cited     = await matchEmailByIds(supabase, mail.inReplyTo, mail.references)
  const content   = subject ? `**${subject}**\n\n${bodyText}` : bodyText

  if (cited?.counterpart === 'guide') {
    return handleGuideReply(supabase, { inquiryId: cited.inquiryId, guideId: cited.counterpartId, emailId: emailData.email_id, subject, content, mail })
  }

  const inquiryId = cited?.inquiryId ?? await matchInquiryByEmail(fromEmail)

  if (inquiryId) {
    const receivedAt = new Date().toISOString()
    const { data: newMsg, error } = await supabase.from('messages').insert({
      inquiry_id:  inquiryId,
      direction:   'inbound',
      channel:     'email',
      counterpart: 'angler',
      body:        content,
      subject:     subject || null,
      external_id: emailData.email_id,
      status:      'received',
      drafted_by:  null,
      occurred_at: receivedAt,
      ...threadColumns(mail),
    }).select('id').single()

    if (error) {
      console.error('[email-inbound] messages insert error:', error)
    } else {
      await supabase
        .from('inquiries')
        .update({ last_contact_at: receivedAt })
        .eq('id', inquiryId)

      await emitEvent(supabase, {
        inquiryId,
        type:      'message.received',
        actor:     { kind: 'angler' },
        source:    'webhook',
        channel:   'email',
        messageId: newMsg?.id ?? null,
      })

      console.log(`[email-inbound] Email from ${fromEmail} → inquiry ${inquiryId}`)

      // The phase follows the client's message whether or not the agent is switched on, and
      // before the agent runs, so it reads the new phase.
      try {
        await applyAnglerMessage(supabase, { inquiryId, channel: 'email', source: 'webhook', receivedAt, funnel: funnelDeps })
      } catch (err) {
        console.error('[email-inbound] angler message phase error:', err)
      }

      if (env.AI_AUTO_REPLY_ENABLED) {
        try {
          await autoSendReply({ inquiryId, counterpart: 'angler', channel: 'email' }, autoSendDeps)
        } catch (err) {
          console.error('[email-inbound] Auto-send error:', err)
        }
      }

      // After the reply: the agent decided on the phase as it was, and the pass reads its reply too.
      scheduleInquiryAi(inquiryId)
    }
  } else {
    const { error } = await supabase.from('unmatched_messages').insert({
      source:          'email',
      from_identifier: fromEmail,
      sender_name:     senderName,
      content,
      raw_payload:     rawPayload as Json,
    })

    if (error) {
      console.error('[email-inbound] unmatched_messages insert error:', error)
    } else {
      console.log(`[email-inbound] Unmatched email from ${fromEmail} queued`)
    }
  }

  return new Response('OK', { status: 200 })
}

// ─── handleOutbound ───────────────────────────────────────────────────────────

/**
 * Process an outbound mail that arrived via BCC/rule copy.
 * Matches by recipient (to[]), writes an outbound messages row, emits message.sent.
 * Does NOT touch last_contact_at, autoSendReply, or D2.
 * No unmatched_messages entry — unmatched outbound mail (accountant etc.) is silently dropped.
 */
async function handleOutbound(
  emailData: ParsedEmailData & { email_id: string },
  subject:   string,
): Promise<Response> {
  const toAddresses = (emailData.to ?? [])
    .map(a => extractEmail(a))
    .filter(Boolean)

  const mail     = await readMail(emailData)
  const bodyText = mail.text

  if (!bodyText) {
    console.log('[email-inbound] outbound empty body — skipping:', emailData.email_id)
    return new Response('OK', { status: 200 })
  }

  // A copy of a mail tj sent from his own mailbox. It is ours by the thread it answers; failing
  // that, by who it was written to (the To header — the envelope may name only the forward address).
  const supabase = createServiceClient()
  const cited    = await matchEmailByIds(supabase, mail.inReplyTo, mail.references)
  if (cited?.counterpart === 'guide') {
    console.log('[email-inbound] outbound copy in a guide thread — skipping')
    return new Response('OK', { status: 200 })
  }
  const headerTo  = mail.to.map(a => extractEmail(a)).filter(Boolean)
  const inquiryId = cited?.inquiryId ?? await matchInquiryByRecipient([...new Set([...headerTo, ...toAddresses])])

  if (!inquiryId) {
    console.log('[email-inbound] outbound without matching inquiry — skipping')
    return new Response('OK', { status: 200 })
  }

  const content = subject ? `**${subject}**\n\n${bodyText}` : bodyText

  const { data: newMsg, error } = await supabase
    .from('messages')
    .insert({
      inquiry_id:  inquiryId,
      direction:   'outbound',
      channel:     'email',
      counterpart: 'angler',
      body:        content,
      subject:     subject || null,
      external_id: emailData.email_id,
      status:      'sent',
      drafted_by:  'admin',
      occurred_at: new Date().toISOString(),
      ...threadColumns(mail),
    })
    .select('id')
    .single()

  if (error) {
    // 23505 = unique_violation — duplicate delivery; idempotent, not an error
    if ((error as { code?: string }).code === '23505') {
      console.log('[email-inbound] outbound duplicate delivery — skipping:', emailData.email_id)
      return new Response('OK', { status: 200 })
    }
    console.error('[email-inbound] outbound messages insert error:', error)
    return new Response('OK', { status: 200 })
  }

  await emitEvent(supabase, {
    inquiryId,
    type:      'message.sent',
    actor:     { kind: 'admin' },
    source:    'webhook',
    channel:   'email',
    messageId: newMsg?.id ?? null,
    payload:   { drafted_by: 'admin' },
  })

  scheduleInquiryAi(inquiryId)

  console.log(`[email-inbound] outbound from Zoho → inquiry ${inquiryId}`)
  return new Response('OK', { status: 200 })
}

// ─── handleGuideReply ─────────────────────────────────────────────────────────

/**
 * A guide answered a mail we sent them. It joins the conversation as a guide message: no client
 * phase logic, no AI reply, no AI pass — those belong to the client's side.
 */
async function handleGuideReply(
  supabase: ReturnType<typeof createServiceClient>,
  reply: { inquiryId: string; guideId: string | null; emailId: string; subject: string; content: string; mail: InboundMail },
): Promise<Response> {
  const { data: newMsg, error } = await supabase.from('messages').insert({
    inquiry_id:     reply.inquiryId,
    direction:      'inbound',
    channel:        'email',
    counterpart:    'guide',
    counterpart_id: reply.guideId,
    body:           reply.content,
    subject:        reply.subject || null,
    external_id:    reply.emailId,
    status:         'received',
    drafted_by:     null,
    occurred_at:    new Date().toISOString(),
    ...threadColumns(reply.mail),
  }).select('id').single()

  if (error) {
    if ((error as { code?: string }).code !== '23505') console.error('[email-inbound] guide reply insert error:', error)
    return new Response('OK', { status: 200 })
  }

  await emitEvent(supabase, {
    inquiryId: reply.inquiryId,
    type:      'message.received',
    actor:     { kind: 'guide', id: reply.guideId },
    source:    'webhook',
    channel:   'email',
    messageId: newMsg?.id ?? null,
  })
  console.log(`[email-inbound] guide reply → inquiry ${reply.inquiryId}`)
  return new Response('OK', { status: 200 })
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** A received mail: its text, its own Message-ID and the ids it cites. */
type InboundMail = Pick<ReceivedEmail, 'messageId' | 'inReplyTo' | 'references' | 'to'> & { text: string }

/**
 * Reads the mail from Resend. In dev/fake mode (RESEND_DEV_FAKE=1) the text comes from the payload,
 * so the webhook can be exercised without a real email_id.
 */
async function readMail(emailData: ParsedEmailData & { email_id?: string }): Promise<InboundMail> {
  const none: InboundMail = { text: '', messageId: null, inReplyTo: null, references: [], to: [] }
  if (process.env.RESEND_DEV_FAKE === '1' && typeof emailData.text === 'string') {
    return { ...none, text: emailData.text.trim() }
  }
  if (emailData.email_id == null) return none
  const full = await fetchReceivedEmail(channelConfig.email, emailData.email_id)
  if (full == null) {
    console.warn('[email-inbound] Resend fetch failed')
    return none
  }
  return { ...full, text: full.text?.trim() ?? stripHtml(full.html ?? '').trim() }
}

/** The thread columns of a stored mail. All values were validated when the mail was read. */
function threadColumns(mail: InboundMail) {
  return {
    email_message_id:  mail.messageId,
    email_in_reply_to: mail.inReplyTo,
    email_references:  mail.references,
  }
}


function extractEmail(from: string): string {
  const match = from.match(/<([^>]+)>/)
  if (match) return match[1].trim().toLowerCase()
  return from.trim().toLowerCase()
}

function extractName(from: string): string {
  const match = from.match(/^(.+?)\s*</)
  if (!match) return ''
  return match[1].trim().replace(/^["']|["']$/g, '')
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
