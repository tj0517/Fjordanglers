/** Postponed inquiries come back on the client's date (FA-A.25), on the real local database. */
import { afterEach, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry } from '@fa/db/testing/inquiries'
import { warsawToday } from './dates'
import { RETURN_REASON, returnDuePostponed, returnFromPostponed } from './postponed-return'
import { transition } from './state'

const db = createServiceClient()

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

const postponed = (postponed_from: string, postponed_until: string): TestInquiry => ({
  row: { status: 'postponed', postponed_from, postponed_until, postponed_client_wrote_at: '2026-11-20T10:00:00+00:00' },
})

async function make(...inquiries: TestInquiry[]) {
  const { ids, remove } = await createTestInquiries(inquiries)
  cleanUp.push(remove)
  return ids
}

async function rows(ids: string[]) {
  const { data, error } = await db.from('inquiries')
    .select('id, status, postponed_until, postponed_from, postponed_client_wrote_at').in('id', ids)
  if (error != null) throw new Error(error.message)
  return ids.map(id => data.find(r => r.id === id)!)
}

async function events(ids: string[]) {
  const { data, error } = await db.from('inquiry_events')
    .select('inquiry_id, type, from_status, to_status, actor_kind, actor_id, source, payload').in('inquiry_id', ids)
  if (error != null) throw new Error(error.message)
  return data
}

const dayBefore = (day: string, n: number) => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10)

describe('returnDuePostponed()', () => {
  it('today\'s and an overdue date go back to the phase they came from, cleared, with one system event each', async () => {
    const today = warsawToday()
    const ids = await make(postponed('offer_presented', today), postponed('waiting_guide', dayBefore(today, 3)))

    const result = await returnDuePostponed(db, today)
    expect(result.failed).toBe(0)
    expect(result.returned).toBeGreaterThanOrEqual(2)

    expect(await rows(ids)).toEqual([
      { id: ids[0], status: 'offer_presented', postponed_until: null, postponed_from: null, postponed_client_wrote_at: null },
      { id: ids[1], status: 'waiting_guide', postponed_until: null, postponed_from: null, postponed_client_wrote_at: null },
    ])
    const logged = await events(ids)
    expect(logged.map(e => [e.inquiry_id, e.type, e.from_status, e.to_status, e.actor_kind, e.actor_id, e.source, (e.payload as { reason?: string }).reason]))
      .toEqual(expect.arrayContaining([
        [ids[0], 'status.changed', 'postponed', 'offer_presented', 'system', null, 'cron', RETURN_REASON],
        [ids[1], 'status.changed', 'postponed', 'waiting_guide', 'system', null, 'cron', RETURN_REASON],
      ]))
    expect(logged).toHaveLength(2)
  })

  it('RED: a second run on the same day changes nothing — zero transitions, zero new events', async () => {
    const today = warsawToday()
    const ids = await make(postponed('qualifying', today))
    const first = await returnDuePostponed(db, today)
    expect(first.returned).toBeGreaterThanOrEqual(1)
    const afterFirst = { rows: await rows(ids), events: await events(ids) }

    const second = await returnDuePostponed(db, today)
    console.log('[FA-A.25 red proof] first run:', JSON.stringify(first), '· second run:', JSON.stringify(second))
    expect(second).toEqual({ due: 0, returned: 0, skipped: 0, failed: 0 })
    expect(await rows(ids)).toEqual(afterFirst.rows)
    expect(await events(ids)).toEqual(afterFirst.events)
    expect(afterFirst.events).toHaveLength(1)
  })

  it('a future date is left alone', async () => {
    const today = warsawToday()
    const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10)
    const ids = await make(postponed('offer_presented', tomorrow))
    await returnDuePostponed(db, today)
    expect((await rows(ids))[0]).toMatchObject({ status: 'postponed', postponed_until: tomorrow, postponed_from: 'offer_presented' })
    expect(await events(ids)).toEqual([])
  })

  it('one a person moved after the read is left alone: compare-and-set, no event', async () => {
    const today = warsawToday()
    const ids = await make(postponed('offer_presented', today))
    // What the cron read: still postponed. Then a person moves it before the cron does.
    const seen = { id: ids[0], postponed_from: 'offer_presented' }
    await transition(db, ids[0], 'offer_presented', { actor: { kind: 'system' }, reason: 'stands in for a person' })
    const before = await events(ids)

    expect(await returnFromPostponed(db, seen)).toBe('skipped')
    expect((await rows(ids))[0].status).toBe('offer_presented')
    expect(await events(ids)).toEqual(before)
  })
})
