/**
 * Every call the newsletter makes to Resend (FA-7.22). SERVER-ONLY: the key stays here.
 *
 * All of them go through `call()`, which asks RESEND_DEV_FAKE first. Reading and copying the list may
 * be repeated when Resend is busy; creating the campaign is asked for once and never again, because
 * Resend has no way to tell a repeated campaign from a second one.
 */
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { isEmailFaked, logFakeSend } from '@/lib/email-fake'
import { env } from '@/lib/env'
import { createFakeResend, type FakeResend } from './resend-fake'

const API = 'https://api.resend.com'
const TIMEOUT_MS = 20_000
const ATTEMPTS = 4

const NEWSLETTER_FROM = 'Tymon from FjordAnglers <tymon@news.fjordanglers.com>'
const NEWSLETTER_REPLY_TO = 'trips@fjordanglers.com'

/** Null when nothing can be sent. With RESEND_DEV_FAKE=1 the pretend Resend needs no real segment. */
export const newsletterSegment = (): string | null => env.RESEND_NEWSLETTER_SEGMENT_ID?.trim() || (isEmailFaked() ? 'fake-segment' : null)

/** `status` null: no answer at all. The message names the call, never an address. */
export class ResendError extends Error {
  constructor(readonly status: number | null, what: string, detail: string) {
    super(`Resend, ${what}: ${status ?? 'no answer'} ${detail}`.trim())
    this.name = 'ResendError'
  }
}

let fake: FakeResend | null = null
/** What the pretend Resend holds, for the tests of the switch. */
export const fakeResend = (): FakeResend => (fake ??= createFakeResend())

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const errorSchema = z.object({ name: z.string().max(100) })

async function call<T>(what: string, method: string, path: string, options: {
  body?: object; repeat: boolean; schema: z.ZodType<T>; idempotencyKey?: string; missing?: T; timeoutMs?: number
}): Promise<T> {
  const read = (status: number, json: unknown): T => {
    if (status === 404 && options.missing !== undefined) return options.missing
    // The name of the error only: its message can repeat the address.
    if (status < 200 || status > 299) throw new ResendError(status, what, errorSchema.safeParse(json).data?.name ?? '')
    const parsed = options.schema.safeParse(json)
    if (!parsed.success) throw new ResendError(null, what, 'an answer we cannot read')
    return parsed.data
  }
  if (isEmailFaked()) {
    logFakeSend(`newsletter: ${what}`, undefined)
    const { status, json } = fakeResend().answer(method, path, options.body)
    return read(status, json)
  }

  for (let attempt = 1; ; attempt++) {
    const last = !options.repeat || attempt >= ATTEMPTS
    let response: Response
    try {
      response = await fetch(`${API}${path}`, {
        method, cache: 'no-store', redirect: 'error',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json',
          ...(options.idempotencyKey != null ? { 'Idempotency-Key': options.idempotencyKey } : {}),
        },
        ...(options.body != null ? { body: JSON.stringify(options.body) } : {}),
        signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      })
    } catch (error) {
      if (last) throw new ResendError(null, what, error instanceof Error ? error.name : '')
      await sleep(250 * attempt)
      continue
    }
    if (!last && (response.status === 429 || response.status >= 500)) {
      const wait = Number(response.headers.get('retry-after'))
      await sleep(Number.isFinite(wait) && wait > 0 ? Math.min(wait, 10) * 1000 : 250 * attempt)
      continue
    }
    return read(response.status, await response.json().catch(() => null))
  }
}

const anything = z.unknown()
const contactSchema = z.object({ email: z.string(), unsubscribed: z.boolean() })
const listSchema = <T>(item: z.ZodType<T>) => z.object({ has_more: z.boolean().optional().default(false), data: z.array(item) })
const at = (email: string) => `/contacts/${encodeURIComponent(email)}`

export type Member = { email: string; unsubscribed: boolean }

/** Everyone in the segment, with whether they opted out. */
export async function segmentMembers(segmentId: string): Promise<Member[]> {
  const members: Member[] = []
  for (let after: string | null = null; ;) {
    const page: { has_more: boolean; data: { id: string; email: string; unsubscribed: boolean }[] } = await call(
      'read the segment', 'GET', `/segments/${encodeURIComponent(segmentId)}/contacts?limit=100${after != null ? `&after=${encodeURIComponent(after)}` : ''}`,
      { repeat: true, schema: listSchema(contactSchema.extend({ id: z.string() })) },
    )
    members.push(...page.data.map(({ email, unsubscribed }) => ({ email: email.trim().toLowerCase(), unsubscribed })))
    const next = page.data.at(-1)?.id ?? null
    if (!page.has_more || next == null || next === after) return members
    after = next
  }
}

/** The contact, or null when Resend does not know the address. `quick`: asked once, for a request someone waits for. */
export const readContact = (email: string, { quick = false } = {}) =>
  call('read a contact', 'GET', at(email), { repeat: !quick, timeoutMs: quick ? 3_000 : TIMEOUT_MS, schema: contactSchema.nullable(), missing: null })

export const createContact = (email: string, segmentId: string) =>
  call('create a contact', 'POST', '/contacts', { repeat: true, schema: anything, body: { email, unsubscribed: false, segments: [{ id: segmentId }] } })

export const clearOptOut = (email: string) =>
  call('subscribe a contact again', 'PATCH', at(email), { repeat: true, schema: anything, body: { unsubscribed: false } })

export const addToSegment = (email: string, segmentId: string) =>
  call('add to the segment', 'POST', `${at(email)}/segments/${encodeURIComponent(segmentId)}`, { repeat: true, schema: anything })

/** A contact that is not there any more is as good as removed. */
export const removeFromSegment = (email: string, segmentId: string) =>
  call('remove from the segment', 'DELETE', `${at(email)}/segments/${encodeURIComponent(segmentId)}`, { repeat: true, schema: anything, missing: null })

type Mail = { subject: string; html: string; text: string }

/** Creates the campaign and sends it, in one call that is made once. */
export async function sendCampaign(segmentId: string, name: string, mail: Mail): Promise<string> {
  const { id } = await call('send the campaign', 'POST', '/broadcasts', {
    repeat: false, schema: z.object({ id: z.string().min(1) }), timeoutMs: 60_000,
    body: { segment_id: segmentId, name, from: NEWSLETTER_FROM, reply_to: NEWSLETTER_REPLY_TO, ...mail, send: true },
  })
  return id
}

/** The same mail to one panel account. */
export async function sendTest(to: string, mail: Mail): Promise<void> {
  await call('send a test', 'POST', '/emails', {
    repeat: true, schema: anything, idempotencyKey: randomUUID(),
    body: { from: NEWSLETTER_FROM, reply_to: NEWSLETTER_REPLY_TO, to, ...mail, subject: `[Test] ${mail.subject}` },
  })
}
