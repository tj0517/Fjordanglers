/** Silence counters and the thresholds of "Do odezwania się dziś" (FA-A.25). Pure. */
import { describe, expect, it } from 'vitest'
import { FOLLOW_UP_THRESHOLDS, followUpReason, NO_SILENCE, silenceOf, warsawDayOf, type LastMessage } from './follow-up'
import { STATUSES } from './state'

const TODAY = '2026-12-21'
const CREATED = '2026-12-01T10:00:00Z'
const ours = (at: string): LastMessage => ({ direction: 'outbound', occurred_at: at })
const theirs = (at: string): LastMessage => ({ direction: 'inbound', occurred_at: at })
const silence = (over: Partial<Parameters<typeof silenceOf>[0]>) =>
  silenceOf({ phase: 'offer_presented', createdAt: CREATED, lastWithClient: null, lastWithGuide: null, today: TODAY, ...over })

describe('client silence', () => {
  it('our message unanswered for 4 days → 4', () => {
    expect(silence({ lastWithClient: ours('2026-12-17T09:00:00Z') }).client).toBe(4)
  })

  it('our message today → 0 (tj, 2026-12-21: "0 dni" is shown)', () => {
    expect(silence({ lastWithClient: ours('2026-12-21T07:00:00Z') }).client).toBe(0)
  })

  it('the client wrote last → no client counter', () => {
    expect(silence({ lastWithClient: theirs('2026-12-10T09:00:00Z') }).client).toBeNull()
  })

  it('no messages → counted from creation (20 days), except in New, where we owe the reply', () => {
    expect(silence({ phase: 'qualifying' }).client).toBe(20)
    expect(silence({ phase: 'new' }).client).toBeNull()
  })

  it('days are Warsaw calendar days: 23:30 UTC on the 16th is already the 17th in Warsaw', () => {
    expect(warsawDayOf('2026-12-16T23:30:00Z')).toBe('2026-12-17')
    expect(silence({ lastWithClient: ours('2026-12-16T23:30:00Z') }).client).toBe(4)
  })
})

describe('guide silence', () => {
  it('our message to the guide unanswered for 2 days → 2', () => {
    expect(silence({ lastWithGuide: ours('2026-12-19T12:00:00Z') }).guide).toBe(2)
  })

  it('the guide wrote last → no guide counter', () => {
    expect(silence({ lastWithGuide: theirs('2026-12-19T12:00:00Z') }).guide).toBeNull()
  })

  it('no message to or from a guide → no guide counter, even in Waiting guide (tj, 2026-12-21)', () => {
    expect(silence({ phase: 'waiting_guide' }).guide).toBeNull()
  })

  it('counts on its own, next to the client side', () => {
    expect(silence({ lastWithClient: ours('2026-12-18T09:00:00Z'), lastWithGuide: ours('2026-12-20T09:00:00Z') }))
      .toEqual({ client: 3, guide: 1 })
  })
})

describe('closed and postponed phases have no counters', () => {
  it.each(['paid', 'completed', 'lost', 'cancelled', 'postponed', 'handed_over'])('%s', phase => {
    expect(silence({ phase, lastWithClient: ours('2026-11-01T09:00:00Z'), lastWithGuide: ours('2026-11-01T09:00:00Z') })).toEqual(NO_SILENCE)
  })
})

describe('thresholds of "Do odezwania się dziś"', () => {
  it('the table holds the values approved on 2026-12-21, one row per phase', () => {
    expect(Object.keys(FOLLOW_UP_THRESHOLDS).sort()).toEqual([...STATUSES].sort())
    expect(FOLLOW_UP_THRESHOLDS).toMatchObject({
      new:              { now: true },
      qualifying:       { side: 'client', days: 2 },
      waiting_guide:    { side: 'guide', days: 1 },
      offer_presented:  { side: 'client', days: 3 },
      awaiting_payment: { side: 'client', days: 2 },
    })
  })

  it.each([
    ['qualifying', 'client', 2],
    ['waiting_guide', 'guide', 1],
    ['offer_presented', 'client', 3],
    ['awaiting_payment', 'client', 2],
  ] as const)('%s: %s silent %i days is listed, one day less is not', (phase, side, days) => {
    const at = (n: number) => followUpReason({ phase, silence: { ...NO_SILENCE, [side]: n }, returnedToday: false })
    expect(at(days - 1)).toBeNull()
    expect(at(days)).toBe('silence')
  })

  it('the other side\'s silence does not count: Waiting guide with the client silent 10 days', () => {
    expect(followUpReason({ phase: 'waiting_guide', silence: { client: 10, guide: null }, returnedToday: false })).toBeNull()
    expect(followUpReason({ phase: 'offer_presented', silence: { client: null, guide: 10 }, returnedToday: false })).toBeNull()
  })

  it('New is listed at once', () => {
    expect(followUpReason({ phase: 'new', silence: NO_SILENCE, returnedToday: false })).toBe('new')
  })

  it('back from Postponed today is listed whatever the silence, and says so', () => {
    expect(followUpReason({ phase: 'offer_presented', silence: NO_SILENCE, returnedToday: true })).toBe('returned')
  })

  it.each(['paid', 'completed', 'lost', 'cancelled', 'postponed', 'handed_over'])('%s is never listed', phase => {
    expect(followUpReason({ phase, silence: { client: 99, guide: 99 }, returnedToday: true })).toBeNull()
  })
})
