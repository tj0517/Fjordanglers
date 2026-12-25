/**
 * FA-A.29 against the local database: the "Opieka" board, its two writes and the cron that completes
 * finished trips.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import { addDays } from './care'
import { readCareBoard } from './care-board'
import { changeTripDates, completeFinishedTrips, confirmTripDates, markCareContactDone } from './care-write'
import { warsawToday } from './dates'

const db = createServiceClient()
const TODAY = warsawToday()
const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }

let person: RoleTestUser
const cleanUp: (() => Promise<void>)[] = []
beforeAll(async () => { person = await createRoleTestUser('guide') })
afterAll(async () => {
  for (const remove of cleanUp) await remove()
  await person.remove()
})

async function make(rows: Record<string, unknown>[]): Promise<string[]> {
  const { ids, remove } = await createTestInquiries(rows.map(row => ({ row: { ...PAID, ...row } })))
  cleanUp.push(remove)
  return ids
}
const actor = () => ({ kind: 'admin' as const, id: person.id })
const dueOf = async (id: string) => (await readCareBoard()).due.filter(d => d.trip.id === id).map(d => d.kind)
const statusOf = async (ids: string[]) =>
  Object.fromEntries(((await db.from('inquiries').select('id, status').in('id', ids)).data ?? []).map(r => [r.id, r.status]))
const eventsOf = async (id: string) =>
  (await db.from('inquiry_events').select('type, actor_kind, actor_id, source, from_status, to_status').eq('inquiry_id', id).order('created_at')).data ?? []

describe('the "Opieka" board', () => {
  it('a trip starting in 30 days shows "30 dni przed"; after "Zrobione" it is gone, with an event by that person', async () => {
    const [id] = await make([{ angler_name: 'Care 30 days' }])
    await confirmTripDates(db, id, { start: addDays(TODAY, 30), end: addDays(TODAY, 34), actor: actor() })
    expect(await dueOf(id)).toEqual(['cared', 'before_30'])

    await markCareContactDone(db, id, { contact: 'before_30', actor: actor() })
    expect(await dueOf(id)).toEqual(['cared'])
    const trip = (await readCareBoard()).trips.find(t => t.id === id)!
    expect(trip.ticks.before_30).toEqual({ by: expect.any(String), at: TODAY })
    expect((await eventsOf(id)).at(-1)).toEqual({
      type: 'trip.care_contact_done', actor_kind: 'admin', actor_id: person.id, source: 'app', from_status: null, to_status: null,
    })
  })

  it('prefilled dates only: "Potwierdź daty wyjazdu" and no 30/7/after-trip rows; after confirming, they come from the confirmed dates', async () => {
    // The client asked for dates that would make every date contact due — a prefill must not start them.
    const [id] = await make([{ requested_dates: [addDays(TODAY, -20), addDays(TODAY, -15), 'mid June'] }])
    const before = (await readCareBoard()).trips.find(t => t.id === id)!
    expect(before.prefill).toEqual({ start: addDays(TODAY, -20), end: addDays(TODAY, -15) })
    expect(before.dates).toBeNull()
    expect(await dueOf(id)).toEqual(['confirm_dates', 'cared'])

    await confirmTripDates(db, id, { start: addDays(TODAY, 10), end: addDays(TODAY, 12), actor: actor() })
    expect(await dueOf(id)).toEqual(['cared', 'before_30'])
  })

  it('trips without confirmed dates are on top of the list; Completed before the feature are off the page', async () => {
    const [confirmed, unconfirmed, old] = await make([{}, { requested_dates: ['2099-01-01'] }, { status: 'completed', stage_reached: 'completed' }])
    await confirmTripDates(db, confirmed, { start: addDays(TODAY, 3), end: addDays(TODAY, 4), actor: actor() })
    await db.from('inquiry_care').insert({ inquiry_id: old, predates_care: true })
    const order = (await readCareBoard()).trips.map(t => t.id)
    expect(order.indexOf(unconfirmed)).toBeLessThan(order.indexOf(confirmed))
    expect(order).not.toContain(old)
  })
})

describe('completeFinishedTrips (the cron)', () => {
  it('RED: undated, prefilled-only (dates in the past), ending today and later are untouched; ended yesterday → Completed; a second run changes nothing', async () => {
    const [undated, prefilled, endsToday, later, ended] = await make([
      {},
      { requested_dates: [addDays(TODAY, -30), addDays(TODAY, -25)] },
      {}, {}, {},
    ])
    await confirmTripDates(db, endsToday, { start: addDays(TODAY, -3), end: TODAY, actor: actor() })
    await confirmTripDates(db, later, { start: addDays(TODAY, 5), end: addDays(TODAY, 9), actor: actor() })
    await confirmTripDates(db, ended, { start: addDays(TODAY, -6), end: addDays(TODAY, -1), actor: actor() })
    const all = [undated, prefilled, endsToday, later, ended]

    const first = await completeFinishedTrips(db)
    expect(first.completed).toBeGreaterThanOrEqual(1)
    expect(await statusOf(all)).toEqual({ [undated]: 'paid', [prefilled]: 'paid', [endsToday]: 'paid', [later]: 'paid', [ended]: 'completed' })
    expect((await eventsOf(ended)).at(-1)).toEqual({
      type: 'status.changed', actor_kind: 'system', actor_id: null, source: 'cron', from_status: 'paid', to_status: 'completed',
    })
    for (const id of [undated, prefilled, endsToday, later]) {
      expect((await eventsOf(id)).filter(e => e.type === 'status.changed')).toEqual([])
    }

    const eventsBefore = await db.from('inquiry_events').select('id', { count: 'exact', head: true }).in('inquiry_id', all)
    const second = await completeFinishedTrips(db)
    expect(second).toEqual({ due: 0, completed: 0, skipped: 0 })
    expect(await statusOf(all)).toEqual({ [undated]: 'paid', [prefilled]: 'paid', [endsToday]: 'paid', [later]: 'paid', [ended]: 'completed' })
    expect((await db.from('inquiry_events').select('id', { count: 'exact', head: true }).in('inquiry_id', all)).count).toBe(eventsBefore.count)

    // Completed by the cron, it stays on the page until "po wyjeździe" is ticked.
    expect(await dueOf(ended)).toEqual(['cared', 'before_30', 'before_7', 'after_trip'])
    await markCareContactDone(db, ended, { contact: 'after_trip', actor: actor() })
    expect((await readCareBoard()).trips.map(t => t.id)).not.toContain(ended)
  })

  it('a Completed trip that gets dates ahead is Paid up to and including the new last day; the day after it is Completed again (FA-A.38)', async () => {
    const [id] = await make([{}])
    // The job as it is, looking at this trip only: on a later day it would complete the trips of other tests.
    const only = Object.create(db, { from: { value: (table: string) => (table === 'inquiry_care'
      ? { select: (columns: string) => db.from('inquiry_care').select(columns).eq('inquiry_id', id) }
      : db.from(table as 'inquiries')) } }) as typeof db
    const status = async () => (await statusOf([id]))[id]
    const steps = async () => (await eventsOf(id)).filter(e => e.type === 'status.changed').map(e => [e.actor_kind, e.source, e.from_status, e.to_status])
    const old = { start: addDays(TODAY, -6), end: addDays(TODAY, -1) }
    const ahead = { start: addDays(TODAY, 3), end: addDays(TODAY, 6) }
    await confirmTripDates(db, id, { ...old, actor: actor() })
    expect(await completeFinishedTrips(only)).toEqual({ due: 1, completed: 1, skipped: 0 })

    await changeTripDates(db, id, { from: old, to: ahead, actor: actor() })
    expect(await status()).toBe('paid')
    for (const day of [TODAY, ahead.start, ahead.end]) {
      expect(await completeFinishedTrips(only, day)).toEqual({ due: 0, completed: 0, skipped: 0 })
      expect(await status()).toBe('paid')
    }
    expect(await completeFinishedTrips(only, addDays(ahead.end, 1))).toEqual({ due: 1, completed: 1, skipped: 0 })
    expect(await status()).toBe('completed')
    expect(await steps()).toEqual([
      ['system', 'cron', 'paid', 'completed'], ['admin', 'app', 'completed', 'paid'], ['system', 'cron', 'paid', 'completed'],
    ])
  })
})
