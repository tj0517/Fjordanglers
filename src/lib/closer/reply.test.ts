/**
 * FA-S.01 — the shape of the model's answer. Anything not exactly a decision is rejected
 * (and turn.ts hands the thread to a person).
 */

import { describe, it, expect } from 'vitest'
import { parseCloserDecision } from './reply'

describe('parseCloserDecision', () => {
  it('accepts a send with text and extracted fields', () => {
    const d = parseCloserDecision({ action: 'send', text: 'Which date?', asked: 'exact_date', extracted: { anglers: 2, month: '2027-05' } })
    expect(d).toMatchObject({ action: 'send', text: 'Which date?', asked: 'exact_date', extracted: { anglers: 2, month: '2027-05' } })
  })

  it('accepts a handoff with a known reason and no text', () => {
    expect(parseCloserDecision({ action: 'handoff', handoffReason: 'complaint', extracted: {} }).handoffReason).toBe('complaint')
  })

  it('accepts a wait', () => {
    expect(parseCloserDecision({ action: 'wait', extracted: {} }).action).toBe('wait')
  })

  it('a malformed extracted field is dropped to null, not fatal', () => {
    const d = parseCloserDecision({ action: 'wait', extracted: { anglers: 'two', days: 0, stay: '' } })
    expect(d.extracted).toEqual({ anglers: null, days: null, stay: null })
  })

  it.each([
    ['send without text', { action: 'send', extracted: {} }],
    ['send with blank text', { action: 'send', text: '  ', extracted: {} }],
    ['send without asked (tj 2026-12-13: every send says what it asks)', { action: 'send', text: 'Which date?', extracted: {} }],
    ['send asking an unknown topic', { action: 'send', text: 'Which date?', asked: 'price_accepted', extracted: {} }],
    ['handoff without a reason', { action: 'handoff', extracted: {} }],
    ['an unknown handoff reason', { action: 'handoff', handoffReason: 'bored', extracted: {} }],
    ['an unknown action', { action: 'call', extracted: {} }],
    ['no extracted', { action: 'wait' }],
    ['not an object', 'send'],
    ['null', null],
  ])('red: rejects %s', (_label, raw) => {
    expect(() => parseCloserDecision(raw)).toThrow()
  })
})
