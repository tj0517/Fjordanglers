/**
 * FA-S.01 / FA-S.02 — the runtime: off by default; the night sweep starts the bot once; only US/CA
 * numbers; opt-out, take-over, handoff and the one bot hour silence it; a send failure is recorded.
 * Fake channel and model: nothing leaves the machine.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

const flags = vi.hoisted(() => ({
  CLOSER_SMS_ENABLED: 'off' as 'on' | 'off',
  EMAIL_AGENT_NIGHT_REPLIES: 'on' as 'on' | 'off',
  CLOSER_NIGHT_FROM_HOUR: 22, CLOSER_NIGHT_TO_HOUR: 8, CLOSER_NIGHT_TZ: 'Europe/Warsaw',
  CLOSER_DELAY_MINUTES: 15, CLOSER_ACTIVE_MINUTES: 60,
}))
vi.mock('@/lib/env', () => ({ env: flags }))

import { closerNightSweep, closerOnInboundMessage, emailAgentNightSilenced, type CloserDeps, type SweepDeps } from './closer-runtime'
import type { CloserInquiryRow, CloserThreadRow } from '@/lib/supabase/queries'
import type { CloserEventRow } from '@/lib/closer/thread'
import type { SilenceNotice } from '@/lib/closer-sms/notify'

// 00:10 Warsaw (winter, UTC+1) — inside the 22:00–08:00 window.
const CREATED = '2026-12-13T23:10:00Z'
const NIGHT_NOW = new Date('2026-12-13T23:30:00Z')   // 20 min later, 00:30 Warsaw
const US = '+14155552671'

const row: CloserInquiryRow = {
  id: 'i1', angler_name: 'Anna Nowak', angler_phone: US, trip_country: 'Iceland', trip_length: '1',
  brief: null, message: null, requested_dates: [], party_size: 2, created_at: CREATED,
  status: 'new', experience_page_id: null, trip_id: null, page_slug: null,
}

/** A shared world: what load() sees changes as turns emit events and send SMS (so races are real). */
function deps(over: Partial<SweepDeps> = {}, data: { row?: CloserInquiryRow; thread?: CloserThreadRow[]; events?: CloserEventRow[] } = {}) {
  const emitted: { type: string; payload: Record<string, unknown> }[] = []
  const sent: { to: string; body: string }[] = []
  const recorded: { inquiryId: string; externalId: string | null }[] = []
  const notices: SilenceNotice[] = []
  const r = data.row ?? row
  const world = { thread: [...(data.thread ?? [])], events: [...(data.events ?? [])] }
  const leases = new Map<string, string>()
  let clock = 0
  const d: SweepDeps = {
    load: vi.fn(async () => ({ row: r, pageTitle: null, thread: [...world.thread], events: [...world.events] })),
    emit: async e => {
      emitted.push({ type: e.type, payload: e.payload })
      world.events.push({ type: e.type, occurred_at: new Date().toISOString(), payload: e.payload })
    },
    channel: {
      canSendFreeform: () => true,
      send: async p => { await tick(); sent.push({ to: p.to, body: p.body }); return { externalId: 'SM1', threadKey: null } },
      parseInbound: () => null,
    },
    channelName: 'sms',
    recordSent: async p => {
      recorded.push({ inquiryId: p.inquiryId, externalId: p.externalId })
      world.thread.push({ direction: 'outbound', channel: 'sms', body: 'bot', drafted_by: 'closer', occurred_at: (over.now ?? (() => NIGHT_NOW))().toISOString() })
    },
    isOptedOut: async () => false,
    model: vi.fn(async () => { await tick(); return { action: 'send', text: 'Which date suits you?', asked: 'exact_date', extracted: {} } }),
    knowledge: async () => ({ destination: null, tone: [], smsRules: '' }),
    night: { fromHour: 22, toHour: 8, tz: 'Europe/Warsaw', delayMinutes: 15, activeMinutes: 60 },
    testNumbers: null,
    now: () => NIGHT_NOW,
    claim: vi.fn(async (id: string) => { await tick(); if (leases.has(id)) return null; const h = `h${++clock}`; leases.set(id, h); return h }),
    release: async (id, h) => { if (leases.get(id) === h) leases.delete(id) },
    settleMs: 0,
    busyRetries: 0,
    busyRetryMs: 0,
    sleep: async () => { await tick() },
    notify: vi.fn(async (n: SilenceNotice) => { notices.push(n) }),
    candidates: vi.fn(async () => [r]),
    skipReasons: async () => [],
    ...over,
  }
  return { d, emitted, sent, recorded, notices, world }
}

