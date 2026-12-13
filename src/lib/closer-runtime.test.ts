/**
 * FA-S.01 — the wiring points: off by default; on, one turn → console + events, nothing sent.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

const flags = vi.hoisted(() => ({ CLOSER_SMS_ENABLED: 'off' as 'on' | 'off' }))
vi.mock('@/lib/env', () => ({ env: flags }))

import { closerOnInboundMessage, closerOnInquiryCreated, type CloserDeps } from './closer-runtime'
import type { CloserInquiryRow } from '@/lib/supabase/queries'

const row: CloserInquiryRow = {
  id: 'i1', angler_name: 'Anna Nowak', angler_phone: '+48600100200', trip_country: 'Iceland', trip_length: '1',
  brief: null, message: null, requested_dates: [], party_size: 2, created_at: '2026-12-13T10:00:00Z',
  status: 'new', experience_page_id: null, trip_id: null, page_slug: null,
}

function deps(over: Partial<CloserDeps> = {}) {
  const emitted: { type: string; payload: Record<string, unknown> }[] = []
  const sent: string[] = []
  const d: CloserDeps = {
    load: vi.fn(async () => ({ row, pageTitle: null, thread: [], events: [] })),
    emit: async e => { emitted.push({ type: e.type, payload: e.payload }) },
    channel: { canSendFreeform: () => true, send: async p => { sent.push(p.body); return { externalId: null, threadKey: null } }, parseInbound: () => null },
    channelName: 'console',
    model: async () => ({ action: 'send', text: "Hi Anna, I'm the FjordAnglers assistant; a person from our team sends the offer. Which date suits you?", extracted: {} }),
    knowledge: async () => ({ destination: null, tone: [], smsRules: '' }),
    now: () => new Date('2026-12-13T10:01:00Z'),
    ...over,
  }
  return { d, emitted, sent }
}

beforeEach(() => { flags.CLOSER_SMS_ENABLED = 'off' })

describe('closer runtime', () => {
  it('flag off (the default): nothing is loaded, called or written', async () => {
    const { d, emitted, sent } = deps()
    expect(await closerOnInquiryCreated('i1', d)).toBeNull()
    expect(await closerOnInboundMessage('i1', d)).toBeNull()
    expect(d.load).not.toHaveBeenCalled()
    expect(emitted).toEqual([])
    expect(sent).toEqual([])
  })

  it('flag on: a new inquiry runs the first turn → printed to the channel + closer.turn_decided', async () => {
    flags.CLOSER_SMS_ENABLED = 'on'
    const { d, emitted, sent } = deps()
    const r = await closerOnInquiryCreated('i1', d)
    expect(r?.action).toBe('send')
    expect(sent).toHaveLength(1)
    expect(emitted).toEqual([{ type: 'closer.turn_decided', payload: expect.objectContaining({ kind: 'first', action: 'send', channel: 'console' }) }])
    expect(JSON.stringify(emitted)).not.toContain('Which date')  // no message text in events
  })

  it('flag on: a handoff writes closer.handed_off with the reason', async () => {
    flags.CLOSER_SMS_ENABLED = 'on'
    const thread = [{ direction: 'inbound' as const, channel: 'email', body: 'Too expensive for me', drafted_by: null, occurred_at: '2026-12-13T11:00:00Z' }]
    const { d, emitted, sent } = deps({
      load: vi.fn(async () => ({ row, pageTitle: null, thread, events: [] })),
      model: async () => ({ action: 'handoff', handoffReason: 'price_objection', extracted: {} }),
    })
    await closerOnInboundMessage('i1', d)
    expect(sent).toEqual([])
    expect(emitted.map(e => e.type)).toEqual(['closer.turn_decided', 'closer.handed_off'])
    expect(emitted[1]!.payload).toEqual({ reason: 'price_objection' })
  })

  it('flag on: after a handoff event the bot stays silent (blocked, model not called)', async () => {
    flags.CLOSER_SMS_ENABLED = 'on'
    const model = vi.fn()
    const thread = [{ direction: 'inbound' as const, channel: 'email', body: 'Hello?', drafted_by: null, occurred_at: '2026-12-13T12:00:00Z' }]
    const events = [{ type: 'closer.handed_off', occurred_at: '2026-12-13T11:30:00Z', payload: { reason: 'complaint' } }]
    const { d, emitted } = deps({ load: vi.fn(async () => ({ row, pageTitle: null, thread, events })), model })
    const r = await closerOnInboundMessage('i1', d)
    expect(r?.action).toBe('blocked')
    expect(model).not.toHaveBeenCalled()
    expect(emitted[0]!.payload).toMatchObject({ action: 'blocked', gate_reason: 'handed off to a person' })
  })

  it('flag on: no phone → blocked, nothing printed', async () => {
    flags.CLOSER_SMS_ENABLED = 'on'
    const { d, sent, emitted } = deps({ load: vi.fn(async () => ({ row: { ...row, angler_phone: null }, pageTitle: null, thread: [], events: [] })) })
    expect((await closerOnInquiryCreated('i1', d))?.gateReason).toBe('no phone number on the inquiry')
    expect(sent).toEqual([])
    expect(emitted[0]!.payload).toMatchObject({ action: 'blocked' })
  })
})
