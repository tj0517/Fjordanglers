/**
 * The reply composer of the inquiry card (FA-A.24): who may call its actions, against the real local
 * Auth. The site (which holds the AI, Resend and Twilio keys) is faked: what matters here is that a person
 * outside the team never reaches it, and that the team member's id is what the site is told.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { createRoleTestUser } from '@fa/db/testing/role-user'
import { env } from '@fa/db/env'
import { signIn } from '@/actions/auth'
import { generateReplyDraft, sendReply } from '@/actions/reply'
import { smsOptionOf } from '@/lib/reply-options'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const INQUIRY = 'a2400000-0000-4000-8000-0000000000aa'
const DRAFT = 'a2400000-0000-4000-8000-0000000000dd'

const site = vi.fn<(url: string, body: Record<string, unknown>) => Response>()
const realFetch = globalThis.fetch
beforeEach(() => {
  jar.clear()
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = 'test-secret-for-the-reply-actions-0001'
  env.PUBLIC_SITE_URL = 'http://localhost:9'
  site.mockImplementation((_url, body) => {
    if (body.step === 'options') return Response.json({ sms: { ok: false, reason: 'not_configured', text: 'SMS is not set up yet (no Twilio account).' } })
    if (body.step === 'draft') return Response.json({ draftId: DRAFT, text: 'Hi Jo' })
    return Response.json({ messageId: DRAFT })
  })
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL!)) return realFetch(input, init)
    return Promise.resolve().then(() => site(url, JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>))
  })
})
afterEach(() => { vi.unstubAllGlobals() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

const calls = [
  ['generateReplyDraft', () => generateReplyDraft({ inquiryId: INQUIRY, channel: 'email', hint: '' })],
  ['sendReply', () => sendReply({ inquiryId: INQUIRY, channel: 'sms', draftId: DRAFT, body: 'Hi' })],
  ['sendReply from my phone', () => sendReply({ inquiryId: INQUIRY, channel: 'sms', draftId: DRAFT, body: 'Hi', written: true, fromPhone: true })],
  ['smsOptionOf', () => smsOptionOf(INQUIRY)],
] as const

describe('RED: outside the team nothing reaches the site', () => {
  it.each(calls)('%s as a guide', async (_name, call) => {
    const guide = await createRoleTestUser('guide')
    try {
      await signInAs(guide)
      await expect(call()).rejects.toThrow()
      expect(site).not.toHaveBeenCalled()
    } finally {
      await guide.remove()
    }
  })
  it.each(calls)('%s without a session', async (_name, call) => {
    await expect(call()).rejects.toThrow()
    expect(site).not.toHaveBeenCalled()
  })
  it.each(calls)('%s as an angler', async (_name, call) => {
    await signInAs(ANGLER)
    await expect(call()).rejects.toThrow()
    expect(site).not.toHaveBeenCalled()
  })
})

describe('a member of the team', () => {
  it('drafts, sends and reads the SMS option through the site, named as themselves', async () => {
    await signInAs(STAFF)
    expect(await generateReplyDraft({ inquiryId: INQUIRY, channel: 'email', hint: 'price for 2' })).toEqual({ ok: true, draftId: DRAFT, text: 'Hi Jo' })
    expect(await sendReply({ inquiryId: INQUIRY, channel: 'sms', draftId: DRAFT, body: 'Hi' })).toEqual({ ok: true })
    expect(await smsOptionOf(INQUIRY)).toEqual({ ok: false, text: 'SMS is not set up yet (no Twilio account).' })
    expect(site.mock.calls.map(([url, body]) => [new URL(url).pathname, body.step, body.actorId])).toEqual([
      ['/api/inquiry-reply', 'draft', STAFF.id], ['/api/inquiry-reply', 'send', STAFF.id], ['/api/inquiry-reply', 'options', STAFF.id],
    ])
  })

  it('files are named to the site only when there are any (FA-A.35): without them the request is as before', async () => {
    await signInAs(STAFF)
    const plain = { inquiryId: INQUIRY, channel: 'email', draftId: DRAFT, body: 'Hi' }
    const files = { attachmentPaths: [`${INQUIRY}/x/cabin.jpg`], offerFileId: DRAFT }
    await sendReply(plain)
    await sendReply({ ...plain, ...files })
    expect(site.mock.calls.map(([, body]) => body)).toEqual([
      { step: 'send', actorId: STAFF.id, ...plain }, { step: 'send', actorId: STAFF.id, ...plain, ...files },
    ])
  })

  it('from my phone (FA-A.46): the site is told so; a site that does not know it yet is said clearly', async () => {
    await signInAs(STAFF)
    const byPhone = { inquiryId: INQUIRY, channel: 'sms', draftId: DRAFT, body: 'Hi', written: true, fromPhone: true }
    expect(await sendReply(byPhone)).toEqual({ ok: true })
    expect(site.mock.calls[0][1]).toEqual({ step: 'send', actorId: STAFF.id, ...byPhone })
    site.mockImplementation(() => Response.json({ error: 'Not a valid request' }, { status: 400 }))
    expect(await sendReply(byPhone)).toMatchObject({ ok: false, message: expect.stringContaining('still being updated, so nothing was done') })
    expect(await generateReplyDraft({ inquiryId: INQUIRY, channel: 'sms', hint: '', fromPhone: true })).toMatchObject({ ok: false, message: expect.stringContaining('still being updated') })
  })

  it('a refusal from the site is shown; a malformed request never leaves the panel', async () => {
    await signInAs(STAFF)
    site.mockImplementation(() => Response.json({ error: 'This draft was sent already. Generate a new one for another message.' }, { status: 409 }))
    expect(await sendReply({ inquiryId: INQUIRY, channel: 'email', draftId: DRAFT, body: 'Hi' }))
      .toEqual({ ok: false, message: 'This draft was sent already. Generate a new one for another message.', draftId: null })
    site.mockClear()
    expect(await sendReply({ inquiryId: INQUIRY, channel: 'whatsapp', draftId: DRAFT, body: 'Hi' })).toMatchObject({ ok: false })
    expect(site).not.toHaveBeenCalled()
  })
})