/** Lets other pending turns run (a real await point, as a DB call or the model would be). */
const tick = () => new Promise<void>(res => setTimeout(res, 1))

const inbound = (body: string, at: string): CloserThreadRow => ({ direction: 'inbound', channel: 'sms', body, drafted_by: null, occurred_at: at })
const botSms = (at: string): CloserThreadRow => ({ direction: 'outbound', channel: 'sms', body: 'Hi Anna, FjordAnglers assistant here. Which date?', drafted_by: 'closer', occurred_at: at })

beforeEach(() => { flags.CLOSER_SMS_ENABLED = 'off'; flags.EMAIL_AGENT_NIGHT_REPLIES = 'on' })

describe('kill switch', () => {
  it('CLOSER_SMS_ENABLED off (the default): the sweep loads nothing; nothing is sent or written', async () => {
    const { d, emitted, sent } = deps()
    expect(await closerNightSweep(d)).toBeNull()
    expect(d.load).not.toHaveBeenCalled()
    expect(d.candidates).not.toHaveBeenCalled()
    expect(emitted).toEqual([])
    expect(sent).toEqual([])
  })
  it('CLOSER_SMS_ENABLED off: a client SMS gets no reply, and tj is e-mailed', async () => {
    const { d, emitted, sent, notices } = deps({}, { thread: [inbound('Hello?', '2026-12-13T23:36:00Z')] })
    expect(await closerOnInboundMessage('i1', { receivedAt: null }, d)).toBeNull()
    expect(d.model).not.toHaveBeenCalled()
    expect(sent).toEqual([])
    expect(emitted).toEqual([])
    expect(notices).toEqual([expect.objectContaining({ clientName: 'Anna Nowak', messages: ['Hello?'], reason: expect.stringContaining('switched off') })])
  })
})

