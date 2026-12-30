/**
 * POST /api/inquiry-reply (FA-A.24): only the panel, only for a member of the team; the SMS option as
 * @fa/core judges it. Real local database; Twilio settings are obviously fake and nothing is sent.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { env as dbEnv } from '@fa/db/env'
import { env } from '@/lib/env'

vi.mock('@/lib/inquiry-ai', () => ({ scheduleInquiryAi: vi.fn() }))
const { POST } = await import('./route')

const SECRET = 'test-secret-for-the-reply-route-000001'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const db = createServiceClient()

let made: Awaited<ReturnType<typeof createTestInquiries>>
beforeAll(async () => {
  made = await createTestInquiries([
    { row: { angler_phone: '+1 415 555 0142' } }, { row: { angler_phone: '+48 601 234 567' } }, { row: { angler_phone: null } },
  ])
})
afterAll(async () => { await made.remove() })
beforeEach(() => {
  dbEnv.PANEL_SITE_SECRET = SECRET
  env.TWILIO_ACCOUNT_SID = 'ACtest-not-real'
  env.TWILIO_AUTH_TOKEN = 'test-not-real'
  env.TWILIO_SMS_FROM = '+15005550006'
})

const call = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) => POST(new Request('http://localhost/api/inquiry-reply', {
  method: 'POST', headers: authorization == null ? {} : { authorization }, body: JSON.stringify(body),
}))
const options = async (i: number) => (await (await call({ step: 'options', actorId: STAFF, inquiryId: made.ids[i] })).json()) as { sms: unknown }

describe('RED: refused before anything is read or written', () => {
  it.each<[string, string | null]>([['no secret', null], ['a wrong one', `Bearer ${SECRET}x`], ['without Bearer', SECRET]])('%s → 401', async (_w, auth) => {
    expect((await call({ step: 'options', actorId: STAFF, inquiryId: made.ids[0] }, auth)).status).toBe(401)
  })
  it('a person outside the team → 403', async () => {
    expect((await call({ step: 'options', actorId: ANGLER, inquiryId: made.ids[0] })).status).toBe(403)
  })
  it('an unknown step or a channel that is not e-mail/SMS → 400', async () => {
    expect((await call({ step: 'delete', actorId: STAFF, inquiryId: made.ids[0] })).status).toBe(400)
    expect((await call({ step: 'draft', actorId: STAFF, inquiryId: made.ids[0], channel: 'whatsapp', hint: '' })).status).toBe(400)
  })
  it('SMS to a non-+1 client → 422 and the draft is not touched', async () => {
    const { data: draft } = await db.from('messages').insert({
      inquiry_id: made.ids[1], channel: 'sms', direction: 'outbound', counterpart: 'angler', body: 'hi', status: 'draft', drafted_by: 'agent',
    }).select('id').single()
    const res = await call({ step: 'send', actorId: STAFF, inquiryId: made.ids[1], channel: 'sms', draftId: draft!.id, body: 'hi' })
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ error: 'SMS goes only to numbers saved with +1 (USA/Canada).' })
    const { data } = await db.from('messages').select('status').eq('id', draft!.id).single()
    expect(data?.status).toBe('draft')
  })
})

describe('RED: files on a reply (FA-A.35) — refused, and the draft is not touched', () => {
  const FILE = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
  it.each<[string, 'email' | 'sms', () => object, number, string]>([
    ['a file of another inquiry', 'email', () => ({ attachmentPaths: [`${made.ids[1]}/${FILE}/theirs.pdf`] }), 422, 'One of the files does not belong to this inquiry. Remove it and attach it again.'],
    ['an offer version that is not this inquiry\'s current one', 'email', () => ({ offerFileId: FILE }), 409, 'The offer file has changed. Attach it again.'],
    ['a file with an SMS', 'sms', () => ({ attachmentPaths: [`${made.ids[0]}/${FILE}/cabin.jpg`] }), 400, 'Files go only with an e-mail to the client. Remove them or switch back.'],
    ['the offer with an SMS', 'sms', () => ({ offerFileId: FILE }), 400, 'Files go only with an e-mail to the client. Remove them or switch back.'],
  ])('%s', async (_what, channel, files, status, error) => {
    await db.from('inquiries').update({ angler_email: `client-${made.ids[0]}@inquiry.test` }).eq('id', made.ids[0])
    const { data: draft } = await db.from('messages').insert({
      inquiry_id: made.ids[0], channel, direction: 'outbound', counterpart: 'angler', body: 'hi', status: 'draft', drafted_by: 'agent',
    }).select('id').single()
    const res = await call({ step: 'send', actorId: STAFF, inquiryId: made.ids[0], channel, draftId: draft!.id, body: 'hi', ...files() })
    expect(await res.json()).toEqual({ error })
    expect(res.status).toBe(status)
    const { data } = await db.from('messages').select('status').eq('id', draft!.id).single()
    expect(data?.status).toBe('draft')
  })
})

describe('the SMS option', () => {
  it('+1 with Twilio settings → available; +48 or no phone → the reason', async () => {
    expect(await options(0)).toEqual({ sms: { ok: true } })
    expect(await options(1)).toEqual({ sms: { ok: false, reason: 'not_us_canada', text: 'SMS goes only to numbers saved with +1 (USA/Canada).' } })
    expect(await options(2)).toEqual({ sms: { ok: false, reason: 'no_phone', text: 'The client has no phone number.' } })
  })
  it('without Twilio settings → not configured', async () => {
    env.TWILIO_AUTH_TOKEN = undefined
    expect(await options(0)).toEqual({ sms: { ok: false, reason: 'not_configured', text: 'SMS is not set up yet (no Twilio account).' } })
  })
})

describe('SMS from my phone (FA-A.46)', () => {
  const send = (over: object = {}) => ({ step: 'send', actorId: STAFF, inquiryId: made.ids[1], channel: 'sms', draftId: crypto.randomUUID(), body: 'Hi & bye', written: true, fromPhone: true, ...over })
  const stored = async () => (await db.from('messages').select('body, status').eq('inquiry_id', made.ids[1]).eq('body', 'Hi & bye')).data

  it('RED: no secret, an angler → nothing stored', async () => {
    expect((await call(send(), null)).status).toBe(401)
    expect((await call(send({ actorId: ANGLER }))).status).toBe(403)
    expect((await call(send({ fromPhone: 'yes' }))).status).toBe(400)
    expect(await stored()).toEqual([])
  })
  it('a +48 client without Twilio: saved as sent; no phone → refused with the reason', async () => {
    env.TWILIO_AUTH_TOKEN = undefined
    const input = send()
    const res = await call(input)
    expect([res.status, await res.json()]).toEqual([200, { messageId: input.draftId }])
    expect(await stored()).toEqual([{ body: 'Hi & bye', status: 'sent' }])
    const refused = await call(send({ inquiryId: made.ids[2] }))
    expect([refused.status, await refused.json()]).toEqual([409, { error: 'The client has no phone number.' }])
  })
})
