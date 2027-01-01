/** Clients who went silent (FA-A.47), on the real local database: the move, the way back, the last follow-up. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry, type TestMessage } from '@fa/db/testing/inquiries'
import { warsawToday } from './dates'
import { FOLLOW_UPS, type FollowUpStep } from './follow-up'
import { applyAnglerMessage } from './incoming-message'
import { returnFromPostponed } from './postponed-return'
import { readStanding } from './standing'
import { changePhaseByHand, transition, transitionToPaid, type InquiryStatus } from './state'
import { moveSilentInquiries, SILENT_REASON, skipLastFollowUp } from './went-silent'

const db = createServiceClient()
const DAY = 86_400_000
const NOW = Date.now()
const ago = (days: number) => new Date(NOW - days * DAY).toISOString()
const ADMIN = { kind: 'admin' as const }

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

const client = (days: number): TestMessage => ({ who: 'client', at: ago(days), arrived: ago(days), body: 'from the client' })
const us = (days: number): TestMessage => ({ who: 'us', at: ago(days), arrived: ago(days), body: 'from us' })

async function make(inquiry: TestInquiry): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ ...inquiry, row: { created_at: ago(60), ...inquiry.row } }])
  cleanUp.push(remove)
  return ids[0]
}

/** Records on our newest message which follow-up it was, as sendMessage() does. */
async function mark(id: string, step: FollowUpStep) {
  const { data } = await db.from('messages').select('id, occurred_at').eq('inquiry_id', id).eq('direction', 'outbound').order('occurred_at', { ascending: false }).limit(1).single()
  const { error } = await db.from('inquiry_events').insert({
    inquiry_id: id, type: 'message.sent', actor_kind: 'admin', source: 'app', message_id: data!.id, occurred_at: data!.occurred_at, payload: { follow_up: step },
  })
  if (error != null) throw new Error(error.message)
}

/** An inquiry whose third follow-up went out so many days ago. */
async function afterThird(status: InquiryStatus, days: number, extra: TestMessage[] = [], row: TestInquiry['row'] = {}) {
  const id = await make({ row: { status, ...row }, messages: [client(days + 20), us(days + 19), us(days + 10), us(days + 5), us(days)] })
  await mark(id, 3)
  if (extra.length > 0) {
    const { error } = await db.from('messages').insert(extra.map(m => ({
      inquiry_id: id, channel: 'email', direction: m.who === 'client' ? 'inbound' : 'outbound', counterpart: 'angler', status: m.who === 'client' ? 'received' : 'sent', body: m.body, occurred_at: m.at,
    })))
    if (error != null) throw new Error(error.message)
  }
  return id
}

const rowOf = async (id: string) => (await db.from('inquiries').select('status, lost_reason_code, postponed_from, postponed_until, stage_reached').eq('id', id).single()).data!
const eventsOf = async (id: string) => (await db.from('inquiry_events').select('type, from_status, to_status, actor_kind, source, payload').eq('inquiry_id', id).neq('type', 'message.sent').order('occurred_at').order('type')).data!
const run = (now = NOW) => moveSilentInquiries(db, { now })

/** Went silent today, from a phase, through the engine. */
async function silentFrom(from: InquiryStatus) {
  const id = await make({ row: { status: from }, messages: [client(30), us(20)] })
  await transition(db, id, 'lost', { actor: { kind: 'system' }, source: 'cron', lostReasonCode: 'client_silent' })
  return id
}