describe('night sweep → the first SMS', () => {
  beforeEach(() => { flags.CLOSER_SMS_ENABLED = 'on' })

  it('a US inquiry at night, 20 min old, no reply → one SMS to the E.164 number, stored, closer.turn_decided', async () => {
    const { d, emitted, sent, recorded } = deps()
    expect(await closerNightSweep(d)).toEqual({ started: ['i1'], skipped: [] })
    expect(sent).toEqual([{ to: US, body: 'Hi Anna, FjordAnglers assistant here. Which date suits you?' }])
    expect(recorded).toEqual([{ inquiryId: 'i1', externalId: 'SM1' }])
    expect(emitted).toEqual([{ type: 'closer.turn_decided', payload: expect.objectContaining({ kind: 'first', action: 'send', channel: 'sms', send_error: null }) }])
    expect(JSON.stringify(emitted)).not.toContain('Which date')   // no message text in events
    expect(JSON.stringify(emitted)).not.toContain('5552671')      // no phone number in events
  })

  it('red: in the daytime the sweep does nothing', async () => {
    const { d, sent } = deps({ now: () => new Date('2026-12-14T11:00:00Z') })   // 12:00 Warsaw
    expect(await closerNightSweep(d)).toEqual({ started: [], skipped: [] })
    expect(d.candidates).not.toHaveBeenCalled()
    expect(sent).toEqual([])
  })

  it('red: a daytime inquiry is not picked up at night', async () => {
    const { d, sent } = deps({}, { row: { ...row, created_at: '2026-12-13T20:50:00Z' } })   // 21:50 Warsaw
    const r = await closerNightSweep({ ...d, now: () => new Date('2026-12-13T21:10:00Z') })
    expect(r?.skipped).toEqual([{ inquiryId: 'i1', reason: 'not a night inquiry, or too fresh' }])
    expect(sent).toEqual([])
  })

  it('red: under 15 min old → not yet', async () => {
    const { d, sent } = deps({ now: () => new Date('2026-12-13T23:20:00Z') })
    expect((await closerNightSweep(d))?.skipped[0]?.reason).toBe('not a night inquiry, or too fresh')
    expect(sent).toEqual([])
  })

  it.each(['+48600100200', '+447700900123', null])('red: %s is not US/CA → stays on e-mail, no SMS, no turn', async phone => {
    const { d, sent, emitted } = deps({}, { row: { ...row, angler_phone: phone } })
    expect((await closerNightSweep(d))?.skipped).toEqual([{ inquiryId: 'i1', reason: 'no US/Canadian phone' }])
    expect(sent).toEqual([])
    expect(emitted).toEqual([])
  })

  it('red: a person replied within the 15 min → the bot stays out', async () => {
    const human: CloserThreadRow = { direction: 'outbound', channel: 'email', body: 'Hi Anna', drafted_by: 'admin', occurred_at: '2026-12-13T23:20:00Z' }
    const { d, sent } = deps({}, { thread: [human] })
    expect((await closerNightSweep(d))?.skipped[0]?.reason).toBe('a person has replied')
    expect(sent).toEqual([])
  })

  it("the e-mail agent's reply does not count as a person's", async () => {
    const agent: CloserThreadRow = { direction: 'outbound', channel: 'email', body: 'Hi Anna', drafted_by: 'agent', occurred_at: '2026-12-13T23:11:00Z' }
    const { d, sent } = deps({}, { thread: [agent] })
    expect((await closerNightSweep(d))?.started).toEqual(['i1'])
    expect(sent).toHaveLength(1)
  })

  it('red: a second sweep does not text again (closer.turn_decided already there)', async () => {
    const events = [{ type: 'closer.turn_decided', occurred_at: '2026-12-13T23:25:00Z', payload: { action: 'send', channel: 'sms' } }]
    const { d, sent } = deps({}, { events })
    expect((await closerNightSweep(d))?.skipped[0]?.reason).toBe('the bot has already run here')
    expect(sent).toEqual([])
  })

  it('red: a suspicious or repeat inquiry is skipped', async () => {
    const { d, sent } = deps({ skipReasons: async () => ['repeat submission from same e-mail within 24 h'] })
    expect((await closerNightSweep(d))?.skipped[0]?.reason).toBe('suspicious or repeat inquiry')
    expect(sent).toEqual([])
  })

  it('red: an opted-out phone never gets an SMS', async () => {
    const { d, sent, emitted } = deps({ isOptedOut: async () => true })
    await closerNightSweep(d)
    expect(sent).toEqual([])
    expect(emitted[0]!.payload).toMatchObject({ action: 'blocked', gate_reason: 'client opted out' })
  })

  it('red: CLOSER_SMS_TEST_NUMBERS set → any other number is skipped', async () => {
    const { d, sent, emitted } = deps({ testNumbers: ['+14155550000'] })
    await closerNightSweep(d)
    expect(sent).toEqual([])
    expect(emitted[0]!.payload).toMatchObject({ action: 'blocked', gate_reason: 'not on CLOSER_SMS_TEST_NUMBERS' })
  })

  it('a send failure is written to the event and nothing is stored as sent', async () => {
    const { d, emitted, recorded } = deps({
      channel: { canSendFreeform: () => true, send: async () => { throw new Error('[sms] Twilio HTTP 400 code 21211') }, parseInbound: () => null },
    })
    await closerNightSweep(d)
    expect(recorded).toEqual([])
    expect(emitted[0]!.payload).toMatchObject({ action: 'send', chars: 0, send_error: '[sms] Twilio HTTP 400 code 21211' })
  })
})

