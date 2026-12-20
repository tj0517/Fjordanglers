/**
 * One mail thread per inquiry (FA-7.19) — the chain of headers, end to end.
 *
 * Real panel action, real sendMessage, real inbound webhook and the local database; only Resend
 * (HTTP) and the AI side effects are replaced. Resend gives every sent mail its own Message-ID,
 * which only the retrieve call reveals — a reply must cite ids a mailbox knows:
 *
 *   In-Reply-To = Message-ID of the last mail in the thread, the client's or ours
 *   References  = the whole chain
 *   Subject     = "Re: " + the subject the thread started with
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/inquiry-ai', () => ({ scheduleInquiryAi: vi.fn(), runInquiryAi: vi.fn() }))
vi.mock('@fa/core/ai/auto-send', () => ({ autoSendReply: vi.fn() }))
vi.mock('@fa/core/inquiries/incoming-message', () => ({ applyAnglerMessage: vi.fn() }))
vi.mock('@fa/db/auth/guards', async importOriginal => ({
  ...(await importOriginal<typeof import('@fa/db/auth/guards')>()),
  requireAdmin: vi.fn().mockResolvedValue({ userId: null }),
}))

import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { sendMessage } from '@fa/core/messages/send'
import { channelConfig } from '@/lib/core-deps'
import { sendMessageFromThread } from '@/actions/messages'
import { POST as inboundPost } from '@/app/api/webhooks/email-inbound/route'
import { autoSendReply } from '@fa/core/ai/auto-send'
import { applyAnglerMessage } from '@fa/core/inquiries/incoming-message'
import { scheduleInquiryAi } from '@/lib/inquiry-ai'

const RESEND = 'https://api.resend.com/emails'
const FA_ADDRESS = 'hello@fjordanglers.com'

interface SentMail { subject: string; headers?: Record<string, string>; to: string }
interface ReceivedMail { message_id: string; text: string; headers: Record<string, unknown> }

const sent: SentMail[] = []
const received: Record<string, ReceivedMail> = {}
const realFetch = globalThis.fetch

/** The Message-ID Resend (SES) gives the n-th mail we send. */
const sesId = (n: number) => `<ses-${n}@eu-west-1.amazonses.com>`

function stubResend() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(RESEND)) return realFetch(input, init)
    if (init?.method === 'POST') {
      sent.push(JSON.parse(String(init.body)) as SentMail)
      return Response.json({ id: `out-${sent.length}` })
    }
    const receivedId = /\/receiving\/([^/?]+)/.exec(url)?.[1]
    if (receivedId != null) {
      const mail = received[receivedId]
      return mail != null ? Response.json({ id: receivedId, ...mail }) : new Response('not found', { status: 404 })
    }
    const sentNo = /\/emails\/out-(\d+)/.exec(url)?.[1]
    return sentNo != null ? Response.json({ id: `out-${sentNo}`, message_id: sesId(Number(sentNo)) }) : new Response('not found', { status: 404 })
  }))
}

async function webhook(emailId: string, from: string, to: string, subject: string, mail: ReceivedMail) {
  received[emailId] = mail
  const res = await inboundPost(new Request('http://localhost/api/webhooks/email-inbound', {
    method: 'POST',
    body: JSON.stringify({ type: 'email.received', data: { email_id: emailId, from, to: [to], subject, message_id: mail.message_id } }),
  }))
  expect(res.status).toBe(200)
}

const last = () => sent[sent.length - 1]

