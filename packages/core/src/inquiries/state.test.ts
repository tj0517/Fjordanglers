import { describe, it, expect } from 'vitest'
import { warsawToday } from './dates'
import type { EventClient } from '../events/emit'
import {
  ALLOWED_TRANSITIONS,
  STATUSES,
  TransitionError,
  canTransition,
  canonicalStatus,
  isInquiryStatus,
  isLostReasonCode,
  LOST_REASON_CODE_KEYS,
  LOST_REASON_LABELS,
  nextStatuses,
  stageReachedFor,
  transition,
  type InquiryStatus,
} from './state'

// ─── Fake client ──────────────────────────────────────────────────────────────
//
// Enough of the Supabase query builder for transition(): one inquiries row, an
// append-only list of events, and the compare-and-set on status.

interface Postponed {
  postponed_until:           string | null
  postponed_from:            string | null
  postponed_client_wrote_at: string | null
}

interface FakeState {
  status:  string
  patches: Record<string, unknown>[]
  events:  Record<string, unknown>[]
  failEventTypes: string[]
}

const NOT_POSTPONED: Postponed = { postponed_until: null, postponed_from: null, postponed_client_wrote_at: null }

function fakeClient(initialStatus: string, failEventTypes: string[] = [], postponed: Postponed = NOT_POSTPONED) {
  const state: FakeState = { status: initialStatus, patches: [], events: [], failEventTypes }

  const client = {
    from(table: string) {
      if (table === 'inquiry_events') {
        return {
          insert(row: Record<string, unknown>) {
            if (state.failEventTypes.includes(row.type as string)) {
              return {
                select: () => ({
                  single: async () => ({ data: null, error: { message: 'insert blocked by test' } }),
                }),
              }
            }
            state.events.push(row)
            return {
              select: () => ({
                single: async () => ({ data: { id: `event-${state.events.length}` }, error: null }),
              }),
            }
          },
        }
      }

      // table === 'inquiries'
      return {
        select: () => ({
          eq: (_col: string, _val: string) => ({
            maybeSingle: async () => ({ data: { id: 'inq-1', status: state.status, ...postponed }, error: null }),
          }),
        }),
        update: (patch: Record<string, unknown>) => ({
          eq: (_idCol: string, _id: string) => ({
            eq: (_statusCol: string, expected: string) => {
              // Compare-and-set, run either through .select().maybeSingle() (the
              // transition itself) or by awaiting the builder (the rollback).
              const run = async () => {
                if (state.status !== expected) return { data: null, error: null }
                state.status = patch.status as string
                state.patches.push(patch)
                return { data: { id: 'inq-1' }, error: null }
              }
              return {
                select: () => ({ maybeSingle: run }),
                then: (
                  resolve: (v: unknown) => unknown,
                  reject: (e: unknown) => unknown,
                ) => run().then(resolve, reject),
              }
            },
          }),
        }),
      }
    },
  }

  return { client: client as unknown as EventClient, state }
}

const admin = { kind: 'admin' as const, id: 'admin-uid' }

// ─── The transition table ─────────────────────────────────────────────────────

