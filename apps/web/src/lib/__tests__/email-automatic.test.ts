/**
 * Automatic mails in the client's thread, and the texts they go out with (FA-7.19).
 *
 * Real sending functions and the local database; Resend (HTTP) and the two model calls are replaced.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@fa/core/ai/draft-reply', () => ({ draftReply: vi.fn(), DraftReplyError: class DraftReplyError extends Error {} }))
vi.mock('@fa/core/ai/judge-reply', () => ({ judgeReply: vi.fn() }))

import { createServiceClient } from '@fa/db/server'
import { hasHumanTakenOverThread, getConversationForJudge } from '@fa/db/queries'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { DEFAULT_EMAIL_TEMPLATES, EMAIL_TEMPLATE_KEYS, emailTemplateTextsOfRow } from '@fa/db/shared/email-templates/templates'
import { autoSendReply } from '@fa/core/ai/auto-send'
import { draftReply } from '@fa/core/ai/draft-reply'
import { judgeReply } from '@fa/core/ai/judge-reply'
import { listInquiries } from '@fa/core/inquiries/list'
import { autoSendDeps } from '@/lib/core-deps'
import { emailTextsFor, sendDepositLinkAnglerEmail, sendInquiryReceivedAnglerEmail } from '@/lib/email'

const RESEND = 'https://api.resend.com/emails'
const sesId = (n: number) => `<auto-${run}-${n}@eu-west-1.amazonses.com>`
const run = Math.random().toString(36).slice(2, 8)
const realFetch = globalThis.fetch

interface SentMail { subject: string; headers?: Record<string, string>; to: string; html: string; text: string }
let sent: SentMail[] = []
let resendStatus = 200
/** Resend ids are unique for good, not per test. */
let counter = 0

function stubResend() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(RESEND)) return realFetch(input, init)
    if (init?.method === 'POST') {
      if (resendStatus !== 200) return new Response('{"message":"refused"}', { status: resendStatus })
      sent.push(JSON.parse(String(init.body)) as SentMail)
      return Response.json({ id: `auto-${run}-${++counter}` })
    }
    const no = new RegExp(`/emails/auto-${run}-(\\d+)`).exec(url)?.[1]
    return no != null ? Response.json({ message_id: sesId(Number(no)) }) : new Response('not found', { status: 404 })
  }))
}

const db = createServiceClient()
const rowsOf = async (inquiryId: string) => (await db.from('messages')
  .select('id, direction, status, subject, body, drafted_by, automatic, email_message_id, email_in_reply_to, email_references')
  .eq('inquiry_id', inquiryId).order('occurred_at', { ascending: true })).data ?? []

const mail = (inquiryId: string, to: string) => ({
  to, anglerName: 'William Example', tripTitle: 'Multi-day fly fishing', tripCountry: 'Iceland',
  requestedDates: ['2027-08-12', '2027-08-13'], partySize: 2, inquiryId, replyByDate: 'Wednesday, 23 December',
})

let ids: string[]
let remove: () => Promise<void>
const client = (i: number) => `client-${ids[i]}@inquiry.test`

