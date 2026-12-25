/** The order of an offer and each person's "Today" (FA-A.42), against the real local database. */
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry } from '@fa/db/testing/inquiries'
import { createRoleTestUser } from '@fa/db/testing/role-user'
import { warsawToday } from '../inquiries/dates'
import {
  askForOffer, changeOfferDeadline, countToday, markOfferReady, markOfferSent, OfferRequestInput, readOfferRequestMail, readOfferRequests, readToday, withdrawOfferRequest,
} from './offer-requests'
import { deadlineGroup, daysLate } from './request-text'

const ADMIN = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const by = (id: string) => ({ kind: 'admin' as const, id })
const db = createServiceClient()
let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})
async function make(inquiry: TestInquiry = {}) {
  const { ids: [id], remove } = await createTestInquiries([inquiry])
  cleanUp.push(remove)
  return id
}
const ask = (inquiryId: string, change: Partial<OfferRequestInput> = {}) => askForOffer(db, {
  inquiryId, assigneeId: STAFF, deadline: '2099-01-10', wants: 'Trout', dates: '10–16 Jul', anglers: 2, budget: null, ...change, actor: by(ADMIN),
})
const addFile = async (inquiryId: string) => (await db.rpc('client_offer_file_add', {
  p_inquiry_id: inquiryId, p_actor: STAFF, p_path: `${inquiryId}/${randomUUID()}/offer.pdf`, p_name: 'offer.pdf', p_mime_type: 'application/pdf', p_size_bytes: 10,
})).data!
/** A row of a list for one client, whatever else other tests have open. */
const rowsOf = async (userId: string, inquiryId: string, today?: string) => {
  const { prepare, ready, waiting } = await readToday(db, userId, today)
  const mine = <T extends { inquiryId: string }>(list: T[]) => list.filter(r => r.inquiryId === inquiryId)
  return { prepare: mine(prepare), ready: mine(ready), waiting: mine(waiting) }
}
const NOWHERE = { prepare: [], ready: [], waiting: [] }

describe('the days, by the Warsaw clock', () => {
  it.each([
    ['2026-12-24', 'overdue', 1], ['2026-12-23', 'overdue', 2], ['2026-12-25', 'week', 0], ['2026-12-27', 'week', 0], ['2026-12-28', 'later', 0],
  ])('on Friday 25 Dec a deadline of %s is %s, %i days late', (deadline, group, late) => {
    expect([deadlineGroup(deadline, '2026-12-25'), daysLate(deadline, '2026-12-25')]).toEqual([group, late])
  })
  it('on a Sunday the week ends today; on a Monday it goes on to the next one', () => {
    expect([deadlineGroup('2026-12-27', '2026-12-27'), deadlineGroup('2026-12-28', '2026-12-27'), deadlineGroup('2027-01-03', '2026-12-28')]).toEqual(['week', 'later', 'week'])
  })
  it('the day changes at midnight in Warsaw, not in London, in winter and in summer', () => {
    const at = (iso: string) => warsawToday(Date.parse(iso))
    expect([at('2026-12-25T22:59:59Z'), at('2026-12-25T23:00:00Z')]).toEqual(['2026-12-25', '2026-12-26'])
    expect([at('2026-07-10T21:59:59Z'), at('2026-07-10T22:00:00Z')]).toEqual(['2026-07-10', '2026-07-11'])
  })
})