describe('ALLOWED_TRANSITIONS', () => {
  it('lists every status as a key and never names an unknown one', () => {
    expect(Object.keys(ALLOWED_TRANSITIONS).sort()).toEqual([...STATUSES].sort())
    for (const targets of Object.values(ALLOWED_TRANSITIONS)) {
      for (const target of targets) expect(isInquiryStatus(target)).toBe(true)
    }
  })

  it('paid is reachable only from awaiting_payment, and awaiting_payment only from offer_presented', () => {
    const sourcesOf = (to: InquiryStatus) =>
      STATUSES.filter(from => ALLOWED_TRANSITIONS[from].includes(to))

    expect(sourcesOf('paid')).toEqual(['awaiting_payment'])
    expect(sourcesOf('awaiting_payment')).toEqual(['offer_presented'])
  })

  it('completed is reachable only from paid; handed over is not a phase (FA-A.20)', () => {
    expect(STATUSES.filter(from => ALLOWED_TRANSITIONS[from].includes('completed'))).toEqual(['paid'])
    expect(isInquiryStatus('handed_over')).toBe(false)
    expect(canTransition('paid', 'handed_over')).toBe(false)
  })

  it('a row that still holds handed_over behaves as paid (FA-A.20)', () => {
    expect(canonicalStatus('handed_over')).toBe('paid')
    expect(nextStatuses('handed_over')).toEqual(nextStatuses('paid'))
  })

  it('postponed: from every phase before payment, and from nowhere else (FA-A.20)', () => {
    expect(STATUSES.filter(from => canTransition(from, 'postponed'))).toEqual(
      ['new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment'],
    )
  })

  it('postponed returns to the phase it came from, or is lost / cancelled — nothing else (FA-A.20)', () => {
    for (const from of ['new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment']) {
      expect(nextStatuses('postponed', from)).toEqual([from, 'lost', 'cancelled'])
    }
    expect(nextStatuses('postponed')).toEqual(['lost', 'cancelled'])
  })

  it('a new inquiry with a complete brief can go straight to the guide', () => {
    expect(canTransition('new', 'waiting_guide')).toBe(true)
    expect(canTransition('new', 'qualifying')).toBe(true)
    // …but not past the guide: an offer still has to be presented first.
    expect(canTransition('new', 'offer_presented')).toBe(false)
    expect(canTransition('new', 'awaiting_payment')).toBe(false)
  })

  it('the middle of the process loops in both directions', () => {
    expect(canTransition('offer_presented', 'waiting_guide')).toBe(true)
    expect(canTransition('waiting_guide', 'offer_presented')).toBe(true)
    expect(canTransition('waiting_guide', 'qualifying')).toBe(true)
    expect(canTransition('qualifying', 'waiting_guide')).toBe(true)
  })

  it('terminal statuses have no way out', () => {
    expect(nextStatuses('completed')).toEqual([])
    expect(nextStatuses('cancelled')).toEqual([])
  })

  // FA-1.76 (tj D5 a) — the angler comes back; lost re-enters the loop and nowhere else.
  it('lost is restored into the loop only — qualifying, waiting_guide, offer_presented', () => {
    expect([...nextStatuses('lost')].sort()).toEqual(['offer_presented', 'qualifying', 'waiting_guide'])
  })

  it.each([
    ['lost',            'awaiting_payment'],
    ['lost',            'paid'],
    ['lost',            'postponed'],
    ['paid',            'postponed'],
    ['postponed',       'paid'],
    ['lost',            'completed'],
    ['lost',            'new'],
    ['lost',            'cancelled'],
    ['cancelled',       'qualifying'],
    ['cancelled',       'lost'],
    ['offer_presented', 'paid'],
  ] as const)('rejects %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false)
  })

  it('every non-terminal status can be lost or cancelled', () => {
    for (const status of STATUSES) {
      if (nextStatuses(status).length === 0 || status === 'lost') continue
      expect(canTransition(status, 'lost')).toBe(true)
      expect(canTransition(status, 'cancelled')).toBe(true)
    }
  })

  it('a legacy status value has no allowed transitions', () => {
    expect(nextStatuses('deposit_paid')).toEqual([])
    expect(canTransition('deposit_paid', 'completed')).toBe(false)
  })
})

describe('stageReachedFor', () => {
  it('maps the funnel and leaves lost/cancelled where they were', () => {
    expect(stageReachedFor('new')).toBe('inquiry')
    expect(stageReachedFor('offer_presented')).toBe('offer_sent')
    expect(stageReachedFor('awaiting_payment')).toBe('offer_sent')
    expect(stageReachedFor('paid')).toBe('deposit_paid')
    expect(stageReachedFor('postponed')).toBeNull()
    expect(stageReachedFor('completed')).toBe('completed')
    expect(stageReachedFor('lost')).toBeNull()
    expect(stageReachedFor('cancelled')).toBeNull()
  })
})

// ─── transition() ─────────────────────────────────────────────────────────────

