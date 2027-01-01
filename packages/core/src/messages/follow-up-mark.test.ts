/** Which follow-up a message was, written when it goes out (FA-A.47), on the real local database. */
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry, type TestMessage } from '@fa/db/testing/inquiries'
import { readStanding } from '../inquiries/standing'
import { addConversation } from '../inquiries/conversation-import'
import { followUpMark, noteFollowUp } from './follow-up-mark'
import { recordMail } from './mailbox-mail'
import { saveSentByHand } from './send'

const db = createServiceClient()
const ACTOR = { kind: 'admin' as const }
/** staff@seed.test */
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const client = (days: number): TestMessage => ({ who: 'client', at: ago(days), arrived: ago(days), body: 'from the client' })
const us = (days: number, more: Partial<TestMessage> = {}): TestMessage => ({ who: 'us', at: ago(days), arrived: ago(days), body: 'from us', ...more })

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const remove of cleanUp) await remove()
  cleanUp = []
})
async function make(...messages: TestMessage[]) {
  const inquiry: TestInquiry = { row: { status: 'qualifying', created_at: ago(60) }, messages }
  const { ids, remove } = await createTestInquiries([inquiry])
  cleanUp.push(remove)
  return ids[0]
}
const steps = async (id: string) => (await db.from('inquiry_events').select('type, payload').eq('inquiry_id', id).order('occurred_at')).data!
  .map(e => [e.type, (e.payload as { follow_up?: unknown }).follow_up])
const due = async (id: string) => (await readStanding(db, id))?.due

/** "SMS from my phone": no provider is called. */
async function send(inquiryId: string) {
  const { data } = await db.from('messages').insert({
    id: randomUUID(), inquiry_id: inquiryId, channel: 'sms', direction: 'outbound', counterpart: 'angler', status: 'draft', drafted_by: 'admin', body: 'x', occurred_at: ago(0),
  }).select('id').single()
  await saveSentByHand(db, { inquiryId, draftId: data!.id, body: 'x', draftedBy: 'admin', actor: ACTOR })
}

describe('a message from the panel', () => {
  it('that is the second follow-up says so, and the inquiry leaves "Dziś"', async () => {
    const id = await make(client(12), us(11), us(6))
    expect(await due(id)).toMatchObject({ kind: 'client', step: 2 })
    await send(id)
    expect(await steps(id)).toEqual([['message.sent', 2]])
    expect(await due(id)).toBeNull()
  })

  it('an answer to the client carries none', async () => {
    const id = await make(us(6), client(3))
    await send(id)
    expect(await steps(id)).toEqual([['message.sent', undefined]])
    expect(await due(id)).toBeNull()
  })

  it('an automatic mail and a draft are no follow-up and break no silence', async () => {
    const id = await make(client(12), us(11), us(4, { automatic: true }), us(3, { status: 'draft' }))
    expect(await due(id)).toEqual({ kind: 'client', step: 1, clientDays: 12, ourDays: 11 })
    expect(await followUpMark(db, id)).toEqual({ follow_up: 1 })
  })

  it('goes out all the same when the step cannot be worked out', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = { from: () => { throw new Error('no database') } } as unknown as typeof db
    expect(await followUpMark(broken, randomUUID())).toEqual({})
    await expect(noteFollowUp(broken, randomUUID(), () => true, ACTOR)).resolves.toBeUndefined()
  })
})

describe('a message stored by the database', () => {
  const mail = (inquiryId: string, sentAt: string) => recordMail(db, {
    inquiryId, direction: 'outbound', counterpart: 'angler', subject: 'Trip', body: 'x', externalId: randomUUID(), sentAt, messageId: null, inReplyTo: null, references: [],
  })

  it('the third one from our own mailbox is recorded once in an event of its own', async () => {
    const id = await make(client(30), us(29), us(26), us(20))
    const messageId = await mail(id, ago(0))
    for (let i = 0; i < 2; i++) await noteFollowUp(db, id, m => m.id === messageId, { kind: 'system' })
    expect(await steps(id)).toEqual(expect.arrayContaining([['message.sent', undefined], ['message.follow_up_set', 3]]))
    expect(await steps(id)).toHaveLength(2)
    expect(await due(id)).toBeNull()
  })

  it('one from days ago is not: an old conversation added now does not count as sent since this release', async () => {
    const id = await make(client(30), us(29), us(26), us(20))
    const messageId = await mail(id, ago(5))
    await noteFollowUp(db, id, m => m.id === messageId, { kind: 'system' })
    expect(await steps(id)).toEqual([['message.sent', undefined]])
    expect(await due(id)).toMatchObject({ kind: 'client', step: 3 })
  })

  it('one from a screenshot is recorded too', async () => {
    const id = await make(client(12), us(11))
    const at = new Date(Date.now() - 60_000)
    const [day, time] = [at.toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' }), at.toLocaleTimeString('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' })]
    await addConversation(db, { inquiryId: id, actorId: STAFF, channel: 'whatsapp', messages: [{ from: 'us', text: 'Still there?', day, time, cut: false, check: false }] })
    expect(await steps(id)).toContainEqual(['message.follow_up_set', 1])
  })
})