describe('inbound SMS → the next turn, only within the bot hour', () => {
  beforeEach(() => { flags.CLOSER_SMS_ENABLED = 'on' })

  it('the client answers 10 min after the first SMS → the bot replies', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-13T23:36:00Z')]
    const { d, sent } = deps({ now: () => new Date('2026-12-13T23:36:30Z'), model: vi.fn(async () => ({ action: 'send', text: 'Where will you stay?', asked: 'stay', extracted: { exact_date: '2027-05-12' } })) }, { thread })
    expect((await closerOnInboundMessage('i1', { receivedAt: null }, d))?.action).toBe('send')
    expect(sent).toHaveLength(1)
  })

  it('red: more than 60 min after the first SMS → silent, the thread waits for tj', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-14T00:40:00Z')]
    const { d, sent, emitted } = deps({ now: () => new Date('2026-12-14T00:40:30Z') }, { thread })
    expect((await closerOnInboundMessage('i1', { receivedAt: null }, d))?.action).toBe('blocked')
    expect(d.model).not.toHaveBeenCalled()
    expect(sent).toEqual([])
    expect(String(emitted[0]!.payload.gate_reason)).toContain('the thread waits for tj')
  })

  it('red: tj took the thread over → silent, model not called', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-13T23:36:00Z')]
    const events = [{ type: 'closer.human_took_over', occurred_at: '2026-12-13T23:30:00Z', payload: { mode: 'take_over' } }]
    const { d, sent, emitted } = deps({ now: () => new Date('2026-12-13T23:36:30Z') }, { thread, events })
    expect((await closerOnInboundMessage('i1', { receivedAt: null }, d))?.action).toBe('blocked')
    expect(d.model).not.toHaveBeenCalled()
    expect(sent).toEqual([])
    expect(emitted[0]!.payload).toMatchObject({ gate_reason: 'tj took the thread over' })
  })

  it('red: after STOP (closer.sms_opted_out) → silent', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('Hello?', '2026-12-13T23:36:00Z')]
    const events = [{ type: 'closer.sms_opted_out', occurred_at: '2026-12-13T23:30:00Z', payload: { keyword: 'STOP' } }]
    const { d, sent } = deps({ now: () => new Date('2026-12-13T23:36:30Z') }, { thread, events })
    expect((await closerOnInboundMessage('i1', { receivedAt: null }, d))?.gateReason).toBe('client opted out')
    expect(sent).toEqual([])
  })

  it('a handoff writes closer.handed_off with the reason and sends nothing', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('Too expensive for me', '2026-12-13T23:36:00Z')]
    const { d, emitted, sent } = deps({
      now: () => new Date('2026-12-13T23:36:30Z'),
      model: vi.fn(async () => ({ action: 'handoff', handoffReason: 'price_objection', extracted: {} })),
    }, { thread })
    await closerOnInboundMessage('i1', { receivedAt: null }, d)
    expect(sent).toEqual([])
    expect(emitted.map(e => e.type)).toEqual(['closer.turn_decided', 'closer.handed_off'])
    expect(emitted[1]!.payload).toEqual({ reason: 'price_objection' })
  })
})

// Kept for the console channel (CLOSER_CHANNEL=console, the default).
describe('console channel', () => {
  beforeEach(() => { flags.CLOSER_SMS_ENABLED = 'on' })
  it('prints, stores nothing as an SMS, the event says console', async () => {
    const { d, emitted, sent } = deps({ channelName: 'console', recordSent: null } as Partial<CloserDeps>)
    await closerNightSweep(d)
    expect(sent).toHaveLength(1)
    expect(emitted[0]!.payload).toMatchObject({ channel: 'console' })
  })
})

describe('e-mail agent night switch (EMAIL_AGENT_NIGHT_REPLIES)', () => {
  it("'on' (the default): the agent is never silenced", () => {
    expect(emailAgentNightSilenced(US, null, NIGHT_NOW)).toBe(false)
  })
  it("'off': silenced only for a US/CA phone inside the night window", () => {
    flags.EMAIL_AGENT_NIGHT_REPLIES = 'off'
    expect(emailAgentNightSilenced(US, null, NIGHT_NOW)).toBe(true)
    expect(emailAgentNightSilenced('(415) 555-2671', 'us', NIGHT_NOW)).toBe(true)   // as typed in the form
    expect(emailAgentNightSilenced('+48600100200', null, NIGHT_NOW)).toBe(false)
    expect(emailAgentNightSilenced('600100200', 'PL', NIGHT_NOW)).toBe(false)
    expect(emailAgentNightSilenced(null, null, NIGHT_NOW)).toBe(false)
    expect(emailAgentNightSilenced(US, null, new Date('2026-12-14T11:00:00Z'))).toBe(false)
  })
})

