import { describe, it, expect } from 'vitest'
import { summariseCloserThread } from './threads'

const ev = (type: string, payload: Record<string, unknown> | null = null, at = '2026-12-13T23:30:00Z') => ({ type, occurred_at: at, payload })

describe('summariseCloserThread', () => {
  it('turns only → open, counts SMS that went out', () => {
    const s = summariseCloserThread([ev('closer.turn_decided', { action: 'send', send_error: null }), ev('closer.turn_decided', { action: 'blocked' })])
    expect(s).toMatchObject({ state: 'open', smsSent: 1, optedOut: false })
  })
  it('a failed send is not counted', () => {
    expect(summariseCloserThread([ev('closer.turn_decided', { action: 'send', send_error: 'HTTP 400' })]).smsSent).toBe(0)
  })
  it('handoff → handed_over with the reason', () => {
    expect(summariseCloserThread([ev('closer.turn_decided', { action: 'handoff' }), ev('closer.handed_off', { reason: 'price_objection' })]))
      .toMatchObject({ state: 'handed_over', reason: 'price_objection' })
  })
  it('STOP → handed_over, opted out', () => {
    expect(summariseCloserThread([ev('closer.sms_opted_out', { keyword: 'STOP' })])).toMatchObject({ state: 'handed_over', optedOut: true, reason: 'client replied STOP' })
  })
  it('take-over wins over a handoff', () => {
    expect(summariseCloserThread([ev('closer.handed_off', { reason: 'complaint' }), ev('closer.human_took_over', { mode: 'take_over' })]).state).toBe('taken_over')
  })
})
