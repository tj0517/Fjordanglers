/**
 * FA-S.02 — "the bot will not answer this client": an e-mail to tj at once (OWNER_EMAIL), with the
 * client's name, what they wrote and a link to the thread in /admin/closer.
 *
 * Sent when a client SMS arrives and the bot stays silent: bot hour over, handed over, taken over,
 * stopped, opted out, switched off, not on the test list, no model key — any reason except "this
 * message is already answered" (no unanswered client message) and "a newer message will be".
 * A failed send is also a silence.
 *
 * RESEND_DEV_FAKE=1 → nothing goes out (one log line, as every e-mail path here).
 */

import { env } from '@/lib/env'
import { isEmailFaked, logFakeSend } from '@/lib/email-fake'

export interface SilenceNotice {
  inquiryId:  string
  clientName: string
  /** The client's messages since FA / the bot last wrote, oldest first. */
  messages:   string[]
  reason:     string
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function silenceEmail(n: SilenceNotice, appUrl: string): { subject: string; html: string; text: string } {
  const link = `${appUrl.replace(/\/$/, '')}/admin/closer?id=${n.inquiryId}`
  const subject = `SMS from ${n.clientName} — the bot is not answering`
  const quoted = n.messages.length > 0 ? n.messages : ['(empty message)']
  const text = [
    `${n.clientName} wrote by SMS. The bot will not answer: ${n.reason}.`,
    '',
    ...quoted.map(m => `> ${m}`),
    '',
    `Thread: ${link}`,
  ].join('\n')
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px">
      <p style="font-size:14px;color:#0A2E4D"><strong>${esc(n.clientName)}</strong> wrote by SMS. The bot will not answer: ${esc(n.reason)}.</p>
      ${quoted.map(m => `<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid #E67E50;background:#F8FAFB;font-size:14px;white-space:pre-wrap">${esc(m)}</blockquote>`).join('')}
      <p style="font-size:14px"><a href="${esc(link)}" style="color:#0A2E4D;font-weight:600">Open the thread in /admin/closer →</a></p>
    </div>`
  return { subject, html, text }
}

/** Sends the notice to OWNER_EMAIL. Never throws: a failed notice is logged, not escalated. */
export async function sendSilenceNotice(n: SilenceNotice, fetchImpl: typeof fetch = fetch): Promise<'sent' | 'faked' | 'no_owner' | 'failed'> {
  const to = env.OWNER_EMAIL
  if (to == null || to === '') {
    console.error('[closer] OWNER_EMAIL not set — tj not told about a client SMS the bot will not answer')
    return 'no_owner'
  }
  if (isEmailFaked()) {
    logFakeSend('closer silence notice', to)
    return 'faked'
  }
  const { subject, html, text } = silenceEmail(n, env.NEXT_PUBLIC_APP_URL)
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method:  'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body:    JSON.stringify({ from: env.FA_FROM_EMAIL, to, subject, html, text }),
      cache:   'no-store',
    })
    if (!res.ok) {
      console.error(`[closer] silence notice: Resend HTTP ${res.status}`)
      return 'failed'
    }
    return 'sent'
  } catch (err) {
    console.error('[closer] silence notice failed:', err instanceof Error ? err.message : String(err))
    return 'failed'
  }
}
