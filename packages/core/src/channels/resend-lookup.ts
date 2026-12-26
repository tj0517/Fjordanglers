/**
 * What Resend knows about a mail after the fact (FA-7.19).
 *
 * Resend replaces the Message-ID of every mail it sends; the id a mailbox sees is only returned by
 * the retrieve call. A received mail's own id and the ids it cites come from the receiving call.
 * Every answer is outside input: it is checked before anything is stored.
 */
import { z } from 'zod'
import type { EmailConfig } from './config'
import { normalizeMessageId, parseMessageIds } from './email-ids'

const API = 'https://api.resend.com/emails'
/** A Resend id (a UUID today). Only characters that cannot change the path may reach the URL. */
const RESEND_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

const sentSchema = z.object({ message_id: z.string().nullish() })

const receivedSchema = z.object({
  message_id: z.string().nullish(),
  text:       z.string().nullish(),
  html:       z.string().nullish(),
  to:         z.array(z.string()).nullish(),
  cc:         z.array(z.string()).nullish(),
  headers:    z.record(z.string(), z.unknown()).nullish(),
  created_at: z.string().nullish(),
})

async function get(config: EmailConfig, path: string): Promise<unknown> {
  const response = await fetch(`${API}/${path}`, {
    headers: { Authorization: `Bearer ${config.apiKey}` },
    cache:   'no-store',
  })
  if (!response.ok) throw new Error(`Resend HTTP ${response.status}`)
  return response.json()
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * The real Message-ID of a mail we sent, or null when Resend does not have it (yet) — the caller
 * stores the message anyway and the id is read again when a reply needs it.
 */
export async function fetchSentMessageId(
  config: EmailConfig,
  externalId: string | null,
  { attempts = 1, delayMs = 400 }: { attempts?: number; delayMs?: number } = {},
): Promise<string | null> {
  if (externalId == null || !RESEND_ID_RE.test(externalId) || config.isFaked() || !config.apiKey) return null
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const parsed = sentSchema.safeParse(await get(config, externalId))
      const id = parsed.success ? normalizeMessageId(parsed.data.message_id) : null
      if (id != null) return id
    } catch (err) {
      console.warn('[email] could not read the Message-ID of a sent mail:', err instanceof Error ? err.message : err)
    }
    if (attempt < attempts) await sleep(delayMs)
  }
  return null
}

export interface ReceivedEmail {
  messageId:  string | null
  inReplyTo:  string | null
  references: string[]
  /** Addresses of the `To` and `Cc` headers as written, e.g. `Name <a@b.c>`. */
  to:         string[]
  cc:         string[]
  /** When it was written (its Date header), or else when Resend got it; ISO, never in the future. */
  sentAt:     string | null
  text:       string | null
  html:       string | null
}

/** The first of these that is a real moment after 2000 and not ahead of now: a header is outside input. */
function momentOf(...values: unknown[]): string | null {
  for (const value of values) {
    const at = typeof value === 'string' ? Date.parse(value) : NaN
    if (at > Date.UTC(2000) && at <= Date.now()) return new Date(at).toISOString()
  }
  return null
}

function header(headers: Record<string, unknown> | null | undefined, name: string): unknown {
  if (headers == null) return undefined
  const key = Object.keys(headers).find(k => k.toLowerCase() === name)
  return key != null ? headers[key] : undefined
}

/** The addresses of a header as written; without that header, the ones Resend lists. */
function addressesOf(value: unknown, listed: string[] | null | undefined): string[] {
  return typeof value === 'string' ? value.split(',').map(a => a.trim()).filter(Boolean) : listed ?? []
}

/** A mail that reached our inbound address. Null when it could not be read, which is not an empty mail: that one has no text. */
export async function fetchReceivedEmail(config: EmailConfig, emailId: string): Promise<ReceivedEmail | null> {
  if (!RESEND_ID_RE.test(emailId) || !config.apiKey) return null
  try {
    const parsed = receivedSchema.safeParse(await get(config, `receiving/${emailId}`))
    if (!parsed.success) return null
    const { message_id, headers, to, cc, text, html, created_at } = parsed.data
    return {
      messageId:  normalizeMessageId(message_id) ?? parseMessageIds(header(headers, 'message-id'))[0] ?? null,
      inReplyTo:  parseMessageIds(header(headers, 'in-reply-to'))[0] ?? null,
      references: parseMessageIds(header(headers, 'references')),
      to:         addressesOf(header(headers, 'to'), to),
      cc:         addressesOf(header(headers, 'cc'), cc),
      sentAt:     momentOf(header(headers, 'date'), created_at),
      text:       text ?? null,
      html:       html ?? null,
    }
  } catch (err) {
    console.warn('[email] could not read a received mail:', err instanceof Error ? err.message : err)
    return null
  }
}
