/**
 * Email utility — Resend integration.
 *
 * All transactional emails go through this module.
 * Import typed send functions rather than calling Resend directly.
 *
 * SERVER-ONLY. Import only in:
 *   - Server Actions (src/actions/*)
 *   - Route Handlers (src/app/api/*)
 */

import { randomUUID } from 'node:crypto'
import { createElement } from 'react'
import { render } from '@react-email/components'
import { env } from '@/lib/env'
import { isEmailFaked, logFakeSend } from '@/lib/email-fake'
import { createServiceClient } from '@fa/db/server'
import { getEmailTemplateTexts } from '@fa/db/email-templates'
import { PANEL_URL } from '@fa/db/shared/site'
import { DEFAULT_EMAIL_TEMPLATES, type EmailTemplateKey, type EmailTemplateTexts } from '@fa/db/shared/email-templates/templates'
import { replyHeaders, replySubject } from '@fa/core/channels/email-ids'
import { fetchSentMessageId } from '@fa/core/channels/resend-lookup'
import { recordAutomaticEmail } from '@fa/core/messages/automatic'
import { loadEmailThread, NO_THREAD, type EmailThread } from '@fa/core/messages/email-thread'
import { offerCardPath } from '@fa/core/offers/request-text'
import { channelConfig } from '@/lib/core-deps'
import { PASSWORD_RESET_SUBJECT, PasswordResetEmail, passwordResetText } from '@/emails/password-reset'
import { NewsletterConfirmEmail, newsletterConfirmText, type NewsletterConfirmEmailProps } from '@/emails/newsletter-confirm'
// FA inquiry flow emails
import { InquiryReceivedFaEmail, inquiryReceivedFaSubject, inquiryReceivedFaText } from '@/emails/inquiry-received-fa'
import { InquiryReceivedAnglerEmail, inquiryReceivedAnglerSubject, inquiryReceivedAnglerText } from '@/emails/inquiry-received-angler'
import { DepositLinkAnglerEmail, depositLinkAnglerSubject, depositLinkAnglerText } from '@/emails/deposit-link-angler'
import { DepositConfirmedAnglerEmail, depositConfirmedAnglerSubject, depositConfirmedAnglerText } from '@/emails/deposit-confirmed-angler'
import { DepositConfirmedFaEmail, depositConfirmedFaSubject, depositConfirmedFaText } from '@/emails/deposit-confirmed-fa'
import { OfferRequestedFaEmail, offerRequestedFaSubject, offerRequestedFaText, type OfferRequestedFaEmailProps } from '@/emails/offer-requested-fa'
import { BookingConfirmedGuideEmail, bookingConfirmedGuideSubject, bookingConfirmedGuideText } from '@/emails/booking-confirmed-guide'
import type { PasswordResetEmailProps } from '@/emails/password-reset'
import type { InquiryReceivedFaEmailProps } from '@/emails/inquiry-received-fa'
import type { InquiryReceivedAnglerEmailProps } from '@/emails/inquiry-received-angler'
import type { DepositLinkAnglerEmailProps } from '@/emails/deposit-link-angler'
import type { DepositConfirmedAnglerEmailProps } from '@/emails/deposit-confirmed-angler'
import type { DepositConfirmedFaEmailProps } from '@/emails/deposit-confirmed-fa'
import type { BookingConfirmedGuideEmailProps } from '@/emails/booking-confirmed-guide'

const FROM = env.FA_FROM_EMAIL

// ─── Core send helper ─────────────────────────────────────────────────────────

/** What Resend knows a sent mail by. Null in fake mode, where nothing is sent. */
interface SentEmail {
  externalId: string | null
}