describe('the morning move', () => {
  it.each([
    ['new', FOLLOW_UPS.collecting.toSilent], ['qualifying', FOLLOW_UPS.collecting.toSilent],
    ['offer_presented', FOLLOW_UPS.offer_presented.toSilent], ['awaiting_payment', FOLLOW_UPS.awaiting_payment.toSilent],
  ] as const)('%s: %i days after the third one, not one day earlier, and once', async (status, days) => {
    const [early, due] = [await afterThird(status, days - 1), await afterThird(status, days)]
    expect((await run()).failed).toBe(0)
    expect(await rowOf(early)).toMatchObject({ status, lost_reason_code: null })
    expect(await rowOf(due)).toMatchObject({ status: 'lost', lost_reason_code: 'client_silent' })

    const events = await eventsOf(due)
    const on = new Date(Date.parse(warsawToday()) + 16 * DAY).toISOString().slice(0, 10)
    expect(events.map(e => [e.type, e.actor_kind, e.source]).sort()).toEqual([['inquiry.lost', 'system', 'cron'], ['status.changed', 'system', 'cron']])
    expect(events.find(e => e.type === 'status.changed')).toMatchObject({ from_status: status, to_status: 'lost', payload: { reason: SILENT_REASON, last_follow_up_on: on } })

    await run()
    expect(await eventsOf(due)).toEqual(events)
  })

  it('not without a third one sent since this release, however many went out before', async () => {
    const id = await make({ row: { status: 'qualifying' }, messages: [client(90), us(80), us(70), us(60), us(50), us(40)] })
    await run()
    expect((await rowOf(id)).status).toBe('qualifying')
    expect((await readStanding(db, id, NOW))?.due).toMatchObject({ kind: 'client', step: 3 })
  })

  it('not when the client wrote, nor when we did', async () => {
    const ids = [await afterThird('qualifying', 6, [client(1)]), await afterThird('qualifying', 6, [us(1)])]
    await run()
    for (const id of ids) expect((await rowOf(id)).status).toBe('qualifying')
  })

  it('RED: a client who writes at the moment of the move is brought back', async () => {
    const id = await afterThird('offer_presented', 6)
    // The message lands between the last check and the move: its webhook sees an open phase and changes nothing.
    const from = db.from.bind(db)
    let landed = false
    vi.spyOn(db, 'from').mockImplementation(((table: string) => {
      const query = from(table as 'inquiries')
      if (table !== 'inquiries') return query
      const update = query.update.bind(query)
      query.update = ((values: Parameters<typeof update>[0]) => {
        const change = update(values)
        if (landed || values.status !== 'lost') return change
        landed = true
        const eq = change.eq.bind(change)
        change.eq = ((column: 'id', value: string) => {
          if (column === 'id' && value === id) {
            const then = change.then.bind(change)
            change.then = ((...args: Parameters<typeof then>) => from('messages').insert({
              inquiry_id: id, channel: 'sms', direction: 'inbound', counterpart: 'angler', status: 'received', body: 'x', occurred_at: new Date().toISOString(),
            }).then(() => then(...args))) as typeof change.then
          }
          return eq(column, value)
        }) as typeof change.eq
        return change
      }) as typeof query.update
      return query
    }) as typeof db.from)
    await run()
    expect(landed).toBe(true)
    expect(await rowOf(id)).toMatchObject({ status: 'offer_presented', lost_reason_code: null })
    expect((await readStanding(db, id))?.due).toEqual({ kind: 'reply' })
  })
})

describe('a message from the client', () => {
  const write = (inquiryId: string, receivedAt = new Date().toISOString()) => applyAnglerMessage(db, { inquiryId, channel: 'sms', source: 'webhook', receivedAt })

  it.each([
    ['new', 'qualifying'], ['qualifying', 'qualifying'], ['waiting_guide', 'waiting_guide'], ['offer_presented', 'offer_presented'], ['awaiting_payment', 'offer_presented'],
  ] as const)('went silent from %s → back in %s, by the system', async (from, to) => {
    const id = await silentFrom(from)
    expect(await write(id)).toBe('back_from_silent')
    expect(await rowOf(id)).toMatchObject({ status: to, lost_reason_code: null })
    expect((await eventsOf(id)).at(-1)).toMatchObject({ type: 'status.changed', from_status: 'lost', to_status: to, actor_kind: 'system', source: 'webhook' })
  })

  it('one lost before this release comes back too; without a history to Collecting info', async () => {
    const id = await make({ row: { status: 'lost', lost_reason_code: 'client_silent' } })
    expect(await write(id)).toBe('back_from_silent')
    expect((await rowOf(id)).status).toBe('qualifying')
  })

  it('an old message linked later changes nothing: it is from before our last one', async () => {
    const id = await silentFrom('qualifying')
    expect(await write(id, ago(25))).toBe('none')
    expect((await rowOf(id)).status).toBe('lost')
  })

  it.each(['none', 'price', 'changed_plans'] as const)('RED: a classic Lost (%s) stays Lost', async reason => {
    const id = await make({ row: { status: 'lost', lost_reason_code: reason === 'none' ? null : reason } })
    expect(await write(id)).toBe('none')
    expect((await rowOf(id)).status).toBe('lost')
    expect(await eventsOf(id)).toEqual([])
  })
})

