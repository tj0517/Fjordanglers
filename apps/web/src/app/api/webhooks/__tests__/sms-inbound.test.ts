/**
 * FA-A.24 — the Twilio SMS webhook, on the real local database. Only the env is stubbed (obviously fake
 * token) and the AI pass is switched off. The signature is computed here independently of @fa/core.
 */
import crypto from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'

const TOKEN = 'test-twilio-token-not-real'
const URL_ = 'https://fa.example.test/api/webhooks/sms'
const mockEnv: Record<string, unknown> = { TWILIO_AUTH_TOKEN: TOKEN, TWILIO_SMS_WEBHOOK_URL: URL_, NEXT_PUBLIC_APP_URL: 'https://fa.example.test', AI_PHASE_ENABLED: false }
vi.mock('@/lib/env', () => ({ env: mockEnv }))
vi.mock('@/lib/inquiry-ai', () => ({ scheduleInquiryAi: vi.fn() }))

const { POST } = await import('../sms/route')
const db = createServiceClient()

const PHONE = '+14155550124'
const OTHER = '+14155550199'
let inquiryId: string
let removeAll: () => Promise<void>
beforeAll(async () => {
  const made = await createTestInquiries([{ row: { angler_name: 'SMS Test', angler_phone: '+1 (415) 555-0124', status: 'new' } }])
  inquiryId = made.ids[0]
  removeAll = made.remove
})
afterAll(async () => {
  await db.from('unmatched_messages').delete().eq('source', 'sms').eq('from_identifier', OTHER)
  await removeAll()
})

let n = 0
const newSid = () => 'SM' + crypto.randomBytes(16).toString('hex')
beforeEach(() => { n += 1 })

function sign(url: string, fields: Record<string, string>, token = TOKEN) {
  const data = url + Object.keys(fields).sort().reduce((acc, k) => acc + k + fields[k], '')
  return crypto.createHmac('sha1', token).update(data).digest('base64')
}
function post(fields: Record<string, string>, signature: string | null = sign(URL_, fields)) {
  return POST(new Request('https://internal.vercel.test/api/webhooks/sms', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(signature != null ? { 'x-twilio-signature': signature } : {}) },
    body: new URLSearchParams(fields).toString(),
  }))
}
const sms = (sid: string, from = PHONE, body = `reply ${n}`) => ({ MessageSid: sid, SmsSid: sid, AccountSid: 'ACtest', From: from, To: '+15005550006', Body: body, NumMedia: '0' })

async function counts(sid: string) {
  const { count: messages } = await db.from('messages').select('id', { count: 'exact', head: true }).eq('external_id', sid)
  const { data: rows } = await db.from('messages').select('id').eq('external_id', sid)
  const ids = (rows ?? []).map(r => r.id)
  const { count: events } = ids.length === 0 ? { count: 0 } : await db.from('inquiry_events').select('id', { count: 'exact', head: true }).in('message_id', ids).eq('type', 'message.received')
  return { messages, events }
}

describe('RED: the signature', () => {
  it.each([
    ['no signature', null],
    ['a wrong signature', 'AAAAAAAAAAAAAAAAAAAAAAAAAAA='],
    ['signed with another token', 'other'],
    ['signed for another URL', 'url'],
  ])('%s → 403, nothing stored', async (_what, kind) => {
    const sid = newSid()
    const fields = sms(sid)
    const signature = kind === 'other' ? sign(URL_, fields, 'another-token') : kind === 'url' ? sign('https://evil.example/api/webhooks/sms', fields) : kind
    const res = await post(fields, signature)
    expect(res.status).toBe(403)
    expect(await counts(sid)).toEqual({ messages: 0, events: 0 })
  })

  it('a body changed after signing → 403', async () => {
    const sid = newSid()
    const signed = sign(URL_, sms(sid))
    const res = await post({ ...sms(sid), Body: 'changed' }, signed)
    expect(res.status).toBe(403)
    expect(await counts(sid)).toEqual({ messages: 0, events: 0 })
  })

  it('without TWILIO_AUTH_TOKEN every request is refused', async () => {
    mockEnv.TWILIO_AUTH_TOKEN = undefined
    try {
      const sid = newSid()
      expect((await post(sms(sid))).status).toBe(403)
      expect(await counts(sid)).toEqual({ messages: 0, events: 0 })
    } finally {
      mockEnv.TWILIO_AUTH_TOKEN = TOKEN
    }
  })
})

describe('a signed SMS', () => {
  it('lands in the inquiry thread with its event', async () => {
    const sid = newSid()
    const res = await post(sms(sid, PHONE, 'Dates: 3–5 March'))
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('<Response></Response>')
    const { data } = await db.from('messages').select('inquiry_id, channel, direction, status, body').eq('external_id', sid).single()
    expect(data).toEqual({ inquiry_id: inquiryId, channel: 'sms', direction: 'inbound', status: 'received', body: 'Dates: 3–5 March' })
    expect(await counts(sid)).toEqual({ messages: 1, events: 1 })
  })

  it('RED: the same Twilio message id twice → one row, one event', async () => {
    const sid = newSid()
    expect((await post(sms(sid))).status).toBe(200)
    expect((await post(sms(sid))).status).toBe(200)
    expect(await counts(sid)).toEqual({ messages: 1, events: 1 })
  })

  it('from a number on no inquiry → the unmatched list, once', async () => {
    const sid = newSid()
    expect((await post(sms(sid, OTHER))).status).toBe(200)
    expect((await post(sms(sid, OTHER))).status).toBe(200)
    const { data } = await db.from('unmatched_messages').select('source, from_identifier, content').eq('source', 'sms').eq('raw_payload->>message_sid', sid)
    expect(data).toEqual([{ source: 'sms', from_identifier: OTHER, content: `reply ${n}` }])
    expect(await counts(sid)).toEqual({ messages: 0, events: 0 })
  })
})
