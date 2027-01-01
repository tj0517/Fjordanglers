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
 *  3. Copy signing secret → RESEND_INBOUND_SECRET env var. Without it production refuses every call.
 *
 * A mail that cannot be read, matched or stored is answered with 500, so Resend delivers it again; storing
 * is idempotent.
 * Logs carry ids and outcomes only, never an address, a name or a text.
 */

import { z } from 'zod'
import type { Json } from '@fa/db/database.types'
import { env } from '@/lib/env'
import { createServiceClient } from '@fa/db/server'
import { matchInquiryByEmail, matchInquiryByRecipient } from '@/lib/inquiry-matcher'
import { headerLine } from '@fa/core/channels/email-ids'
import { fetchReceivedEmail, type ReceivedEmail } from '@fa/core/channels/resend-lookup'
import { matchEmailByIds, type EmailMatch } from '@fa/core/messages/email-thread'
import { placeGuideMail, placeInThread, recordMail, recordUnmatchedMail, type MailPlace, type NotPlaced } from '@fa/core/messages/mailbox-mail'
import { noteFollowUp } from '@fa/core/messages/follow-up-mark'
import { applyAnglerMessage } from '@fa/core/inquiries/incoming-message'
import { autoSendReply } from '@fa/core/ai/auto-send'
import { autoSendDeps, channelConfig, funnelDeps } from '@/lib/core-deps'
import { scheduleInquiryAi } from '@/lib/inquiry-ai'
import { isSvixSignatureValid } from '@/lib/svix-signature'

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

  const secret = env.RESEND_INBOUND_SECRET
  const trusted = secret ? isSvixSignatureValid(req.headers, rawBody, secret) : process.env.NODE_ENV !== 'production'
  if (!trusted) {
    console.warn(`[email-inbound] refused: ${secret ? 'signature' : 'no secret set'}`)
    return new Response('Invalid signature', { status: 401 })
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
    console.warn('[email-inbound] Could not parse from address:', emailData.email_id)
    return new Response('OK', { status: 200 })
  }

  // ── Outbound detection ──────────────────────────────────────────────────────
  // If the sender is a known FA address, this is a copy of a Zoho outbound mail.
  // Match by recipient (to), not by sender.
  const own = getFaOutboundAddresses()
  const externalId = emailData.email_id
  if (own.has(fromEmail)) return handleOutbound({ ...emailData, email_id: externalId }, subject, own)

  // ── Inbound path ────────────────────────────────────────────────────────────

  // Filter automated/system senders
  const autoSenders = [
    'noreply', 'no-reply', 'mailer-daemon', 'postmaster',
    'dmarc', 'bounce', 'notifications', 'do-not-reply', 'donotreply',
  ]
  if (autoSenders.some(s => fromEmail.includes(s))) {
    console.log('[email-inbound] Auto-sender filtered:', emailData.email_id)
    return new Response('OK', { status: 200 })
  }

  // The webhook carries no body: the mail itself — text and the ids it cites — is read from Resend.
  const supabase = createServiceClient()
  let mail: InboundMail
  let cited: EmailMatch | null
  let inquiryId: string | null
  try {
    mail = await readMail({ ...emailData, email_id: externalId })
    if (!mail.text) {
      console.log('[email-inbound] a mail without text — skipping:', externalId)
      return new Response('OK', { status: 200 })
    }
    // First by the mail it answers: that also finds a reply sent from another address, and tells a
    // guide's reply from a client's. Then by the sender's address.
    cited     = await matchEmailByIds(supabase, mail.inReplyTo, mail.references)
    inquiryId = cited?.inquiryId ?? await matchInquiryByEmail(fromEmail)
  } catch (err) {
    return notStored(externalId, err)
  }
  const content = subject ? `**${subject}**\n\n${mail.text}` : mail.text

  const stored = { direction: 'inbound' as const, subject, body: content, externalId, ...threadOf(mail) }

  // A guide answered a mail we sent them. It joins the conversation as a guide message: no client phase
  // logic, no AI reply, no AI pass — those belong to the client's side.
  if (cited?.counterpart === 'guide') {
    try {
      const id = await recordMail(supabase, { ...stored, inquiryId: cited.inquiryId, counterpart: 'guide', counterpartId: cited.counterpartId, sentAt: null })
      if (id != null) console.log(`[email-inbound] guide reply → inquiry ${cited.inquiryId}`)
    } catch (err) {
      return notStored(externalId, err)
    }
    return new Response('OK', { status: 200 })
  }

  if (inquiryId == null) {
    try {
      await recordUnmatchedMail(supabase, { from: fromEmail, senderName, content, payload: rawPayload as Json })
    } catch (err) {
      return notStored(externalId, err)
    }
    console.log(`[email-inbound] ${externalId} matches no inquiry — unmatched list`)
    return new Response('OK', { status: 200 })
  }

  const receivedAt = new Date().toISOString()
  try {
    const id = await recordMail(supabase, { ...stored, inquiryId, counterpart: 'angler', sentAt: receivedAt })
    // The same mail again: what follows ran the first time.
    if (id == null) return new Response('OK', { status: 200 })
  } catch (err) {
    return notStored(externalId, err)
  }
  console.log(`[email-inbound] ${externalId} → inquiry ${inquiryId}`)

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
  return new Response('OK', { status: 200 })
}