describe('a payment on a link that stayed active', () => {
  const pay = (id: string) => transitionToPaid(db, id, { actor: { kind: 'system' }, source: 'webhook' })

  it('Went silent → Paid', async () => {
    const id = await silentFrom('awaiting_payment')
    await pay(id)
    expect(await rowOf(id)).toMatchObject({ status: 'paid', lost_reason_code: null })
    expect((await eventsOf(id)).at(-1)).toMatchObject({ from_status: 'lost', to_status: 'paid' })
  })

  it('RED: a classic Lost refuses it, and nobody can choose Paid for a silent one', async () => {
    const id = await make({ row: { status: 'lost', lost_reason_code: 'price' } })
    await expect(pay(id)).rejects.toThrow('lost → paid is not an allowed transition')
    await expect(transition(db, await silentFrom('qualifying'), 'paid', { actor: ADMIN })).rejects.toThrow('not an allowed transition')
  })
})

describe('the last follow-up', () => {
  const later = (days: number) => NOW + days * DAY

  it('due 16 days after the move, also after one by hand, until it is sent or refused', async () => {
    const [sent, skipped] = [await silentFrom('qualifying'), await make({ row: { status: 'qualifying' }, messages: [client(30), us(20)] })]
    await changePhaseByHand(db, skipped, 'lost', { actor: ADMIN, lostReasonCode: 'client_silent' })
    for (const id of [sent, skipped]) {
      expect((await readStanding(db, id, later(15)))?.due).toBeNull()
      expect((await readStanding(db, id, later(16)))?.due).toEqual({ kind: 'last' })
    }

    const { error } = await db.from('messages').insert({
      inquiry_id: sent, channel: 'email', direction: 'outbound', counterpart: 'angler', status: 'sent', body: 'x', occurred_at: new Date(later(17)).toISOString(),
    })
    expect(error).toBeNull()
    expect(await readStanding(db, sent, later(40))).toMatchObject({ due: null, wentSilent: { last: { state: 'sent' } } })

    await skipLastFollowUp(db, skipped, ADMIN, later(16))
    expect((await eventsOf(skipped)).filter(e => e.type === 'inquiry.follow_up_skipped')).toMatchObject([{ actor_kind: 'admin', payload: {} }])
    expect(await readStanding(db, skipped, later(40))).toMatchObject({ due: null, wentSilent: { last: { state: 'skipped' } } })
    await expect(skipLastFollowUp(db, skipped, ADMIN, later(40))).rejects.toThrow('No last follow-up is due.')
  })

  it('RED: never for a classic Lost, nor for one lost before this release; "No follow-up" is refused there', async () => {
    const classic = await make({ row: { status: 'qualifying' }, messages: [client(30), us(20)] })
    await transition(db, classic, 'lost', { actor: ADMIN, lostReasonCode: 'price' })
    const old = await make({ row: { status: 'lost', lost_reason_code: 'client_silent' }, messages: [client(90), us(80)] })
    for (const id of [classic, old]) {
      expect((await readStanding(db, id, later(100)))?.due).toBeNull()
      await expect(skipLastFollowUp(db, id, ADMIN, later(100))).rejects.toThrow('No last follow-up is due.')
    }
    expect((await readStanding(db, old))?.steps).toEqual(['last'])
  })
})

describe('Lost → Postponed', () => {
  it.each(['client_silent', 'price', null] as const)('by hand (%s): the reason is cleared, and on the date it is back in Collecting info', async lost_reason_code => {
    const id = await make({ row: { status: 'lost', lost_reason_code } })
    await expect(changePhaseByHand(db, id, 'postponed', { actor: ADMIN })).rejects.toThrow(/date/i)
    expect(await rowOf(id)).toMatchObject({ status: 'lost', lost_reason_code })

    await changePhaseByHand(db, id, 'postponed', { actor: ADMIN, postponedUntil: '2099-03-01' })
    expect(await rowOf(id)).toMatchObject({ status: 'postponed', lost_reason_code: null, postponed_from: 'qualifying', postponed_until: '2099-03-01' })

    expect(await returnFromPostponed(db, { id, postponed_from: 'qualifying' })).toBe('returned')
    expect(await rowOf(id)).toMatchObject({ status: 'qualifying', postponed_until: null })
    expect((await readStanding(db, id))?.due).toMatchObject({ kind: 'returned' })
  })
})
