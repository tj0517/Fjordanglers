/** The card of an inquiry (FA-A.23): what is read, and the engine's two new changes, on the real local database. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry, type TestMessage } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import type { EventClient } from '../events/emit'
import { readInquiryCard } from './card'
import { changeReturnDate } from './return-date'
import { nextStatuses, STATUSES } from './state'

const at = (hour: number) => `2026-11-10T${String(hour).padStart(2, '0')}:00:00+00:00`
const message = (who: TestMessage['who'], hour: number, over: Partial<TestMessage> = {}): TestMessage => ({ who, at: at(hour), arrived: at(hour), body: `${who} ${hour}`, ...over })

let staff: RoleTestUser
beforeAll(async () => { staff = await createRoleTestUser('staff') })
afterAll(async () => { await staff.remove() })

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})
async function make(inquiry: TestInquiry): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ ...inquiry, row: { created_at: at(0), ...inquiry.row } }])
  cleanUp.push(remove)
  return ids[0]
}
const card = async (id: string) => (await readInquiryCard(id))!
const db = createServiceClient()

describe('the conversation', () => {
  it('the form first, then oldest first, every channel and author; nothing that reached no one', async () => {
    const id = await make({
      row: { message: ' Two days\nin March? ' },
      messages: [
        message('guide', 6, { channel: 'instagram' }), message('client', 2, { channel: 'whatsapp' }), message('us', 1),
        message('us-to-guide', 5, { status: 'delivered' }), message('client', 4, { channel: 'instagram' }), message('us', 3, { status: 'read', channel: 'whatsapp' }),
        ...['draft', 'queued', 'failed'].map((status, i) => message('us', 7 + i, { status })),
      ],
    })
    expect((await card(id)).thread.map(m => [m.from, m.channel, m.text])).toEqual([
      ['client', 'form', 'Two days\nin March?'],
      ['us', 'email', 'us 1'], ['client', 'whatsapp', 'client 2'], ['us', 'whatsapp', 'us 3'],
      ['client', 'instagram', 'client 4'], ['us-to-guide', 'email', 'us-to-guide 5'], ['guide', 'instagram', 'guide 6'],
    ])
  })

  it.each([['web_form', 'form'], [null, 'form'], ['manual', 'typed']] as const)('an inquiry with the source %s starts with the kind "%s" (FA-A.37)', async (source, channel) => {
    const { thread } = await card(await make({ row: { message: 'Hello', source }, messages: [message('client', 1)] }))
    expect(thread.map(m => m.channel)).toEqual([channel, 'email'])
  })

  it('the form stays first when a message has an earlier date, and the text is never cut', async () => {
    const long = 'word '.repeat(4000)
    const { thread } = await card(await make({ row: { message: 'Form', created_at: at(5) }, messages: [message('client', 1, { body: long })] }))
    expect(thread.map(m => m.channel)).toEqual(['form', 'email'])
    expect(thread[1].text).toBe(long)
  })

  it('is whole above the 1000 rows of one read', async () => {
    const messages = Array.from({ length: 1100 }, (_, i) => message('client', 1, { body: `m${i}`, at: new Date(Date.parse(at(1)) + i * 1000).toISOString() }))
    const { thread } = await card(await make({ messages }))
    expect(thread.map(m => m.text)).toEqual(messages.map(m => m.body))
  })

  it('shown up to: the newest arrival on the screen, not a draft and not the date of writing', async () => {
    const id = await make({ messages: [message('client', 2, { arrived: at(8) }), message('us', 5), message('us', 9, { status: 'draft' })] })
    expect(Date.parse((await card(id)).seenThrough)).toBe(Date.parse(at(8)))
    expect(Date.parse((await card(await make({}))).seenThrough)).toBe(Date.parse(at(0)))
  })
})

describe('facts', () => {
  it('nothing known is null; there is no such inquiry: null', async () => {
    expect(await card(await make({}))).toMatchObject({
      phone: null, country: null, tripLength: null, summary: null, handedOver: null, postponedUntil: null, thread: [], history: [], depositPaid: false,
    })
    expect(await readInquiryCard('a2300000-0000-4000-8000-00000000dead')).toBeNull()
  })

  it.each(STATUSES)('%s: offers exactly nextStatuses()', async (status) => {
    const from = status === 'postponed' ? 'waiting_guide' : null
    const { next } = await card(await make({ row: { status, ...(from != null ? { postponed_from: from, postponed_until: '2027-03-01' } : {}) } }))
    expect(next).toEqual(nextStatuses(status, from))
  })

  it('the summary, and who handed over', async () => {
    const id = await make({
      row: { status: 'paid', handed_over_at: at(3), handed_over_by: staff.id },
      ai:  { headline: 'Czeka', details: { agreed: ['2 dni'], missing: [], next_step: 'Cena' } },
    })
    expect(await card(id)).toMatchObject({
      summary: { headline: 'Czeka', agreed: ['2 dni'], missing: [], nextStep: 'Cena' }, handedOver: { at: at(3), by: staff.email },
    })
  })
})

it('a failed read throws, never a shorter card', async () => {
  const id = await make({})
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:9'
  try { await expect(readInquiryCard(id)).rejects.toThrow() } finally { process.env.NEXT_PUBLIC_SUPABASE_URL = url }
})

describe('silence (FA-A.25)', () => {
  // Four Warsaw days after the messages of at().
  const FOUR_DAYS_ON = Date.parse('2026-11-14T10:00:00Z')
  const silence = async (inquiry: TestInquiry) => (await readInquiryCard(await make(inquiry), FOUR_DAYS_ON))!.standing.silence

  it('the same counters as the list: the client\'s silence, our last message, the guide\'s silence', async () => {
    expect(await silence({ row: { status: 'offer_presented' }, messages: [message('client', 1), message('us', 2), message('us-to-guide', 3)] }))
      .toEqual({ client: 4, ours: 4, guide: 4 })
    expect(await silence({ row: { status: 'offer_presented' }, messages: [message('us', 1), message('client', 2), message('us-to-guide', 3), message('guide', 4)] }))
      .toEqual({ client: null, ours: null, guide: null })
  })

  it('an automatic mail does not break a silence, and closed phases have none', async () => {
    expect(await silence({ row: { status: 'qualifying' }, messages: [message('client', 1), message('us', 2, { automatic: true })] }))
      .toEqual({ client: null, ours: null, guide: null })
    expect(await silence({ row: { status: 'qualifying' } })).toEqual({ client: 4, ours: null, guide: null })
    expect(await silence({ row: { status: 'completed' }, messages: [message('us', 1)] })).toEqual({ client: null, ours: null, guide: null })
  })
})

describe('changeReturnDate()', () => {
  const MARK = '2026-11-20T10:00:00+00:00'
  const postponed = () => make({ row: { status: 'postponed', postponed_from: 'qualifying', postponed_until: '2099-03-01', postponed_client_wrote_at: MARK } })
  const row = async (id: string) => (await db.from('inquiries').select('status, postponed_from, postponed_until, postponed_client_wrote_at').eq('id', id).single()).data
  const before = { status: 'postponed', postponed_from: 'qualifying', postponed_until: '2099-03-01', postponed_client_wrote_at: MARK }
  const change = (id: string, to: string, over: { from?: string; client?: EventClient } = {}) =>
    changeReturnDate(over.client ?? db, id, { from: over.from ?? '2099-03-01', to, actor: { kind: 'admin', id: staff.id } })

  it('stays Postponed, the mark stays, and the history has both dates and the person', async () => {
    const id = await postponed()
    await change(id, '2099-04-01')
    expect(await row(id)).toEqual({ ...before, postponed_until: '2099-04-01' })
    expect((await card(id)).history).toMatchObject([
      { type: 'inquiry.return_date_changed', payload: { from: '2099-03-01', to: '2099-04-01' }, actor: 'admin', actorName: staff.email },
    ])
  })

  it.each<[string, string, { from?: string }, RegExp]>([
    ['a past date', '2020-01-01', {}, /in the past/],
    ['a day that does not exist', '2099-02-30', {}, /Invalid return date/],
    ['the same date', '2099-03-01', {}, /already the return date/],
    ['somebody changed it first', '2099-04-01', { from: '2099-02-01' }, /changed underneath us/],
  ])('RED: %s is refused, no write and no event', async (_name, to, over, why) => {
    const id = await postponed()
    await expect(change(id, to, over)).rejects.toThrow(why)
    expect(await row(id)).toEqual(before)
    expect((await card(id)).history).toEqual([])
  })

  it('RED: an inquiry that is not postponed is refused', async () => {
    const id = await make({ row: { status: 'qualifying' } })
    await expect(change(id, '2099-04-01')).rejects.toThrow(/not postponed until/)
  })

  it('RED: a failed event brings the old date back', async () => {
    const id = await postponed()
    const broken = { from: (table: string) => db.from(table === 'inquiry_events' ? 'no_such_table' as 'inquiry_events' : table as 'inquiries') } as unknown as EventClient
    await expect(change(id, '2099-04-01', { client: broken })).rejects.toThrow(/rolled back/)
    expect(await row(id)).toEqual(before)
    expect((await card(id)).history).toEqual([])
  })
})