describe('header chain of one inquiry', () => {
  let inquiryId: string
  let client: string
  let remove: () => Promise<void>
  const run = Math.random().toString(36).slice(2, 8)

  beforeAll(async () => {
    const created = await createTestInquiries([{}])
    inquiryId = created.ids[0]
    client = `client-${inquiryId}@inquiry.test`
    remove = created.remove
  })
  afterAll(async () => { await remove() })
  beforeEach(() => {
    delete process.env.RESEND_DEV_FAKE
    stubResend()
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('panel, client, panel, AI, Zoho, panel: every reply cites the last real Message-ID and the whole chain', async () => {
    // 1. First mail from the panel starts the thread.
    expect(await sendMessageFromThread(inquiryId, { channel: 'email', counterpart: 'angler', subject: 'Your Iceland trip', body: 'Hello' }))
      .toEqual({ success: true })
    expect(last().subject).toBe('Your Iceland trip')
    expect(last().headers?.['In-Reply-To']).toBeUndefined()

    // 2. The client replies from their mailbox: it cites the id their mailbox saw.
    const clientId = `<client-1-${run}@mail.example>`
    await webhook(`in-1-${run}`, `Test Client <${client}>`, FA_ADDRESS, 'Re: Your Iceland trip', {
      message_id: clientId, text: 'Sounds good', headers: { 'in-reply-to': sesId(1), references: [sesId(1)] },
    })

    // 3. Reply from the panel.
    expect(await sendMessageFromThread(inquiryId, { channel: 'email', counterpart: 'angler', subject: 'Something else entirely', body: 'Great' }))
      .toEqual({ success: true })
    expect(last().headers?.['In-Reply-To']).toBe(clientId)
    expect(last().headers?.['References']).toBe(`${sesId(1)} ${clientId}`)
    expect(last().subject).toBe('Re: Your Iceland trip')
    expect(last().headers?.['Message-ID']).toBeUndefined()

    // 4. The AI agent answers: same function, same thread.
    await sendMessage(createServiceClient(), {
      inquiryId, channel: 'email', counterpart: 'angler', to: client, body: 'A note from the agent', draftedBy: 'agent', actor: { kind: 'agent' },
    }, channelConfig)
    expect(last().headers?.['In-Reply-To']).toBe(sesId(2))
    expect(last().headers?.['References']).toBe(`${sesId(1)} ${clientId} ${sesId(2)}`)
    expect(last().subject).toBe('Re: Your Iceland trip')

    // 5. tj answers from Zoho; the copy reaches us through the same webhook.
    const zohoId = `<zoho-1-${run}@zoho.eu>`
    await webhook(`in-2-${run}`, `FjordAnglers <${FA_ADDRESS}>`, client, 'Re: Your Iceland trip', {
      message_id: zohoId, text: 'From Zoho', headers: { 'in-reply-to': sesId(3), references: `${sesId(1)} ${clientId} ${sesId(2)} ${sesId(3)}` },
    })

    // 6. The next reply from the panel follows the Zoho mail.
    expect(await sendMessageFromThread(inquiryId, { channel: 'email', counterpart: 'angler', body: 'And from the panel again' }))
      .toEqual({ success: true })
    expect(last().headers?.['In-Reply-To']).toBe(zohoId)
    expect(last().headers?.['References']).toBe(`${sesId(1)} ${clientId} ${sesId(2)} ${sesId(3)} ${zohoId}`)
    expect(last().subject).toBe('Re: Your Iceland trip')

    // What is stored: the real ids, never one we made up.
    const { data: rows } = await createServiceClient()
      .from('messages')
      .select('direction, email_message_id, email_in_reply_to, thread_key')
      .eq('inquiry_id', inquiryId)
      .order('occurred_at', { ascending: true })
    expect(rows?.map(row => row.email_message_id)).toEqual([sesId(1), clientId, sesId(2), sesId(3), zohoId, sesId(4)])
    expect(rows?.every(row => row.thread_key == null)).toBe(true)
  })

  it('a reply from another address that cites our Message-ID joins the right inquiry', async () => {
    const other = await createTestInquiries([{}])
    try {
      await webhook(`in-3-${run}`, 'Partner <someone-else@elsewhere.test>', FA_ADDRESS, 'Re: Your Iceland trip', {
        message_id: `<other-1-${run}@mail.example>`, text: 'Writing from my work address', headers: { 'in-reply-to': sesId(4), references: [sesId(1), sesId(4)] },
      })
      const { data: row } = await createServiceClient().from('messages').select('inquiry_id, direction, counterpart, status').eq('external_id', `in-3-${run}`).single()
      expect(row).toEqual({ inquiry_id: inquiryId, direction: 'inbound', counterpart: 'angler', status: 'received' })
      expect(vi.mocked(applyAnglerMessage)).toHaveBeenCalled()
    } finally {
      await other.remove()
    }
  })

  it("a guide's reply to our mail joins as a guide message and starts no AI", async () => {
    const db = createServiceClient()
    const guideMailId = `<guide-out-${run}@eu-west-1.amazonses.com>`
    await db.from('messages').insert({
      inquiry_id: inquiryId, channel: 'email', direction: 'outbound', counterpart: 'guide', status: 'sent', drafted_by: 'admin',
      subject: 'Dates in August?', body: 'Are you free?', email_message_id: guideMailId, occurred_at: new Date().toISOString(),
    })
    vi.mocked(applyAnglerMessage).mockClear()
    vi.mocked(autoSendReply).mockClear()
    vi.mocked(scheduleInquiryAi).mockClear()

    // From an address we have never seen: only the cited id says whose thread this is.
    await webhook(`in-4-${run}`, 'Guide <guide-private@elsewhere.test>', FA_ADDRESS, 'Re: Dates in August?', {
      message_id: `<guide-1-${run}@mail.example>`, text: 'Yes, the 12th to the 15th', headers: { 'in-reply-to': guideMailId, references: [guideMailId] },
    })

    const { data: row } = await db.from('messages').select('id, inquiry_id, direction, counterpart, status, email_message_id').eq('external_id', `in-4-${run}`).single()
    expect(row).toMatchObject({ inquiry_id: inquiryId, direction: 'inbound', counterpart: 'guide', status: 'received', email_message_id: `<guide-1-${run}@mail.example>` })
    const { data: events } = await db.from('inquiry_events').select('type, actor_kind').eq('message_id', row!.id)
    expect(events).toEqual([{ type: 'message.received', actor_kind: 'guide' }])
    expect(vi.mocked(applyAnglerMessage)).not.toHaveBeenCalled()
    expect(vi.mocked(autoSendReply)).not.toHaveBeenCalled()
    expect(vi.mocked(scheduleInquiryAi)).not.toHaveBeenCalled()

    // And the client's thread does not pick the guide's mail up: the next mail to the client still answers the client's side.
    expect(await sendMessageFromThread(inquiryId, { channel: 'email', counterpart: 'angler', body: 'To the client' })).toEqual({ success: true })
    expect(last().headers?.['In-Reply-To']).toBe(`<other-1-${run}@mail.example>`)
    expect(last().headers?.['References']).not.toContain('guide')
  })

  it('unlocking the subject starts a new thread: no reply headers, and later mails follow the new subject', async () => {
    expect(await sendMessageFromThread(inquiryId, { channel: 'email', counterpart: 'angler', subject: 'Your invoice', body: 'A separate matter', startNewThread: true }))
      .toEqual({ success: true })
    expect(last().subject).toBe('Your invoice')
    expect(last().headers).toEqual({})
    const newRoot = sesId(sent.length)

    expect(await sendMessageFromThread(inquiryId, { channel: 'email', counterpart: 'angler', subject: 'ignored', body: 'More on it' })).toEqual({ success: true })
    expect(last().subject).toBe('Re: Your invoice')
    expect(last().headers).toEqual({ 'In-Reply-To': newRoot, References: newRoot })
  })
})
