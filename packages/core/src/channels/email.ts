/**
 * Email channel adapter — FA-1.13.
 *
 * Thread key = Message-ID header on outbound emails.
 * In-Reply-To is set when a previous threadKey exists (same chain).
 */

import { randomUUID } from 'crypto'
import type { EmailConfig } from './config'
import type { ChannelAdapter, InboundMessage, SendParams, SendResult } from './types'

function newMessageId(): string {
  return `<${randomUUID()}@mail.fjordanglers.com>`
}

/**
 * Plain-text body → minimal HTML twin. Resend's open tracking works by
 * injecting a pixel into the HTML part — a text-only email can never be
 * marked "opened". No template styling: the message should still read like
 * a personal 1:1 email. Links are made clickable; everything is escaped.
 */
const URL_RE = /\bhttps?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]]/g

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function textToHtml(body: string): string {
  const text = body.replace(/\r\n?/g, '\n')
  let out = ''
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    const i = m.index ?? 0
    out += escapeHtml(text.slice(last, i))
    const url = escapeHtml(m[0])
    out += `<a href="${url}">${url}</a>`
    last = i + m[0].length
  }
  out += escapeHtml(text.slice(last))
  const paragraphs = out
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 1em 0">${p.replace(/\n/g, '<br>')}</p>`)
    .join('\n')
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">${paragraphs}</div>`
}

async function sendRaw({
  to,
  subject,
  body,
  headers,
  config,
}: {
  to: string
  subject: string
  body: string
  headers?: Record<string, string>
  config: EmailConfig
}): Promise<string> {
  const payload: Record<string, unknown> = {
    from:    config.from,
    to,
    subject,
    text:    body,
    html:    textToHtml(body),
    headers: headers ?? {},
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization:  `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body:  JSON.stringify(payload),
    cache: 'no-store',
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '(no body)')
    throw new Error(`[email-adapter] Resend HTTP ${response.status}: ${text}`)
  }

  const result = await response.json() as { id?: string }
  return result.id ?? ''
}

export const emailAdapter: ChannelAdapter<EmailConfig> = {
  canSendFreeform(_lastInboundAt: Date | null): boolean {
    return true
  },

  async send(params: SendParams, config: EmailConfig): Promise<SendResult> {
    if (config.isFaked() || !config.apiKey) {
      if (config.isFaked()) config.logFakeSend('channel message', params.to)
      const t = Date.now()
      return { externalId: `fake-${t}`, threadKey: `<fake-${t}@dev.fjordanglers.com>` }
    }

    const outboundMsgId = newMessageId()

    const headers: Record<string, string> = {
      'Message-ID': outboundMsgId,
    }
    if (params.threadKey != null) {
      headers['In-Reply-To'] = params.threadKey
      headers['References']  = params.threadKey
    }

    const resendId = await sendRaw({
      to:      params.to,
      subject: params.subject ?? '(no subject)',
      body:    params.body,
      headers,
      config,
    })

    return { externalId: resendId || null, threadKey: outboundMsgId }
  },

  parseInbound(raw: Record<string, unknown>): InboundMessage | null {
    const data = raw.data as Record<string, unknown> | undefined
    if (typeof data?.email_id !== 'string') return null
    return {
      from:       typeof data.from === 'string' ? data.from : '',
      body:       '',
      externalId: data.email_id,
      occurredAt: new Date(),
      media:      null,
      threadKey:  data.email_id,
    }
  },
}
