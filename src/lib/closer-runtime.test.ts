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

// 00:10 Warsaw (winter, UTC+1) — inside the 22:00–08:00 window.
const CREATED = '2026-12-13T23:10:00Z'
const NIGHT_NOW = new Date('2026-12-13T23:30:00Z')   // 20 min later, 00:30 Warsaw
const US = '+14155552671'

const row: CloserInquiryRow = {
  id: 'i1', angler_name: 'Anna Nowak', angler_phone: US, trip_country: 'Iceland', trip_length: '1',
  brief: null, message: null, requested_dates: [], party_size: 2, created_at: CREATED,
  status: 'new', experience_page_id: null, trip_id: null, page_slug: null,
}

function deps(over: Partial<SweepDeps> = {}, data: { row?: CloserInquiryRow; thread?: CloserThreadRow[]; events?: CloserEventRow[] } = {}) {
  const emitted: { type: string; payload: Record<string, unknown> }[] = []
  const sent: { to: string; body: string }[] = []
  const recorded: { inquiryId: string; externalId: string | null }[] = []
  const r = data.row ?? row
  const d: SweepDeps = {
    load: vi.fn(async () => ({ row: r, pageTitle: null, thread: data.thread ?? [], events: data.events ?? [] })),
    emit: async e => { emitted.push({ type: e.type, payload: e.payload }) },
    channel: { canSendFreeform: () => true, send: async p => { sent.push({ to: p.to, body: p.body }); return { externalId: 'SM1', threadKey: null } }, parseInbound: () => null },
    channelName: 'sms',
    recordSent: async p => { recorded.push({ inquiryId: p.inquiryId, externalId: p.externalId }) },
    isOptedOut: async () => false,
    model: vi.fn(async () => ({ action: 'send', text: 'Which date suits you?', asked: 'exact_date', extracted: {} })),
    knowledge: async () => ({ destination: null, tone: [], smsRules: '' }),
    night: { fromHour: 22, toHour: 8, tz: 'Europe/Warsaw', delayMinutes: 15, activeMinutes: 60 },
    testNumbers: null,
    now: () => NIGHT_NOW,
    candidates: vi.fn(async () => [r]),
    skipReasons: async () => [],
    ...over,
  }
  return { d, emitted, sent, recorded }
}

const inbound = (body: string, at: string): CloserThreadRow => ({ direction: 'inbound', channel: 'sms', body, drafted_by: null, occurred_at: at })
const botSms = (at: string): CloserThreadRow => ({ direction: 'outbound', channel: 'sms', body: 'Hi Anna, FjordAnglers assistant here. Which date?', drafted_by: 'closer', occurred_at: at })

beforeEach(() => { flags.CLOSER_SMS_ENABLED = 'off'; flags.EMAIL_AGENT_NIGHT_REPLIES = 'on' })

describe('kill switch', () => {
  it('CLOSER_SMS_ENABLED off (the default): nothing is loaded, called, sent or written', async () => {
    const { d, emitted, sent } = deps()
    expect(await closerNightSweep(d)).toBeNull()
    expect(await closerOnInboundMessage('i1', d)).toBeNull()
    expect(d.load).not.toHaveBeenCalled()
    expect(d.candidates).not.toHaveBeenCalled()
    expect(emitted).toEqual([])
    expect(sent).toEqual([])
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
    expect((await closerOnInboundMessage('i1', d))?.action).toBe('send')
    expect(sent).toHaveLength(1)
  })

  it('red: more than 60 min after the first SMS → silent, the thread waits for tj', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-14T00:40:00Z')]
    const { d, sent, emitted } = deps({ now: () => new Date('2026-12-14T00:40:30Z') }, { thread })
    expect((await closerOnInboundMessage('i1', d))?.action).toBe('blocked')
    expect(d.model).not.toHaveBeenCalled()
    expect(sent).toEqual([])
    expect(String(emitted[0]!.payload.gate_reason)).toContain('the thread waits for tj')
  })

  it('red: tj took the thread over → silent, model not called', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('May 12', '2026-12-13T23:36:00Z')]
    const events = [{ type: 'closer.human_took_over', occurred_at: '2026-12-13T23:30:00Z', payload: { mode: 'take_over' } }]
    const { d, sent, emitted } = deps({ now: () => new Date('2026-12-13T23:36:30Z') }, { thread, events })
    expect((await closerOnInboundMessage('i1', d))?.action).toBe('blocked')
    expect(d.model).not.toHaveBeenCalled()
    expect(sent).toEqual([])
    expect(emitted[0]!.payload).toMatchObject({ gate_reason: 'tj took the thread over' })
  })

  it('red: after STOP (closer.sms_opted_out) → silent', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('Hello?', '2026-12-13T23:36:00Z')]
    const events = [{ type: 'closer.sms_opted_out', occurred_at: '2026-12-13T23:30:00Z', payload: { keyword: 'STOP' } }]
    const { d, sent } = deps({ now: () => new Date('2026-12-13T23:36:30Z') }, { thread, events })
    expect((await closerOnInboundMessage('i1', d))?.gateReason).toBe('client opted out')
    expect(sent).toEqual([])
  })

  it('a handoff writes closer.handed_off with the reason and sends nothing', async () => {
    const thread = [botSms('2026-12-13T23:26:00Z'), inbound('Too expensive for me', '2026-12-13T23:36:00Z')]
    const { d, emitted, sent } = deps({
      now: () => new Date('2026-12-13T23:36:30Z'),
      model: vi.fn(async () => ({ action: 'handoff', handoffReason: 'price_objection', extracted: {} })),
    }, { thread })
    await closerOnInboundMessage('i1', d)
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
