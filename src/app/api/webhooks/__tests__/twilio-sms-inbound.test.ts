/**
 * FA-S.02 — Twilio incoming-message webhook.
 *
 *   RED: no auth token / bad signature / signature for another URL → 403, nothing stored
 *   STOP → opt-out recorded (with the matched inquiry), no message row, no Closer turn
 *   Unknown number → unmatched_messages (source sms), no Closer turn
 *   Matched angler → record_closer_sms_inbound + the Closer's next turn after the response
 * Always an empty TwiML answer: the bot never replies as TwiML.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { twilioSignature } from '@/lib/closer-sms/twilio'

const URL_ = 'https://www.fjordanglers.com/api/webhooks/twilio-sms'
const TOKEN = 'test-auth-token'

const mockEnv = vi.hoisted((): Record<string, string | undefined> => ({ TWILIO_AUTH_TOKEN: 'test-auth-token', NEXT_PUBLIC_APP_URL: 'https://www.fjordanglers.com', TWILIO_WEBHOOK_URL: undefined }))
vi.mock('@/lib/env', () => ({ env: mockEnv }))
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: vi.fn(() => ({})) }))

const calls = vi.hoisted(() => ({
  inbound: [] as { occurredAt?: Date }[], receivedAt: [] as (Date | null)[], optOut: [] as unknown[], unmatched: [] as unknown[], closer: [] as string[], after: 0,
  matches: [] as { inquiryId: string; counterpart: 'angler' | 'guide'; counterpartId: string | null }[],
}))
vi.mock('@/lib/closer-sms/store', () => ({
  recordSmsInbound: vi.fn(async (_db: unknown, p: { occurredAt?: Date }) => { calls.inbound.push(p); return 'm1' }),
  recordSmsOptOut:  vi.fn(async (_db: unknown, p: unknown) => { calls.optOut.push(p); return true }),
}))
vi.mock('@/lib/supabase/queries', () => ({
  recordUnmatchedSms: vi.fn(async (_db: unknown, p: unknown) => { calls.unmatched.push(p) }),
}))
vi.mock('@/lib/inquiry-matcher', () => ({ matchInboundPhone: vi.fn(async () => calls.matches) }))
vi.mock('@/lib/closer-runtime', () => ({ closerOnInboundMessage: vi.fn(async (id: string, opts: { receivedAt: Date | null }) => { calls.closer.push(id); calls.receivedAt.push(opts.receivedAt); return null }) }))
vi.mock('next/server', async orig => ({
  ...(await orig<typeof import('next/server')>()),
  after: (fn: () => Promise<void>) => { calls.after++; void fn() },
}))

import { POST } from '../twilio-sms/route'

function request(params: Record<string, string>, opts: { sign?: string | null; url?: string; token?: string } = {}) {
  const sig = opts.sign !== undefined ? opts.sign : twilioSignature(opts.token ?? TOKEN, opts.url ?? URL_, params)
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded' }
  if (sig != null) headers['x-twilio-signature'] = sig
  return new Request(URL_, { method: 'POST', headers, body: new URLSearchParams(params).toString() })
}

const SMS = { From: '+14155552671', To: '+18885550123', Body: 'May 12 works', MessageSid: 'SM0001' }
const nothingStored = () => {
  expect(calls.inbound).toEqual([])
  expect(calls.optOut).toEqual([])
  expect(calls.unmatched).toEqual([])
  expect(calls.closer).toEqual([])
}

beforeEach(() => {
  calls.inbound = []; calls.receivedAt = []; calls.optOut = []; calls.unmatched = []; calls.closer = []; calls.after = 0
  calls.matches = [{ inquiryId: 'inq-1', counterpart: 'angler', counterpartId: null }]
  mockEnv.TWILIO_AUTH_TOKEN = TOKEN
  mockEnv.TWILIO_WEBHOOK_URL = undefined
})

describe('signature', () => {
  it('red: no signature header → 403, nothing stored', async () => {
    expect((await POST(request(SMS, { sign: null }))).status).toBe(403)
    nothingStored()
  })
  it('red: signed with another token → 403, nothing stored', async () => {
    expect((await POST(request(SMS, { token: 'someone-else' }))).status).toBe(403)
    nothingStored()
  })
  it('red: signed for another URL → 403, nothing stored', async () => {
    expect((await POST(request(SMS, { url: 'https://evil.example/api/webhooks/twilio-sms' }))).status).toBe(403)
    nothingStored()
  })
  it('red: a body changed after signing → 403', async () => {
    const sig = twilioSignature(TOKEN, URL_, SMS)
    expect((await POST(request({ ...SMS, Body: 'STOP' }, { sign: sig }))).status).toBe(403)
    nothingStored()
  })
  it('red: TWILIO_AUTH_TOKEN not set → 403 for everything', async () => {
    mockEnv.TWILIO_AUTH_TOKEN = undefined
    expect((await POST(request(SMS))).status).toBe(403)
    nothingStored()
  })
  it('TWILIO_WEBHOOK_URL, when set, is the URL checked', async () => {
    mockEnv.TWILIO_WEBHOOK_URL = 'https://fjordanglers.com/api/webhooks/twilio-sms'
    expect((await POST(request(SMS))).status).toBe(403)
    expect((await POST(request(SMS, { url: 'https://fjordanglers.com/api/webhooks/twilio-sms' }))).status).toBe(200)
  })
})

describe('routing', () => {
  it('a matched client SMS → stored once through the DB function, then the Closer runs; empty TwiML', async () => {
    const res = await POST(request(SMS))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/xml')
    expect(await res.text()).toContain('<Response></Response>')
    expect(calls.inbound).toEqual([expect.objectContaining({ inquiryId: 'inq-1', body: 'May 12 works', externalId: 'SM0001' })])
    expect(calls.after).toBe(1)
    await vi.waitFor(() => expect(calls.closer).toEqual(['inq-1']))
    // The turn knows when this SMS was stored, so a newer one can take over (one reply).
    expect(calls.receivedAt[0]).toEqual(calls.inbound[0]!.occurredAt)
  })

  it.each(['STOP', 'stop', ' Unsubscribe ', 'CANCEL'])('%s → opted out for good; no message row, no Closer turn', async body => {
    const res = await POST(request({ ...SMS, Body: body }))
    expect(res.status).toBe(200)
    expect(calls.optOut).toEqual([expect.objectContaining({ phone: '+14155552671', inquiryId: 'inq-1' })])
    expect(calls.inbound).toEqual([])
    expect(calls.closer).toEqual([])
  })

  it.each(['HELP', 'help', ' Help. ', 'INFO'])('%s → the fixed HELP text as TwiML; nothing stored, no Closer turn', async body => {
    const res = await POST(request({ ...SMS, Body: body }))
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('<?xml version="1.0" encoding="UTF-8"?><Response><Message>FjordAnglers: replies about your fishing trip inquiry. Contact: contact@fjordanglers.com. Reply STOP to opt out.</Message></Response>')
    nothingStored()
  })

  it('HELP from an unknown number is answered too', async () => {
    calls.matches = []
    expect(await (await POST(request({ ...SMS, Body: 'HELP' }))).text()).toContain('<Message>FjordAnglers: replies')
    nothingStored()
  })

  it('red: "I need help with dates" is a normal message — stored, the bot runs, no HELP text', async () => {
    const res = await POST(request({ ...SMS, Body: 'I need help with dates' }))
    expect(await res.text()).not.toContain('<Message>')
    expect(calls.inbound).toHaveLength(1)
  })

  it('red: HELP with a bad signature → 403, no HELP text', async () => {
    const res = await POST(request({ ...SMS, Body: 'HELP' }, { sign: null }))
    expect(res.status).toBe(403)
    expect(await res.text()).not.toContain('FjordAnglers')
  })

  it('"please stop the bot" is a normal message, not an opt-out keyword', async () => {
    await POST(request({ ...SMS, Body: 'please stop the bot' }))
    expect(calls.optOut).toEqual([])
    expect(calls.inbound).toHaveLength(1)
  })

  it('STOP from an unknown number → still opted out (no inquiry)', async () => {
    calls.matches = []
    await POST(request({ ...SMS, Body: 'STOP' }))
    expect(calls.optOut).toEqual([expect.objectContaining({ phone: '+14155552671', inquiryId: null })])
  })

  it('unknown number → unmatched_messages, no Closer turn', async () => {
    calls.matches = []
    expect((await POST(request(SMS))).status).toBe(200)
    expect(calls.unmatched).toEqual([{ from: '+14155552671', body: 'May 12 works', messageSid: 'SM0001' }])
    expect(calls.inbound).toEqual([])
    expect(calls.closer).toEqual([])
  })

  it('a guide-only match is not a client: unmatched, the bot does not answer guides', async () => {
    calls.matches = [{ inquiryId: 'inq-9', counterpart: 'guide', counterpartId: 'g1' }]
    await POST(request(SMS))
    expect(calls.unmatched).toHaveLength(1)
    expect(calls.closer).toEqual([])
  })
})