// ─── handleOutbound ───────────────────────────────────────────────────────────

/**
 * A copy of a mail we sent from our own mailbox (FA-1.49, FA-A.38). Its conversation is the one of the
 * mail it answers, on the side of whoever it was written to; failing that, the client's it was written to;
 * failing that, the one open client of the guide it was written to. When none of these is certain it is
 * stored nowhere: the log has its id and why.
 *
 * It keeps the date it was sent. A mail to a guide starts nothing on the client's side: no AI pass, no
 * phase, no agent, and it does not end the client's silence.
 */
async function handleOutbound(emailData: ParsedEmailData & { email_id: string }, subject: string, own: ReadonlySet<string>): Promise<Response> {
  const externalId = emailData.email_id
  const supabase = createServiceClient()
  let place: MailPlace | NotPlaced
  let stored: string | null
  try {
    const mail = await readMail(emailData)
    if (!mail.text) {
      console.log('[email-inbound] outbound mail without text — skipping:', externalId)
      return new Response('OK', { status: 200 })
    }
    // Who it was written to: its headers first — the envelope may name only the forward address.
    const to = [...new Set([...mail.to, ...mail.cc, ...emailData.to ?? []].map(extractEmail))].filter(a => a !== '' && !own.has(a))
    const thread = await matchEmailByIds(supabase, mail.inReplyTo, mail.references)
    if (thread != null) {
      place = await placeInThread(supabase, thread, to)
    } else {
      const clientInquiry = await matchInquiryByRecipient(to)
      place = clientInquiry != null
        ? { inquiryId: clientInquiry, counterpart: 'angler', counterpartId: null }
        : await placeGuideMail(supabase, to)
    }
    if ('reason' in place) {
      console.log(`[email-inbound] outbound ${externalId} not placed: ${place.reason}`)
      return new Response('OK', { status: 200 })
    }
    stored = await recordMail(supabase, {
      ...place, direction: 'outbound', externalId, subject, sentAt: mail.sentAt, ...threadOf(mail),
      body: subject ? `**${subject}**\n\n${mail.text}` : mail.text,
    })
    if (stored == null) {
      console.log('[email-inbound] outbound duplicate delivery — skipping:', externalId)
      return new Response('OK', { status: 200 })
    }
  } catch (err) {
    return notStored(externalId, err)
  }

  if (place.counterpart === 'angler') {
    await noteFollowUp(supabase, place.inquiryId, m => m.id === stored, { kind: 'system' })
    scheduleInquiryAi(place.inquiryId)
  }
  console.log(`[email-inbound] outbound ${externalId} (${place.counterpart}) → inquiry ${place.inquiryId}`)
  return new Response('OK', { status: 200 })
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Not read, not matched or not stored: Resend sees a failure and delivers the mail again. */
function notStored(emailId: string, err: unknown): Response {
  console.error(`[email-inbound] ${emailId}:`, err instanceof Error ? err.message : 'failed')
  return new Response('Not stored', { status: 500 })
}

/** A received mail: its text, when it was sent, its own Message-ID and the ids it cites. */
type InboundMail = Omit<ReceivedEmail, 'text' | 'html'> & { text: string }

/**
 * Reads the mail from Resend; throws when Resend did not give it. In dev/fake mode (RESEND_DEV_FAKE=1)
 * the text comes from the payload, so the webhook can be exercised without a real email_id.
 */
async function readMail(emailData: ParsedEmailData & { email_id: string }): Promise<InboundMail> {
  if (process.env.RESEND_DEV_FAKE === '1' && typeof emailData.text === 'string') {
    return { text: emailData.text.trim(), messageId: null, inReplyTo: null, references: [], to: [], cc: [], sentAt: null }
  }
  const full = await fetchReceivedEmail(channelConfig.email, emailData.email_id)
  if (full == null) throw new Error('Resend did not return the mail')
  return { ...full, text: full.text?.trim() || stripHtml(full.html ?? '').trim() }
}

/** The thread headers of a stored mail. All values were validated when the mail was read. */
const threadOf = ({ messageId, inReplyTo, references }: InboundMail) => ({ messageId, inReplyTo, references })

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