beforeAll(async () => {
  const created = await createTestInquiries([
    { row: { message: 'Two of us, in August.', status: 'new' } },
    { row: { message: 'Another one.', status: 'new' } },
    { row: { message: 'Third.', status: 'new' } },
  ])
  ids = created.ids
  remove = created.remove
})
afterAll(async () => { await remove() })
beforeEach(() => {
  delete process.env.RESEND_DEV_FAKE
  sent = []
  resendStatus = 200
  stubResend()
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('"Inquiry received" is stored with the conversation as an automatic mail', () => {
  it('row, event and thread subject are written; it is no human reply and changes no list', async () => {
    const inquiryId = ids[0]
    await sendInquiryReceivedAnglerEmail(mail(inquiryId, client(0)))

    expect(sent).toHaveLength(1)
    const subject = 'Iceland, 12–13 August 2027: your inquiry is with us'
    expect(sent[0].subject).toBe(subject)
    expect(sent[0].headers).toBeUndefined()

    const rows = await rowsOf(inquiryId)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      direction: 'outbound', status: 'sent', automatic: true, drafted_by: null, subject,
      email_message_id: sesId(1), email_in_reply_to: null, email_references: [],
    })
    expect(rows[0].body).toBe(sent[0].text)

    const { data: events } = await db.from('inquiry_events').select('type, actor_kind, message_id, payload').eq('inquiry_id', inquiryId)
    expect(events).toEqual([{ type: 'message.sent', actor_kind: 'system', message_id: rows[0].id, payload: { automatic: true, template: 'inquiry_received_angler' } }])

    const { data: inquiry } = await db.from('inquiries').select('email_thread_subject').eq('id', inquiryId).single()
    expect(inquiry?.email_thread_subject).toBe(subject)

    // Not a human takeover, not part of what the AI and the judge read as the conversation.
    expect(await hasHumanTakenOverThread(db, inquiryId)).toBe(false)
    expect(await getConversationForJudge(db, inquiryId)).toEqual([])

    // The Inquiries list: still a new inquiry waiting for us, the automatic mail is not its last message.
    const { data: users } = await db.auth.admin.listUsers()
    const reader = users.users.find(u => u.email === 'admin@seed.test')
    const item = (await listInquiries(reader!.id)).find(i => i.id === inquiryId)
    expect(item?.waitingForUs).toBe(true)
    expect(item?.lastMessage).not.toMatchObject({ direction: 'outbound' })
  })

  it('the AI agent still answers the new inquiry, and its reply joins the thread of the automatic mail', async () => {
    const inquiryId = ids[0]
    const { data: draft } = await db.from('messages').insert({
      inquiry_id: inquiryId, channel: 'email', direction: 'outbound', counterpart: 'angler', body: 'Hello William', status: 'draft', drafted_by: 'agent',
      occurred_at: new Date().toISOString(),
    }).select('id').single()
    vi.mocked(draftReply).mockResolvedValue({ draftId: draft!.id, text: 'Hello William', subject: 'Your trip', usedIds: [], usedEntries: [], conversation: 'conversation', formatIssue: null })
    vi.mocked(judgeReply).mockResolvedValue({ client_flags: { complaint: false, competitor: false, guide_contact: false }, score: 0.95, send: true, reasons: ['ok'], evidence: [] })

    const result = await autoSendReply({ inquiryId, counterpart: 'angler', channel: 'email' }, { ...autoSendDeps, ai: { ...autoSendDeps.ai, autoSendDailyCap: 100_000 } })

    expect(result).toMatchObject({ sent: true })
    expect(sent).toHaveLength(1)
    expect(sent[0].subject).toBe('Re: Iceland, 12–13 August 2027: your inquiry is with us')
    expect(sent[0].headers).toEqual({ 'In-Reply-To': sesId(1), References: sesId(1) })
    expect((await rowsOf(inquiryId)).at(-1)).toMatchObject({ drafted_by: 'agent', automatic: false, email_message_id: sesId(2) })
  })

  it('the deposit link mail is "Re: " + the thread subject and answers the last mail', async () => {
    const inquiryId = ids[0]
    await sendDepositLinkAnglerEmail({
      to: client(0), anglerName: 'William Example', tripTitle: 'Multi-day fly fishing', tripCountry: 'Iceland', requestedDates: ['2027-08-12'],
      partySize: 2, depositAmountEur: 700, checkoutUrl: 'https://checkout.example.test/pay', inquiryId,
    })
    expect(sent[0].subject).toBe('Re: Iceland, 12–13 August 2027: your inquiry is with us')
    expect(sent[0].subject).not.toContain('Action required')
    const previous = (await rowsOf(inquiryId)).at(-2)
    expect(sent[0].headers?.['In-Reply-To']).toBe(previous?.email_message_id)
    const last = (await rowsOf(inquiryId)).at(-1)
    expect(last).toMatchObject({ automatic: true, drafted_by: null, status: 'sent' })
    // Still no human in the thread: two automatic mails and one from the agent.
    expect(await hasHumanTakenOverThread(db, inquiryId)).toBe(false)
  })

  it('a mail Resend refused is not stored as sent', async () => {
    resendStatus = 422
    await expect(sendInquiryReceivedAnglerEmail(mail(ids[1], client(1)))).rejects.toThrow('Resend HTTP 422')
    expect(await rowsOf(ids[1])).toEqual([])
  })

  it('a failed write to the database does not stop the mail', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    // No such inquiry: the row cannot be stored (foreign key).
    await expect(sendInquiryReceivedAnglerEmail(mail('00000000-0000-4000-8000-000000000000', 'nobody@inquiry.test'))).resolves.toBeUndefined()
    expect(sent).toHaveLength(1)
    expect(error.mock.calls.some(call => String(call[0]).includes('could not be stored'))).toBe(true)
  })
})

describe('the texts come from email_templates', () => {
  const KEY = 'inquiry_received_angler'
  const original = async () => (await db.from('email_templates').select('*').eq('key', KEY).single()).data!

  it('the seeded rows are exactly the copy in code', async () => {
    // The ready message after a trip (FA-A.38) comes to the code with its screen.
    const { data } = await db.from('email_templates').select('*').neq('key', 'after_trip_message')
    expect(data?.map(row => row.key).sort()).toEqual([...EMAIL_TEMPLATE_KEYS].sort())
    for (const row of data ?? []) {
      if (row.updated_by != null) continue // edited in this lane's panel: no longer the seed
      expect(emailTemplateTextsOfRow(row), row.key).toEqual(DEFAULT_EMAIL_TEMPLATES[row.key as typeof KEY])
    }
  })

  it('a text changed in the table is in the next mail, without a deploy; a missing row falls back to the default', async () => {
    const before = await original()
    try {
      await db.from('email_templates').update({ heading: 'Got it, {firstName} — changed in the panel.' }).eq('key', KEY)
      await sendInquiryReceivedAnglerEmail(mail(ids[2], client(2)))
      expect(sent[0].text).toContain('Got it, William — changed in the panel.')
      expect(sent[0].html).toContain('Got it, William — changed in the panel.')

      // A row written past the panel without its steps: the mail keeps the steps of the copy in code.
      await db.from('email_templates').update({ steps: null }).eq('key', KEY)
      expect((await emailTextsFor(KEY)).steps).toEqual(DEFAULT_EMAIL_TEMPLATES[KEY].steps)

      await db.from('email_templates').delete().eq('key', KEY)
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(await emailTextsFor(KEY)).toEqual(DEFAULT_EMAIL_TEMPLATES[KEY])
      sent = []
      await sendInquiryReceivedAnglerEmail(mail(ids[2], client(2)))
      expect(sent).toHaveLength(1)
      expect(sent[0].text).toContain('Thanks, William. Your Iceland trip is in good hands.')
      expect(error.mock.calls.some(call => String(call[0]).includes('no usable email_templates row'))).toBe(true)
    } finally {
      await db.from('email_templates').upsert(before)
      await db.from('audit_log').delete().eq('table_name', 'email_templates').is('changed_by', null)
    }
    expect((await original()).heading).toBe(before.heading)
  })
})
