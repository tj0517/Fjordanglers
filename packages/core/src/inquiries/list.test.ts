/** The query behind the Inquiries list (FA-A.22), against the real local database. */
import { afterEach, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry, type TestMessage } from '@fa/db/testing/inquiries'
import { listInquiries } from './list'

const at = (hour: number) => `2026-11-10T${String(hour).padStart(2, '0')}:00:00+00:00`
const CREATED = at(0)

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

/** Creates them and returns their rows of the list, in the order of the list. */
async function listed(...inquiries: TestInquiry[]) {
  const { ids, remove } = await createTestInquiries(inquiries.map(i => ({ ...i, row: { created_at: CREATED, ...i.row } })))
  cleanUp.push(remove)
  const items = (await listInquiries()).filter(i => ids.includes(i.id))
  return { items, of: (index: number) => items.find(i => i.id === ids[index])!, order: items.map(i => ids.indexOf(i.id)) }
}

const client = (hour: number, body = 'from the client'): TestMessage => ({ who: 'client', at: at(hour), body })
const us = (hour: number, body = 'from us'): TestMessage => ({ who: 'us', at: at(hour), body })
const guide = (hour: number, body = 'from the guide'): TestMessage => ({ who: 'guide', at: at(hour), body })

describe('order', () => {
  it('New first, then the latest activity; a draft does not move an inquiry up', async () => {
    const { order, of } = await listed(
      { row: { status: 'qualifying' }, messages: [client(5), { ...us(20), status: 'draft' }] },
      { row: { status: 'waiting_guide' }, messages: [client(9)] },
      { row: { status: 'new', created_at: at(2) } },
      { row: { status: 'new' }, messages: [us(3)] },
      { row: { status: 'offer_presented' }, messages: [us(7)] },
    )
    expect(order).toEqual([3, 2, 1, 4, 0])
    expect(Date.parse(of(0).lastActivityAt)).toBe(Date.parse(at(5)))
    expect(Date.parse(of(2).lastActivityAt)).toBe(Date.parse(at(2)))
  })
})

describe('order of the sections', () => {
  const postponed = (postponed_until: string, hour: number, over = {}): TestInquiry => ({
    row: { status: 'postponed', postponed_from: 'qualifying', postponed_until, ...over }, messages: [client(hour)],
  })

  it('Postponed: the nearest return first, whatever the last activity; the same date: the latest activity', async () => {
    const { order } = await listed(
      postponed('2027-09-01', 20, { postponed_client_wrote_at: at(20) }),
      postponed('2027-03-01', 2),
      postponed('2027-01-15', 1),
      postponed('2027-03-01', 9),
    )
    expect(order).toEqual([2, 3, 1, 0])
  })

  it('Closed: the latest activity first, whatever the phase', async () => {
    const { order } = await listed(
      { row: { status: 'lost' }, messages: [client(3)] },
      { row: { status: 'paid' }, messages: [client(8)] },
      { row: { status: 'cancelled' }, messages: [client(5)] },
    )
    expect(order).toEqual([1, 2, 0])
  })
})

describe('the last message', () => {
  it.each<[string, TestMessage[], object]>([
    ['from the client', [us(1), { ...client(2), channel: 'whatsapp' }], { from: 'client', channel: 'whatsapp', text: 'from the client' }],
    ['from us', [client(1), us(2)], { from: 'us', channel: 'email', text: 'from us' }],
    ['from us to the guide', [client(1), { ...us(2), who: 'us-to-guide' }], { from: 'us-to-guide', channel: 'email', text: 'from us' }],
    ['from the guide', [client(1), { ...guide(2), channel: 'instagram' }], { from: 'guide', channel: 'instagram', text: 'from the guide' }],
    ['a delivered and a read one count', [client(1), { ...us(2), status: 'delivered' }, { ...us(3, 'read one'), status: 'read' }], { from: 'us', channel: 'email', text: 'read one' }],
    ['a draft, a queued and a failed one are skipped', [client(1), ...['draft', 'queued', 'failed'].map((status, i) => ({ ...us(2 + i), status }))], { from: 'client', channel: 'email', text: 'from the client' }],
    ['no message: the text of the form', [], { from: 'client', channel: 'form', text: 'Form text' }],
    ['only a draft: the text of the form', [{ ...us(1), status: 'draft' }], { from: 'client', channel: 'form', text: 'Form text' }],
  ])('%s', async (_name, messages, want) => {
    const { of } = await listed({ row: { message: ' Form\n text ' }, messages })
    expect(of(0).lastMessage).toEqual(want)
  })

  it('nothing written at all is null, and a long one is cut', async () => {
    const { of } = await listed({}, { messages: [client(1, 'word '.repeat(2000))] })
    expect(of(0).lastMessage).toBeNull()
    expect(of(1).lastMessage?.text.length).toBeLessThanOrEqual(241)
    expect(of(1).lastMessage?.text.endsWith('word…')).toBe(true)
  })

  it('is right for every inquiry with more messages than one read of the API returns', async () => {
    const minute = (n: number) => new Date(Date.parse(at(0)) + n * 60_000).toISOString()
    const quiet = Array.from({ length: 40 }, (_, i): TestInquiry => ({ messages: [client(1, `first ${i}`), us(2, `last ${i}`)] }))
    const busy = { messages: Array.from({ length: 1100 }, (_, i) => ({ ...client(0, `busy ${i}`), at: minute(i) })) }
    const { of } = await listed(busy, ...quiet)

    const db = createServiceClient()
    const { count } = await db.from('messages').select('id', { count: 'exact', head: true })
    expect(count).toBeGreaterThan(1000)
    expect((await db.from('messages').select('id')).data).toHaveLength(1000)

    expect(of(0).lastMessage?.text).toBe('busy 1099')
    expect(quiet.map((_, i) => of(i + 1).lastMessage?.text)).toEqual(quiet.map((_, i) => `last ${i}`))
  })
})