async function sendEmail({
  to,
  subject,
  react,
  text,
  headers,
}: {
  to: string
  subject: string
  react: React.ReactElement
  /** The plain-text part: every mail carries one. */
  text: string
  /** Thread headers (In-Reply-To, References). Values must be one line each. */
  headers?: Record<string, string>
}): Promise<SentEmail> {
  if (isEmailFaked()) {
    logFakeSend(typeof react.type === 'function' ? react.type.name : 'unknown', to)
    return { externalId: null }
  }

  const html = await render(react)

  const body: Record<string, unknown> = { from: FROM, to, subject, html, text }
  if (headers != null && Object.keys(headers).length > 0) body.headers = headers

  // One key for every attempt of this logical send: if an attempt reached Resend but the
  // answer was lost, the retry is recognised as the same email and not delivered twice.
  const idempotencyKey = randomUUID()

  for (let attempt = 1; ; attempt++) {
    const isLast = attempt >= RESEND_MAX_ATTEMPTS

    let response: Response
    try {
      // Call Resend REST API directly — bypasses the SDK's internal fetch which can
      // fail silently in Next.js environments where the global fetch is patched with
      // caching logic. Using cache: 'no-store' ensures every send is a fresh request.
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(body),
        cache: 'no-store',
      })
    } catch (err) {
      if (isLast || !isTransientNetworkError(err)) throw err
      console.warn(`[email] Resend attempt ${attempt} failed (network), retrying:`, describeNetworkError(err))
      await sleep(RESEND_RETRY_DELAYS_MS[attempt - 1] ?? 0)
      continue
    }

    if (response.ok) {
      const sent: unknown = await response.json().catch(() => null)
      const id = typeof sent === 'object' && sent != null && 'id' in sent && typeof sent.id === 'string' ? sent.id : null
      return { externalId: id }
    }

    const bodyText = await response.text().catch(() => '(no body)')
    const retriable = response.status === 429 || response.status >= 500
    if (isLast || !retriable) {
      throw new Error(`[email] Resend HTTP ${response.status}: ${bodyText}`)
    }
    console.warn(`[email] Resend attempt ${attempt} failed (HTTP ${response.status}), retrying`)
    await sleep(RESEND_RETRY_DELAYS_MS[attempt - 1] ?? 0)
  }
}

// ─── Retry policy (FA-M.15) ───────────────────────────────────────────────────

/**
 * Prod 2026-11-27: `TypeError: fetch failed` / ECONNRESET before the TLS handshake with
 * api.resend.com. Such a failure is retried; a 4xx other than 429 is our mistake and is not.
 */
const RESEND_MAX_ATTEMPTS = 3
/** Wait before attempt 2 and attempt 3. Short: these sends run inside a request. */
const RESEND_RETRY_DELAYS_MS = [250, 750]

const TRANSIENT_NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
])

function errorCode(err: unknown): string | undefined {
  if (typeof err !== 'object' || err == null || !('code' in err)) return undefined
  return typeof err.code === 'string' ? err.code : undefined
}

/** undici throws `TypeError('fetch failed')` with the socket error as `cause`. */
function isTransientNetworkError(err: unknown): boolean {
  if (err instanceof TypeError && err.message === 'fetch failed') return true
  const code = errorCode(err) ?? (err instanceof Error ? errorCode(err.cause) : undefined)
  return code != null && TRANSIENT_NETWORK_CODES.has(code)
}