describe('transition()', () => {
  it('rejects qualifying → paid and changes nothing', async () => {
    const { client, state } = fakeClient('qualifying')

    await expect(transition(client, 'inq-1', 'paid', { actor: admin }))
      .rejects.toThrow(TransitionError)

    expect(state.status).toBe('qualifying')
    expect(state.events).toHaveLength(0)
  })

  it('allows offer_presented → waiting_guide', async () => {
    const { client, state } = fakeClient('offer_presented')

    const result = await transition(client, 'inq-1', 'waiting_guide', { actor: admin })

    expect(result).toEqual({ from: 'offer_presented', to: 'waiting_guide' })
    expect(state.status).toBe('waiting_guide')
  })

  it('writes exactly one status.changed, with from/to, actor and source', async () => {
    const { client, state } = fakeClient('new')

    await transition(client, 'inq-1', 'qualifying', { actor: admin, reason: 'asked for dates' })

    expect(state.events).toHaveLength(1)
    expect(state.events[0]).toMatchObject({
      type:        'status.changed',
      from_status: 'new',
      to_status:   'qualifying',
      actor_kind:  'admin',
      actor_id:    'admin-uid',
      source:      'app',
      channel:     'app',
      payload:     { reason: 'asked for dates' },
    })
  })

  it('carries the source through for a webhook', async () => {
    const { client, state } = fakeClient('awaiting_payment')

    await transition(client, 'inq-1', 'paid', {
      actor: { kind: 'system' }, source: 'webhook', channel: 'stripe',
    })

    expect(state.events).toHaveLength(1)
    expect(state.events[0]).toMatchObject({ source: 'webhook', channel: 'stripe', actor_kind: 'system' })
  })

  it('refuses to mark an inquiry lost without a reason code', async () => {
    const { client, state } = fakeClient('qualifying')

    await expect(transition(client, 'inq-1', 'lost', { actor: admin }))
      .rejects.toThrow(/loss reason is required/i)

    expect(state.status).toBe('qualifying')
    expect(state.events).toHaveLength(0)
  })

  it('writes status.changed and inquiry.lost when losing an inquiry', async () => {
    const { client, state } = fakeClient('waiting_guide')

    await transition(client, 'inq-1', 'lost', {
      actor: admin, lostReasonCode: 'no_guide', lostReason: 'nobody free in week 34',
    })

    expect(state.events.map(e => e.type)).toEqual(['status.changed', 'inquiry.lost'])
    expect(state.events[1]).toMatchObject({
      payload: { lost_reason_code: 'no_guide', note: 'nobody free in week 34' },
    })
    expect(state.patches[0]).toMatchObject({ lost_reason_code: 'no_guide' })
  })

  it('does not advance stage_reached for lost', async () => {
    const { client, state } = fakeClient('offer_presented')

    await transition(client, 'inq-1', 'lost', { actor: admin, lostReasonCode: 'price' })

    expect(state.patches[0]).not.toHaveProperty('stage_reached')
  })

  it('rolls the status back when the event cannot be written', async () => {
    const { client, state } = fakeClient('new', ['status.changed'])

    await expect(transition(client, 'inq-1', 'qualifying', { actor: admin }))
      .rejects.toThrow(/rolled back/i)

    expect(state.events).toHaveLength(0)
    // last patch is the rollback back to 'new'
    expect(state.patches.at(-1)).toMatchObject({ status: 'new' })
  })

  it.each(['qualifying', 'waiting_guide', 'offer_presented'] as const)(
    'restores lost → %s and clears lost_reason_code / lost_reason',
    async (to) => {
      const { client, state } = fakeClient('lost')

      await transition(client, 'inq-1', to, { actor: admin })

      expect(state.status).toBe(to)
      expect(state.patches[0]).toMatchObject({ status: to, lost_reason_code: null, lost_reason: null })
      expect(state.events).toHaveLength(1)
      expect(state.events[0]).toMatchObject({ type: 'status.changed', from_status: 'lost', to_status: to })
    },
  )

  it.each([
    ['lost',            'awaiting_payment'],
    ['lost',            'paid'],
    ['cancelled',       'qualifying'],
    ['offer_presented', 'paid'],
    ['paid',            'postponed'],
  ] as const)('red proof: transition() refuses %s → %s and writes nothing', async (from, to) => {
    const { client, state } = fakeClient(from)

    await expect(transition(client, 'inq-1', to, { actor: admin, postponedUntil: '2099-01-01' }))
      .rejects.toThrow(`${from} → ${to} is not an allowed transition`)

    expect(state.status).toBe(from)
    expect(state.patches).toHaveLength(0)
    expect(state.events).toHaveLength(0)
  })

  it('rejects a move to the status the inquiry already has', async () => {
    const { client, state } = fakeClient('qualifying')

    await expect(transition(client, 'inq-1', 'qualifying', { actor: admin }))
      .rejects.toThrow(/already/i)

    expect(state.events).toHaveLength(0)
  })
})