describe('"Today"', () => {
  it('asked → on the list of the one who prepares and awaited by the one who asked → ready → sent → on none', async () => {
    const id = await make({ row: { angler_name: 'Anna Example', trip_country: 'Iceland' } })
    const requestId = await ask(id)
    const [task] = (await rowsOf(STAFF, id)).prepare
    expect(task).toEqual({
      requestId, inquiryId: id, client: 'Anna Example', country: 'Iceland', deadline: '2099-01-10', dates: '10–16 Jul', anglers: 2, wants: 'Trout', budget: null,
      group: 'later', daysLate: 0, clientWroteAgain: null, hasFile: false,
    })
    expect(await rowsOf(ADMIN, id)).toMatchObject({ prepare: [], ready: [], waiting: [{ client: 'Anna Example', assignee: 'Stefan Seed (staff)' }] })

    await expect(markOfferReady(db, { inquiryId: id, requestId, actor: by(STAFF) })).rejects.toThrow('Upload the offer first.')
    const file = await addFile(id)
    expect((await rowsOf(STAFF, id)).prepare[0].hasFile).toBe(true)
    await markOfferReady(db, { inquiryId: id, requestId, actor: by(STAFF) })
    expect(await rowsOf(STAFF, id)).toEqual(NOWHERE)
    expect(await rowsOf(ADMIN, id)).toMatchObject({ prepare: [], ready: [{ requestId, by: 'Stefan Seed (staff)' }], waiting: [] })

    // The file taken off before it went out: back to be prepared.
    await db.rpc('client_offer_file_withdraw', { p_inquiry_id: id, p_actor: STAFF, p_file_id: file })
    expect((await rowsOf(STAFF, id)).prepare).toMatchObject([{ hasFile: false }])
    await addFile(id)
    await markOfferReady(db, { inquiryId: id, requestId, actor: by(STAFF) })
    await markOfferSent(db, { inquiryId: id, requestId, actor: by(ADMIN) })
    expect([await rowsOf(STAFF, id), await rowsOf(ADMIN, id)]).toEqual([NOWHERE, NOWHERE])
  })

  it('a client known only from Instagram, the number of people not known: on both lists, in the mail and on the card', async () => {
    const id = await make({ row: { angler_name: 'Ida Example', angler_email: null, angler_instagram: 'ida.example', party_size: null } })
    const requestId = await ask(id, { wants: null, dates: null, anglers: null })
    const empty = { requestId, client: 'Ida Example', country: null }
    expect((await rowsOf(STAFF, id)).prepare).toMatchObject([{ ...empty, dates: null, anglers: null, wants: null, budget: null }])
    expect((await rowsOf(ADMIN, id)).waiting).toMatchObject([empty])
    expect(await readOfferRequestMail(db, { inquiryId: id, requestId })).toMatchObject({ to: 'staff@seed.test', client: 'Ida Example', country: null })
    expect((await readOfferRequests(db, id))!.open).toMatchObject({ id: requestId, state: 'asked' })
  })

  it('only a file uploaded after the order counts', async () => {
    const id = await make()
    await db.rpc('client_offer_mark', { p_inquiry_id: id, p_actor: ADMIN, p_on: true })
    await addFile(id)
    await ask(id)
    expect((await rowsOf(STAFF, id)).prepare[0].hasFile).toBe(false)
  })

  it('the deadline of today is not overdue, yesterday\'s is; the most urgent first', async () => {
    const [late, now] = [await make(), await make()]
    await ask(now, { deadline: '2099-01-10' })
    await ask(late, { deadline: '2099-01-09' })
    const { prepare } = await readToday(db, STAFF, '2099-01-10')
    expect(prepare.filter(r => [late, now].includes(r.inquiryId)).map(r => [r.inquiryId, r.group, r.daysLate])).toEqual([[late, 'overdue', 1], [now, 'week', 0]])
  })

  it('"Client wrote again": the client, after the order; not before it, not us, not the guide', async () => {
    const before = { who: 'client' as const, body: 'before', at: '2026-12-01T10:00:00Z' }
    const id = await make({ messages: [before] })
    await ask(id)
    const wrote = async () => (await rowsOf(STAFF, id)).prepare[0].clientWroteAgain
    const add = async (direction: string, counterpart: string, at: string) =>
      expect((await db.from('messages').insert({ inquiry_id: id, channel: 'email', direction, counterpart, status: direction === 'inbound' ? 'received' : 'sent', body: 'x', occurred_at: at })).error).toBeNull()
    await add('outbound', 'angler', '2099-01-01T10:00:00Z')
    await add('inbound', 'guide', '2099-01-01T11:00:00Z')
    expect(await wrote()).toBeNull()
    await add('inbound', 'angler', '2099-01-02T10:00:00Z')
    await add('inbound', 'angler', '2099-01-03T10:00:00Z')
    expect(Date.parse((await wrote())!)).toBe(Date.parse('2099-01-03T10:00:00Z'))
  })

  it('a lost or cancelled client leaves both lists and comes back with the client; a deleted one is gone', async () => {
    const id = await make()
    await ask(id)
    for (const status of ['lost', 'cancelled']) {
      await db.from('inquiries').update({ status }).eq('id', id)
      expect([await rowsOf(STAFF, id), await rowsOf(ADMIN, id)]).toEqual([NOWHERE, NOWHERE])
      expect(await readOfferRequests(db, id)).toMatchObject({ canAsk: false, open: { state: 'asked' } })
    }
    await db.from('inquiries').update({ status: 'new' }).eq('id', id)
    expect((await rowsOf(STAFF, id)).prepare).toHaveLength(1)
    await db.from('inquiries').delete().eq('id', id)
    expect([await rowsOf(STAFF, id), await rowsOf(ADMIN, id)]).toEqual([NOWHERE, NOWHERE])
  })

  it('the number is everything on one\'s own "Today", each order once, also one asked of oneself', async () => {
    // People of their own: every other test asks in the name of the seed accounts, some at the same moment.
    const [own, asked, lost] = [await make(), await make(), await make()]
    const [asks, prepares] = [await createRoleTestUser('admin'), await createRoleTestUser('staff')]
    cleanUp.push(asks.remove, prepares.remove)
    const order = (inquiryId: string, assigneeId: string) =>
      askForOffer(db, { inquiryId, assigneeId, deadline: '2099-01-10', wants: null, dates: null, anglers: null, budget: null, actor: by(asks.id) })
    await order(own, asks.id)
    await order(asked, prepares.id)
    await order(lost, prepares.id)
    await db.from('inquiries').update({ status: 'lost' }).eq('id', lost)
    expect([await countToday(db, asks.id), await countToday(db, prepares.id)]).toEqual([2, 1])
    const { prepare, ready, waiting } = await readToday(db, asks.id)
    expect([prepare.map(r => r.inquiryId), ready, waiting.map(r => r.inquiryId)]).toEqual([[own], [], [asked]])
  })
})