function describeNetworkError(err: unknown): string {
  const cause = err instanceof Error ? err.cause : undefined
  return [err instanceof Error ? err.message : String(err), errorCode(err) ?? errorCode(cause)]
    .filter(Boolean)
    .join(' / ')
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// ─── Texts of the client mails ────────────────────────────────────────────────

/**
 * The texts a client mail goes out with: the ones saved in the panel (`email_templates`), or the
 * copy in code when there is no usable row or the read fails. A mail always goes out.
 */
export async function emailTextsFor(key: EmailTemplateKey): Promise<EmailTemplateTexts> {
  const fallback = DEFAULT_EMAIL_TEMPLATES[key]
  try {
    const stored = await getEmailTemplateTexts(key)
    if (stored != null) {
      // Which blocks a mail has is fixed in code: a row written past the panel can neither drop
      // the steps or the button of a mail nor give them to one without.
      return {
        ...stored,
        steps:    fallback.steps == null ? null : stored.steps ?? fallback.steps,
        ctaLabel: fallback.ctaLabel == null ? null : stored.ctaLabel?.trim() || fallback.ctaLabel,
      }
    }
    console.error(`[email] no usable email_templates row for ${key} — sending with the default texts`)
  } catch (err) {
    console.error(`[email] email_templates could not be read for ${key} — sending with the default texts:`, err instanceof Error ? err.message : err)
  }
  return fallback
}

// ─── Automatic mails in the client's thread ───────────────────────────────────

/**
 * Sends an automatic mail into the client's thread of an inquiry and stores it with the
 * conversation, marked automatic. The first mail names the thread with its own subject; a later
 * one is "Re: " + the thread's subject and answers the last mail of the thread.
 *
 * The mail comes first: if the thread cannot be read it goes out as a mail of its own, and if it
 * cannot be stored afterwards that is logged. A mail that failed throws and is never stored.
 */
async function sendIntoClientThread(mail: {
  template: EmailTemplateKey
  inquiryId: string
  to: string
  subject: string
  react: React.ReactElement
  text: string
}): Promise<void> {
  const db = createServiceClient()
  let thread: EmailThread = NO_THREAD
  try {
    thread = await loadEmailThread(db, { inquiryId: mail.inquiryId, counterpart: 'angler' }, channelConfig.email)
  } catch (err) {
    console.error('[email] the thread could not be read — sending outside it:', err instanceof Error ? err.message : err)
  }
  const subject = thread.subject != null ? replySubject(thread.subject) : mail.subject

  const sent = await sendEmail({
    to: mail.to,
    subject,
    react: mail.react,
    text: mail.text,
    headers: replyHeaders(thread.inReplyTo, thread.references),
  })

  try {
    const messageId = sent.externalId != null
      ? await fetchSentMessageId(channelConfig.email, sent.externalId, { attempts: 2 })
      : `<fake-${randomUUID()}@dev.fjordanglers.com>`
    await recordAutomaticEmail(db, {
      inquiryId: mail.inquiryId,
      template: mail.template,
      subject,
      body: mail.text,
      externalId: sent.externalId,
      messageId,
      thread,
    })
  } catch (err) {
    console.error('[email] the mail went out but could not be stored with the conversation:', err instanceof Error ? err.message : err)
  }
}

// ─── Typed send functions ─────────────────────────────────────────────────────

/**
 * Sent to the user when they request a password reset.
 * resetUrl must be generated via supabase.auth.admin.generateLink({ type: 'recovery' }).
 */
/**
 * "Send test to me" from the panel's Emails section: one rendered mail to one panel person. The
 * caller (the email-preview route) has resolved the address from that person's account.
 */
export async function sendTestEmail(to: string, mail: { subject: string; react: React.ReactElement; text: string }): Promise<void> {
  await sendEmail({ to, subject: `[Test] ${mail.subject}`, react: mail.react, text: mail.text })
}

export async function sendPasswordResetEmail(
  props: { to: string } & PasswordResetEmailProps,
): Promise<void> {
  const { to, ...templateProps } = props
  await sendEmail({
    to,
    subject: PASSWORD_RESET_SUBJECT,
    react: createElement(PasswordResetEmail, templateProps),
    text: passwordResetText(templateProps),
  })
}

/** Sent to a person who signed up on /2027: the address counts only after the link in it (FA-7.20). */
export async function sendNewsletterConfirmEmail(props: { to: string } & NewsletterConfirmEmailProps): Promise<void> {
  const { to, ...templateProps } = props
  await sendEmail({
    to,
    subject: templateProps.texts.mailSubject,
    react: createElement(NewsletterConfirmEmail, templateProps),
    text: newsletterConfirmText(templateProps),
  })
}

// ─── FA Inquiry Flow emails ───────────────────────────────────────────────────

/** Sent to FA when a new inquiry is submitted via POST /api/inquiries. */
export async function sendInquiryReceivedFaEmail(
  props: { to: string } & InquiryReceivedFaEmailProps,
): Promise<void> {
  const { to, ...templateProps } = props
  await sendEmail({
    to,
    subject: inquiryReceivedFaSubject(templateProps),
    react:   createElement(InquiryReceivedFaEmail, templateProps),
    text:    inquiryReceivedFaText(templateProps),
  })
}

/** Sent to the person of the team who is to prepare an offer (FA-A.42). */
export async function sendOfferRequestedFaEmail(
  { to, inquiryId, ...order }: { to: string; inquiryId: string } & Omit<OfferRequestedFaEmailProps, 'cardUrl' | 'assetBase'>,
): Promise<void> {
  const props = { ...order, cardUrl: `${PANEL_URL}${offerCardPath(inquiryId)}` }
  await sendEmail({
    to,
    subject: offerRequestedFaSubject(props),
    react:   createElement(OfferRequestedFaEmail, props),
    text:    offerRequestedFaText(props),
  })
}

/** Sent to the angler confirming their inquiry was received. */
export async function sendInquiryReceivedAnglerEmail(
  props: { to: string } & Omit<InquiryReceivedAnglerEmailProps, 'texts' | 'assetBase'>,
): Promise<void> {
  const { to, ...data } = props
  const templateProps = { ...data, texts: await emailTextsFor('inquiry_received_angler') }
  await sendIntoClientThread({
    template: 'inquiry_received_angler',
    inquiryId: data.inquiryId,
    to,
    subject: inquiryReceivedAnglerSubject(templateProps),
    react:   createElement(InquiryReceivedAnglerEmail, templateProps),
    text:    inquiryReceivedAnglerText(templateProps),
  })
}

/**
 * Sent to the angler when FA sends a deposit link. In a running conversation its subject is
 * "Re: " + the thread's subject; its own subject is used only when it is the first mail.
 */
export async function sendDepositLinkAnglerEmail(
  props: { to: string } & Omit<DepositLinkAnglerEmailProps, 'texts' | 'assetBase'>,
): Promise<void> {
  const { to, ...data } = props
  const templateProps = { ...data, texts: await emailTextsFor('deposit_link_angler') }
  await sendIntoClientThread({
    template: 'deposit_link_angler',
    inquiryId: data.inquiryId,
    to,
    subject: depositLinkAnglerSubject(templateProps),
    react:   createElement(DepositLinkAnglerEmail, templateProps),
    text:    depositLinkAnglerText(templateProps),
  })
}

/**
 * Sent to the angler when their deposit is confirmed (webhook fires) — switched off today
 * (POST_DEPOSIT_PARTY_EMAILS_ENABLED). A mail of its own: not in the thread, not stored.
 */
export async function sendDepositConfirmedAnglerEmail(
  props: { to: string } & Omit<DepositConfirmedAnglerEmailProps, 'texts' | 'assetBase'>,
): Promise<void> {
  const { to, ...data } = props
  const templateProps = { ...data, texts: await emailTextsFor('deposit_confirmed_angler') }
  await sendEmail({
    to,
    subject: depositConfirmedAnglerSubject(templateProps),
    react:   createElement(DepositConfirmedAnglerEmail, templateProps),
    text:    depositConfirmedAnglerText(templateProps),
  })
}

/** Sent to FA when a deposit is confirmed (webhook fires). */
export async function sendDepositConfirmedFaEmail(
  props: { to: string } & Omit<DepositConfirmedFaEmailProps, 'adminUrl' | 'assetBase'>,
): Promise<void> {
  const { to, ...data } = props
  const templateProps = { ...data, adminUrl: `${env.NEXT_PUBLIC_APP_URL}/admin/inquiries/${data.inquiryId}` }
  await sendEmail({
    to,
    subject: depositConfirmedFaSubject(templateProps),
    react:   createElement(DepositConfirmedFaEmail, templateProps),
    text:    depositConfirmedFaText(templateProps),
  })
}

/**
 * Sent to the guide when a deposit is paid and the booking is confirmed.
 * No financial details — only angler info, date, party size.
 */
export async function sendBookingConfirmedGuideEmail(
  props: { to: string } & BookingConfirmedGuideEmailProps,
): Promise<void> {
  const { to, ...templateProps } = props
  await sendEmail({
    to,
    subject: bookingConfirmedGuideSubject(templateProps),
    react:   createElement(BookingConfirmedGuideEmail, templateProps),
    text:    bookingConfirmedGuideText(templateProps),
  })
}

// ─── Guide assignment / offer / agent emails ─────────────────────────────────

