/** The query behind the Inquiries list (FA-A.22), against the real local database. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry, type TestMessage } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import { emitEvent } from '../events/emit'
import { listInquiries } from './list'
import { returnFromPostponed } from './postponed-return'
import { transition } from './state'
import { markInquiryRead, readingSince } from './read-marks'

const at = (hour: number) => `2026-11-10T${String(hour).padStart(2, '0')}:00:00+00:00`
const CREATED = at(0)

let reader: RoleTestUser
beforeAll(async () => { reader = await createRoleTestUser('staff') })
afterAll(async () => { await reader.remove() })

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

/** Creates them and returns their rows of the list, in the order of the list. */
/** The screen's clock on the day of the messages, so that no silence has grown yet. */
async function listed(...inquiries: TestInquiry[]) {
  return listedAt(Date.parse(at(20)), ...inquiries)
}

/** The same, with the screen's clock at `now`. */
async function listedAt(now: number, ...inquiries: TestInquiry[]) {
  const { ids, remove } = await createTestInquiries(inquiries.map(i => ({ ...i, row: { created_at: CREATED, ...i.row } })))
  cleanUp.push(remove)
  const items = (await listInquiries(reader.id, now)).filter(i => ids.includes(i.id))
  return { items, of: (index: number) => items.find(i => i.id === ids[index])!, order: items.map(i => ids.indexOf(i.id)) }
}

const client = (hour: number, body = 'from the client'): TestMessage => ({ who: 'client', at: at(hour), body })
const us = (hour: number, body = 'from us'): TestMessage => ({ who: 'us', at: at(hour), body })
const guide = (hour: number, body = 'from the guide'): TestMessage => ({ who: 'guide', at: at(hour), body })

describe('order', () => {
  it('what is due first; in each part New first, then the latest activity; a draft does not move an inquiry up', async () => {
    const { order, of } = await listed(
      { row: { status: 'qualifying' }, messages: [client(5), { ...us(20), status: 'draft' }] },
      { row: { status: 'waiting_guide' }, messages: [client(9)] },
      { row: { status: 'new', created_at: at(2) } },
      { row: { status: 'new' }, messages: [us(3)] },
      { row: { status: 'offer_presented' }, messages: [us(7)] },
    )
    // The two we have answered wait for the client: they stand under the three we owe a reply (FA-A.47).
    expect(order).toEqual([2, 1, 0, 3, 4])
    expect(Date.parse(of(0).lastActivityAt)).toBe(Date.parse(at(5)))
    expect(Date.parse(of(2).lastActivityAt)).toBe(Date.parse(at(2)))
  })
})