describe('no double sends (one turn at a time per inquiry)', () => {
  beforeEach(() => { flags.CLOSER_SMS_ENABLED = 'on' })

  it('two sweeps at the same moment on the same inquiry → one SMS', async () => {
    const { d, sent } = deps()
    const [a, b] = await Promise.all([closerNightSweep(d), closerNightSweep(d)])
    expect(sent).toHaveLength(1)
    expect([...a!.started, ...b!.started]).toEqual(['i1'])
    expect([...a!.skipped, ...b!.skipped]).toEqual([{ inquiryId: 'i1', reason: 'another bot turn is running on it' }])
  })

  it('a sweep after one has finished → still one SMS (the event is there)', async () => {
    const { d, sent } = deps()
    await closerNightSweep(d)
    expect((await closerNightSweep(d))?.skipped[0]?.reason).toBe('the bot has already run here')
    expect(sent).toHaveLength(1)
  })

  it('two client SMS 2 s apart → one reply, answering both', async () => {
    const at1 = '2026-12-13T23:36:00.000Z'
    const at2 = '2026-12-13T23:36:02.000Z'
    const { d, sent, world } = deps({
      now: () => new Date('2026-12-13T23:36:10Z'),
      settleMs: 8000,
      model: vi.fn(async () => { await tick(); return { action: 'send', text: 'Got it — where will you stay?', asked: 'stay', extracted: {} } }),
    }, { thread: [botSms('2026-12-13T23:26:00Z'), inbound('May 12', at1)] })
    const first = closerOnInboundMessage('i1', { receivedAt: new Date(at1) }, d)
    world.thread.push(inbound('for 2 anglers', at2))           // arrives while the first one settles
    const second = closerOnInboundMessage('i1', { receivedAt: new Date(at2) }, d)
    const [r1, r2] = await Promise.all([first, second])
    expect(sent).toHaveLength(1)
    expect(r1).toBeNull()                                    // stepped aside for the newer message
    expect(r2?.action).toBe('send')
  })

  it('two turns racing for one client SMS (e.g. a Twilio retry) → one reply', async () => {
    const at = '2026-12-13T23:36:00.000Z'
    const { d, sent } = deps({ now: () => new Date('2026-12-13T23:36:10Z'), busyRetries: 2 },
      { thread: [botSms('2026-12-13T23:26:00Z'), inbound('May 12', at)] })
    await Promise.all([
      closerOnInboundMessage('i1', { receivedAt: new Date(at) }, d),
      closerOnInboundMessage('i1', { receivedAt: new Date(at) }, d),
    ])
    expect(sent).toHaveLength(1)
  })

  it('the lease is released after a turn that throws', async () => {
    const { d } = deps({ model: vi.fn(async () => { throw new Error('model down') }) })
    const release = vi.spyOn(d, 'release')
    await closerNightSweep(d).catch(() => null)
    expect(release).toHaveBeenCalledTimes(1)
  })
})