describe('waiting for us', () => {
  it.each<[string, boolean, TestInquiry]>([
    ['the client wrote last', true, { row: { status: 'qualifying' }, messages: [us(1), client(2)] }],
    ['we wrote last', false, { row: { status: 'qualifying' }, messages: [client(1), us(2)] }],
    ['our draft is not an answer', true, { row: { status: 'qualifying' }, messages: [client(1), { ...us(2), status: 'draft' }] }],
    ['New with no message', true, { row: { status: 'new' } }],
    ['New, and we wrote', false, { row: { status: 'new' }, messages: [us(1)] }],
    ['another open phase with no message', false, { row: { status: 'waiting_guide' } }],
    ['the client wrote last, then the guide', true, { row: { status: 'waiting_guide' }, messages: [client(1), guide(2)] }],
    ['we wrote last, then the guide', false, { row: { status: 'waiting_guide' }, messages: [us(1), guide(2)] }],
    ['New with only a message from the guide', true, { row: { status: 'new' }, messages: [guide(1)] }],
    ['closed', false, { row: { status: 'lost' }, messages: [client(1)] }],
    ['postponed', false, { row: { status: 'postponed', postponed_from: 'new', postponed_until: '2027-03-01' }, messages: [client(1)] }],
  ])('%s: %s', async (_name, want, inquiry) => {
    expect((await listed(inquiry)).of(0).waitingForUs).toBe(want)
  })
})

describe('the trip', () => {
  const form = { trip_country: 'Iceland', party_size: 2, trip_length: '4-7' }
  const ai = { trip_location: 'norway, Gaula', trip_party_size: 3, trip_days: 3 }

  it('a correction by a person, then the AI, then the form', async () => {
    const { of } = await listed({ row: form }, { row: form, ai }, { row: form, ai, confirmedPartySize: 5 }, { row: form, ai, confirmedPartySize: 2 })
    const trip = (i: number) => [of(i).country, of(i).partySize, of(i).tripLength]
    expect([0, 1, 2, 3].map(trip)).toEqual([
      ['Iceland', 2, '4–7 days'],
      ['Norway', 3, '3 days'],
      ['Norway', 5, '3 days'],
      ['Norway', 3, '3 days'],
    ])
  })

  it('without a country of its own: the one of the experience; nothing known is null', async () => {
    const { data } = await createServiceClient().from('experience_pages').select('id, country').limit(1).single()
    const { of } = await listed({ row: { experience_page_id: data!.id } }, {})
    expect(of(0).country).toBe(data!.country)
    expect(of(1)).toMatchObject({ country: null, tripLength: null, summary: null })
  })
})

it('phases: handed_over is Paid, sections, postponed facts, the summary; only fields of the screen', async () => {
  const { of } = await listed(
    { row: { status: 'handed_over' } },
    { row: { status: 'postponed', postponed_from: 'new', postponed_until: '2027-03-01', postponed_client_wrote_at: at(4) } },
    { row: { status: 'awaiting_payment', fa_notes: 'private', angler_phone: '+4712345678' }, ai: { headline: 'Czeka na link' } },
  )
  expect(of(0)).toMatchObject({ phase: 'paid', section: 'closed' })
  expect(of(1)).toMatchObject({ phase: 'postponed', section: 'postponed', postponedUntil: '2027-03-01', clientWrote: true })
  expect(of(2)).toMatchObject({ section: 'open', summary: 'Czeka na link', clientWrote: false })
  expect(Object.keys(of(2)).sort()).toEqual([
    'clientWrote', 'country', 'email', 'id', 'lastActivityAt', 'lastMessage', 'name', 'partySize', 'phase',
    'postponedUntil', 'section', 'summary', 'tripLength', 'waitingForUs',
  ])
})