it('the requested dates, each once and in order, and the name of the trip page (FA-A.46)', async () => {
  const { data: page } = await createServiceClient().from('experience_pages').select('id, experience_name').limit(1).single()
  const { of } = await listed(
    { row: { requested_dates: ['2027-02-12', '2027-02-10', '2027-02-12'], experience_page_id: page?.id } },
    { row: { requested_dates: null } },
  )
  expect([of(0).requestedDates, of(0).tripTitle]).toEqual([['2027-02-10', '2027-02-12'], page?.experience_name])
  expect([of(1).requestedDates, of(1).tripTitle]).toEqual([[], null])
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

  it.each([['web_form', 'form'], [null, 'form'], ['manual', 'typed']] as const)('with no message yet, the source %s gives the kind "%s" (FA-A.37)', async (source, channel) => {
    const { of } = await listed({ row: { message: 'Hello', source } })
    expect(of(0).lastMessage).toEqual({ from: 'client', channel, text: 'Hello' })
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
    { row: { status: 'awaiting_payment', fa_notes: 'private', angler_phone: '+4712345678' }, ai: { headline: 'Czeka na link', details: { next_step: ' Wysłać link do wpłaty. ', agreed: [] } } },
    { row: { status: 'qualifying' }, ai: { headline: 'Pyta o termin', details: { next_step: '' } } },
  )
  expect(of(0)).toMatchObject({ phase: 'paid', section: 'closed' })
  expect(of(1)).toMatchObject({ phase: 'postponed', section: 'postponed', postponedUntil: '2027-03-01', clientWrote: true })
  expect(of(2)).toMatchObject({ section: 'open', summary: 'Czeka na link', nextStep: 'Wysłać link do wpłaty.', clientWrote: false })
  expect([of(0).nextStep, of(3).nextStep]).toEqual([null, null])   // nothing written by the AI; an empty next step
  expect(Object.keys(of(2)).sort()).toEqual([
    'clientWrote', 'country', 'due', 'email', 'id', 'lastActivityAt', 'lastMessage', 'missing', 'name', 'newsAt', 'nextStep', 'partySize', 'phase',
    'postponedUntil', 'requestedDates', 'section', 'silence', 'summary', 'tripLength', 'tripTitle', 'unread', 'waitingForUs', 'wentSilent',
  ])
})

describe('unread', () => {
  const START = at(10)
  const db = createServiceClient()
  let people: RoleTestUser[] = []
  beforeAll(async () => { people = await Promise.all([createRoleTestUser('staff'), createRoleTestUser('staff')]) })
  afterAll(async () => { await Promise.all(people.map(user => user.remove())) })
  afterEach(async () => { await db.from('inquiry_read_starts').delete().in('user_id', people.map(user => user.id)) })
  /** Someone who opened the list for the first time at START. */
  async function person(index = 0): Promise<string> {
    const { error } = await db.from('inquiry_read_starts').insert({ user_id: people[index].id, started_at: START })
    if (error != null) throw error
    return people[index].id
  }

  async function make(...inquiries: TestInquiry[]) {
    const { ids, remove } = await createTestInquiries(inquiries)
    cleanUp.push(remove)
    return ids
  }
  const unreadOf = async (userId: string, ids: string[]) => {
    const items = await listInquiries(userId)
    return ids.map(id => items.find(i => i.id === id)!.unread)
  }
  const old = { created_at: at(1) }
  const message = (who: TestMessage['who'], hour: number, over: Partial<TestMessage> = {}): TestMessage => ({ who, at: at(hour), arrived: at(hour), body: 'x', ...over })

  it.each<[string, boolean, TestInquiry]>([
    ['a new inquiry', true, { row: { created_at: at(11) } }],
    ['an inquiry from before the start', false, { row: old }],
    ['a message from the client', true, { row: old, messages: [message('client', 11)] }],
    ['a message from the guide', true, { row: old, messages: [message('guide', 11)] }],
    ['our message to the client', false, { row: old, messages: [message('us', 11)] }],
    ['our message to the guide', false, { row: old, messages: [message('us-to-guide', 11)] }],
    ['the client wrote, then we did', true, { row: old, messages: [message('client', 11), message('us', 12)] }],
    ['a message from before the start', false, { row: old, messages: [message('client', 9)] }],
    ['an old message linked to the inquiry only now', true, { row: old, messages: [message('client', 5, { arrived: at(11) })] }],
    ['in Postponed', true, { row: { ...old, status: 'postponed', postponed_from: 'new', postponed_until: '2027-03-01' }, messages: [message('client', 11)] }],
    ['in Closed', true, { row: { ...old, status: 'lost' }, messages: [message('client', 11)] }],
  ])('%s: %s', async (_name, want, inquiry) => {
    expect(await unreadOf(await person(), await make(inquiry))).toEqual([want])
  })

  it('an inquiry typed in by hand with an earlier date is news too: its creation counts', async () => {
    const [id] = await make({ row: old })
    await db.from('inquiry_events').insert({ inquiry_id: id, type: 'inquiry.created', actor_kind: 'admin', source: 'app', occurred_at: at(1), created_at: at(11) })
    expect(await unreadOf(await person(), [id])).toEqual([true])
  })

  it('reading clears it for one person only, up to what was shown; a later message lights it again', async () => {
    const [me, other] = [await person(0), await person(1)]
    const ids = await make({ row: old, messages: [message('client', 11), message('guide', 12)] })
    await markInquiryRead(me, ids[0], at(11))
    expect(await unreadOf(me, ids)).toEqual([true]) // the guide's message was not on the screen
    await markInquiryRead(me, ids[0], at(12))
    expect([await unreadOf(me, ids), await unreadOf(other, ids)]).toEqual([[false], [true]])
    await markInquiryRead(me, ids[0], at(11)) // an older tab does not bring it back
    expect(await unreadOf(me, ids)).toEqual([false])
    await db.from('messages').insert({ inquiry_id: ids[0], channel: 'email', direction: 'inbound', counterpart: 'angler', status: 'received', body: 'x', created_at: at(13) })
    expect(await unreadOf(me, ids)).toEqual([true])
  })

  it('nothing is lit the first time a person opens the list, and the start does not move later', async () => {
    const newcomer = people[0]
    const ids = await make({ messages: [message('client', 11)] }, {})
    // Only these: other suites write to the same database meanwhile, and what they add now is unread.
    expect(await unreadOf(newcomer.id, ids)).toEqual([false, false])
    const { since } = await readingSince(newcomer.id)
    await listInquiries(newcomer.id)
    expect(await readingSince(newcomer.id)).toEqual({ since, firstTime: false })
  })

  it('is right above 1000 read marks and 1000 messages of one read', async () => {
    const me = await person()
    const ids = await make(...Array.from({ length: 1050 }, (): TestInquiry => ({ row: old, messages: [message('client', 11)] })))
    const lit = new Set([ids[0], ids[524], ids[1049]])
    const read = ids.filter(id => !lit.has(id)).map(id => ({ user_id: me, inquiry_id: id, seen_through: at(11) }))
    // One person has 1047 marks, and everyone's are in the same table.
    const { error } = await db.from('inquiry_read_marks').insert([...read, ...ids.map(id => ({ user_id: reader.id, inquiry_id: id, seen_through: at(11) }))])
    expect(error).toBeNull()
    expect((await db.from('inquiry_read_marks').select('inquiry_id').eq('user_id', me)).data).toHaveLength(1000)
    const unread = (await listInquiries(me)).filter(i => ids.includes(i.id) && i.unread).map(i => i.id)
    expect(unread.sort()).toEqual([...lit].sort())
  })
})

describe('silence and "Do odezwania się dziś" (FA-A.25)', () => {
  // Four Warsaw days after the messages of at().
  const FOUR_DAYS_ON = Date.parse('2026-11-14T10:00:00Z')

  it('counts the client\'s silence, our last message and the guide\'s silence; automatic mails and drafts do not count', async () => {
    const { of } = await listedAt(FOUR_DAYS_ON,
      { row: { status: 'offer_presented' }, messages: [client(1), us(2)] },
      { row: { status: 'offer_presented' }, messages: [us(1), client(2)] },
      { row: { status: 'qualifying' }, messages: [client(1), { ...us(2), automatic: true }, { ...us(3), status: 'draft' }] },
      { row: { status: 'waiting_guide' }, messages: [us(1), { ...us(2), who: 'us-to-guide' }] },
      { row: { status: 'waiting_guide' }, messages: [client(1), { ...us(2), who: 'us-to-guide' }, guide(3)] },
      { row: { status: 'waiting_guide' }, messages: [client(1)] },
      { row: { status: 'qualifying' } },
      { row: { status: 'lost' }, messages: [us(1)] },
    )
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(i => of(i).silence)).toEqual([
      { client: 4, ours: 4, guide: null },
      { client: null, ours: null, guide: null },
      { client: null, ours: null, guide: null },
      { client: 4, ours: 4, guide: 4 },
      { client: null, ours: null, guide: null },
      { client: null, ours: null, guide: null },
      { client: 4, ours: null, guide: null },
      { client: null, ours: null, guide: null },
    ])
  })

  it('the section holds what is due, New, and nothing closed; the rest stays in the main list', async () => {
    const day = (d: number, hour = 9) => `2026-11-${String(d).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00+00:00`
    const ours = (d: number): TestMessage => ({ who: 'us', at: day(d), body: 'from us' })
    const toGuide = (d: number): TestMessage => ({ who: 'us-to-guide', at: day(d), body: 'to the guide' })
    const { of } = await listedAt(FOUR_DAYS_ON,
      { row: { status: 'qualifying' }, messages: [ours(12)] },
      { row: { status: 'qualifying' }, messages: [ours(13)] },
      { row: { status: 'waiting_guide' }, messages: [toGuide(13)] },
      { row: { status: 'waiting_guide' }, messages: [toGuide(14)] },
      { row: { status: 'offer_presented' }, messages: [ours(11)] },
      { row: { status: 'offer_presented' }, messages: [ours(12)] },
      { row: { status: 'awaiting_payment' }, messages: [ours(12)] },
      { row: { status: 'new' } },
      { row: { status: 'paid' }, messages: [ours(1)] },
    )
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => [of(i).section, of(i).due?.kind ?? null])).toEqual([
      ['today', 'client'], ['open', null],
      ['today', 'guide'], ['open', null],
      ['today', 'client'], ['open', null],
      ['today', 'client'],
      ['today', 'reply'],
      ['closed', null],
    ])
  })

  it('back from Postponed: in the section, on top, until we write, whoever brought it back and whenever (FA-A.47)', async () => {
    // A far date, so that a run of the cron in another test file never takes these.
    const back = { row: { status: 'postponed' as const, postponed_from: 'offer_presented', postponed_until: '2099-03-01' }, messages: [client(1)] }
    const { ids, remove } = await createTestInquiries([back, back, back, { row: { status: 'qualifying' }, messages: [us(1)] }])
    cleanUp.push(remove)
    const db = createServiceClient()
    expect(await returnFromPostponed(db, { id: ids[0], postponed_from: 'offer_presented' })).toBe('returned')
    await transition(db, ids[1], 'offer_presented', { actor: { kind: 'system' } })
    await transition(db, ids[2], 'offer_presented', { actor: { kind: 'system' }, source: 'cron' })
    await emitEvent(db, {
      inquiryId: ids[3], type: 'status.changed', actor: { kind: 'system' }, source: 'cron',
      fromStatus: 'postponed', toStatus: 'qualifying', occurredAt: new Date(Date.now() - 2 * 86_400_000),
    })

    const items = (await listInquiries(reader.id)).filter(i => ids.includes(i.id))
    const of = (i: number) => items.find(item => item.id === ids[i])!
    expect([0, 1, 2, 3].map(i => of(i).due)).toEqual([true, false, true, true].map(byDate => ({ kind: 'returned', on: expect.any(String), byDate })))
    expect([0, 1, 2, 3].map(i => of(i).section)).toEqual(['today', 'today', 'today', 'today'])
    // The section is on top, and in it what came back today goes first.
    const all = await listInquiries(reader.id)
    const section = all.filter(i => i.section === 'today')
    expect(all.slice(0, section.length)).toEqual(section)
    const reasons = section.map(i => i.due?.kind)
    expect(reasons).toEqual([...reasons].sort((a, b) => Number(b === 'returned') - Number(a === 'returned')))
  })
})