describe('tj is e-mailed when a client SMS gets no bot reply', () => {
  beforeEach(() => { flags.CLOSER_SMS_ENABLED = 'on' })
  const at = '2026-12-14T00:40:00.000Z'

  it('red: bot hour over → e-mail with the name, the message and the reason', async () => {
    const { d, notices, sent } = deps({ now: () => new Date('2026-12-14T00:40:30Z') },
      { thread: [botSms('2026-12-13T23:26:00Z'), inbound('Still there?', at)] })
    await closerOnInboundMessage('i1', { receivedAt: new Date(at) }, d)
    expect(sent).toEqual([])
    expect(notices).toEqual([{ inquiryId: 'i1', clientName: 'Anna Nowak', messages: ['Still there?'], reason: expect.stringContaining('waits for tj') }])
  })

  it('red: taken over → e-mail', async () => {
    const { d, notices } = deps({ now: () => new Date('2026-12-13T23:36:30Z') }, {
      thread: [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-13T23:36:00Z')],
      events: [{ type: 'closer.human_took_over', occurred_at: '2026-12-13T23:30:00Z', payload: { mode: 'take_over' } }],
    })
    await closerOnInboundMessage('i1', { receivedAt: null }, d)
    expect(notices.map(n => n.reason)).toEqual(['tj took the thread over'])
  })

  it('red: handed over (earlier, or in this turn) → e-mail', async () => {
    const earlier = deps({ now: () => new Date('2026-12-13T23:36:30Z') }, {
      thread: [botSms('2026-12-13T23:26:00Z'), inbound('Hello?', '2026-12-13T23:36:00Z')],
      events: [{ type: 'closer.handed_off', occurred_at: '2026-12-13T23:30:00Z', payload: { reason: 'complaint' } }],
    })
    await closerOnInboundMessage('i1', { receivedAt: null }, earlier.d)
    expect(earlier.notices.map(n => n.reason)).toEqual(['handed off to a person'])

    const now = deps({
      now: () => new Date('2026-12-13T23:36:30Z'),
      model: vi.fn(async () => ({ action: 'handoff', handoffReason: 'price_objection', extracted: {} })),
    }, { thread: [botSms('2026-12-13T23:26:00Z'), inbound('Too expensive', '2026-12-13T23:36:00Z')] })
    await closerOnInboundMessage('i1', { receivedAt: null }, now.d)
    expect(now.notices.map(n => n.reason)).toEqual(['the bot handed the thread over (price_objection)'])
  })

  it('red: the SMS failed to send → e-mail', async () => {
    const { d, notices } = deps({
      now: () => new Date('2026-12-13T23:36:30Z'),
      channel: { canSendFreeform: () => true, send: async () => { throw new Error('[sms] Twilio HTTP 400 code 21610') }, parseInbound: () => null },
    }, { thread: [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-13T23:36:00Z')] })
    await closerOnInboundMessage('i1', { receivedAt: null }, d)
    expect(notices[0]?.reason).toContain('failed to send')
  })

  it('only the messages since FA last wrote are quoted', async () => {
    const { d, notices } = deps({ now: () => new Date('2026-12-14T00:40:30Z') }, {
      thread: [inbound('first ask', '2026-12-13T23:20:00Z'), botSms('2026-12-13T23:26:00Z'), inbound('one', '2026-12-14T00:39:00Z'), inbound('two', at)],
    })
    await closerOnInboundMessage('i1', { receivedAt: null }, d)
    expect(notices[0]?.messages).toEqual(['one', 'two'])
  })

  it('no e-mail when the bot answers, or when the message is already answered', async () => {
    const answered = deps({ now: () => new Date('2026-12-13T23:36:30Z') },
      { thread: [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-13T23:36:00Z')] })
    await closerOnInboundMessage('i1', { receivedAt: null }, answered.d)
    expect(answered.sent).toHaveLength(1)
    expect(answered.notices).toEqual([])

    const nothingWaiting = deps({ now: () => new Date('2026-12-13T23:40:00Z') },
      { thread: [inbound('May 12', '2026-12-13T23:36:00Z'), botSms('2026-12-13T23:37:00Z')] })
    await closerOnInboundMessage('i1', { receivedAt: null }, nothingWaiting.d)
    expect(nothingWaiting.notices).toEqual([])
  })

  it('the lease stays held past the retries → tj is e-mailed rather than the message being dropped', async () => {
    const { d, notices, sent } = deps({ claim: vi.fn(async () => null), busyRetries: 2 },
      { thread: [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-13T23:36:00Z')] })
    await closerOnInboundMessage('i1', { receivedAt: null }, d)
    expect(d.claim).toHaveBeenCalledTimes(3)
    expect(sent).toEqual([])
    expect(notices.map(n => n.reason)).toEqual(['another bot turn on this thread was still running'])
  })
})
