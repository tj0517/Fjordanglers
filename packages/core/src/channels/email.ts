/**
 * Email channel adapter — FA-1.13, threads FA-7.19.
 *
 * Resend gives every mail its own Message-ID, so we send none of ours: after the send the real id
 * is read back and returned as `messageId`. A reply carries `In-Reply-To` / `References` built from
 * ids a mailbox knows (see ../messages/email-thread).
 */

import type { EmailConfig } from './config'
import { headerLine, replyHeaders } from './email-ids'
import { letterText, textToHtml } from './email-letter'
import { fetchSentMessageId } from './resend-lookup'
import type { ChannelAdapter, InboundMessage, SendParams, SendResult } from './types'

async function sendRaw(payload: Record<string, unknown>, config: EmailConfig): Promise<string> {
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
      const t = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      return { externalId: `fake-${t}`, threadKey: null, messageId: `<fake-${t}@dev.fjordanglers.com>` }
    }

    const attachments = params.attachments ?? []
    const payload: Record<string, unknown> = {
      from:    config.from,
      to:      params.to,
      subject: headerLine(params.subject ?? '') || '(no subject)',
      text:    letterText(params.body, { attachmentNames: attachments.map(a => a.filename) }),
      html:    textToHtml(params.body),
      headers: replyHeaders(params.inReplyTo ?? null, params.references ?? []),
    }
    if (attachments.length > 0) {
      payload.attachments = attachments.map(a => ({ filename: a.filename, content: a.content, content_type: a.contentType }))
    }

    const resendId = await sendRaw(payload, config)
    const messageId = await fetchSentMessageId(config, resendId || null, { attempts: 2 })
    return { externalId: resendId || null, threadKey: null, messageId }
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