// ─── Postponed — FA-A.20 ──────────────────────────────────────────────────────

describe('transition() — postponed', () => {
  it.each([
    ['no date',             undefined,    /return date is required/i],
    ['an empty date',       '',           /return date is required/i],
    ['a date that is not',  '2027-02-30', /invalid return date/i],
    ['another format',      '01.02.2027', /invalid return date/i],
    ['a past date',         '2020-01-01', /in the past/i],
  ])('red proof: refuses %s and writes nothing', async (_name, postponedUntil, message) => {
    const { client, state } = fakeClient('waiting_guide')

    await expect(transition(client, 'inq-1', 'postponed', { actor: admin, postponedUntil })).rejects.toThrow(message)

    expect(state.status).toBe('waiting_guide')
    expect(state.patches).toHaveLength(0)
    expect(state.events).toHaveLength(0)
  })

  it('stores the date and the phase it came from; the event carries the date; today is allowed', async () => {
    const today = warsawToday()
    const { client, state } = fakeClient('offer_presented')

    await transition(client, 'inq-1', 'postponed', { actor: admin, postponedUntil: today, reason: 'after holidays' })

    expect(state.patches[0]).toMatchObject({ status: 'postponed', postponed_until: today, postponed_from: 'offer_presented' })
    expect(state.patches[0]).not.toHaveProperty('stage_reached')
    expect(state.events).toHaveLength(1)
    expect(state.events[0]).toMatchObject({
      type: 'status.changed', from_status: 'offer_presented', to_status: 'postponed',
      payload: { reason: 'after holidays', postponed_until: today },
    })
  })

  it('puts the date, the phase and the mark back when the return cannot be recorded', async () => {
    const postponed = { postponed_until: '2099-01-01', postponed_from: 'waiting_guide', postponed_client_wrote_at: '2098-12-01T10:00:00Z' }
    const { client, state } = fakeClient('postponed', ['status.changed'], postponed)

    await expect(transition(client, 'inq-1', 'waiting_guide', { actor: admin })).rejects.toThrow(/rolled back/i)

    expect(state.patches[0]).toMatchObject({ status: 'waiting_guide', ...NOT_POSTPONED })
    expect(state.patches.at(-1)).toEqual({ status: 'postponed', ...postponed })
  })
})

// ─── Loss reason codes — FA-1.38 round 2 ──────────────────────────────────────
//
// One constant now backs history.ts (recordPastLoss), the RecordPastLossForm and
// StatusChanger UIs, and the Zod schema in src/actions/inquiries.ts — this pins it to
// the DB CHECK constraint exactly so the four never drift apart again.

describe('LOST_REASON_CODE_KEYS', () => {
  it('matches the CHECK constraint in 20260910111336_inquiries_lost_reason_code.sql exactly', () => {
    expect(LOST_REASON_CODE_KEYS).toEqual([
      'client_silent',
      'no_guide',
      'guide_slow',
      'price',
      'changed_plans',
      'went_elsewhere',
      'other',
    ])
  })

  it('has a label for every code', () => {
    for (const key of LOST_REASON_CODE_KEYS) {
      expect(LOST_REASON_LABELS[key]).toBeTruthy()
    }
  })

  it('isLostReasonCode accepts only the known codes', () => {
    for (const key of LOST_REASON_CODE_KEYS) {
      expect(isLostReasonCode(key)).toBe(true)
    }
    expect(isLostReasonCode('')).toBe(false)
    expect(isLostReasonCode('bogus')).toBe(false)
  })
})