describe('the card', () => {
  it('shows the open order, its new deadline, and nothing once it is withdrawn', async () => {
    const id = await make()
    expect(await readOfferRequests(db, id)).toMatchObject({ open: null, canAsk: true })
    const requestId = await ask(id)
    await changeOfferDeadline(db, { inquiryId: id, requestId, deadline: '2099-02-01', actor: by(ADMIN) })
    const { open, team } = (await readOfferRequests(db, id))!
    expect(open).toEqual({ id: requestId, state: 'asked', assignee: 'Stefan Seed (staff)', deadline: '2099-02-01', readyAt: null, readyBy: null, email: 'sending' })
    expect(team).toEqual(expect.arrayContaining([{ id: ADMIN, name: 'Adam Seed (admin)' }, { id: STAFF, name: 'Stefan Seed (staff)' }]))
    // No word about the e-mail for two minutes: it counts as failed.
    await db.from('offer_requests').update({ email_started_at: '2026-12-01T00:00:00Z' }).eq('id', requestId)
    expect((await readOfferRequests(db, id))!.open!.email).toBe('failed')
    await withdrawOfferRequest(db, { inquiryId: id, requestId, actor: by(ADMIN) })
    expect((await readOfferRequests(db, id))!.open).toBeNull()
    expect(await readOfferRequests(db, randomUUID())).toBeNull()
  })

  it('two orders at the same moment: one is made, the other is told so', async () => {
    const id = await make()
    const results = await Promise.allSettled([ask(id), ask(id)])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(results.find(r => r.status === 'rejected')?.reason).toMatchObject({ stale: true, message: 'An offer for this client has already been asked for.' })
    expect((await db.from('inquiry_events').select('id').eq('inquiry_id', id).eq('type', 'offer.requested')).data).toHaveLength(1)
  })

  it('RED: the input has to name a real day and a person; empty texts are "not known"', () => {
    const good = { inquiryId: randomUUID(), assigneeId: STAFF, deadline: '2099-01-10', wants: ' ', dates: null, anglers: null, budget: ' EUR 5000 ' }
    expect(OfferRequestInput.parse(good)).toMatchObject({ wants: null, budget: 'EUR 5000' })
    for (const bad of [{ deadline: '' }, { deadline: '2099-02-30' }, { assigneeId: '' }, { anglers: 0 }, { anglers: 1.5 }, { wants: 'x'.repeat(2001) }]) {
      expect(OfferRequestInput.safeParse({ ...good, ...bad }).success, JSON.stringify(bad)).toBe(false)
    }
  })
})
