/** A conversation from screenshots into the real local database (FA-A.37): whose it is, adding, the phase, creating. Invented people. */
import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import type { ConfirmedMessage, ScreenConversation } from '@fa/db/shared/conversation-screens'
import { createTestInquiries, type TestInquiry } from '@fa/db/testing/inquiries'
import { addConversation, addEmail, alreadyThere, clientsWithContact, proposeClients } from './conversation-import'
import { createPanelInquiry, type PanelInquiry } from './create'

const db = createServiceClient()
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const made: string[] = []
afterAll(async () => { await db.from('inquiries').delete().in('id', made) })

async function inquiries(...list: TestInquiry[]) {
  const { ids } = await createTestInquiries(list)
  made.push(...ids)
  return ids
}
const unique = () => randomUUID().replaceAll('-', '')
/** An invented number that no other run uses. */
const phoneOf = () => `+4477${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
const m = (from: 'client' | 'us', day: string, time: string, text: string): ConfirmedMessage => ({ from, text, day, time, check: false, cut: false })
const contact = (over: Partial<ScreenConversation['contact']>) => ({ name: null, phone: null, email: null, instagram: null, ...over })
const said = (...texts: string[]) => texts.map(text => m('client', '2026-12-10', '14:02', text))

async function stateOf(id: string) {
  const [{ data: row }, { data: messages }, { data: events }] = await Promise.all([
    db.from('inquiries').select('status, created_at, requested_dates, party_size, internal_notes, angler_phone').eq('id', id).single(),
    db.from('messages').select('direction, channel, status, body, occurred_at').eq('inquiry_id', id).order('occurred_at'),
    db.from('inquiry_events').select('type, source, to_status').eq('inquiry_id', id).order('created_at'),
  ])
  return { row: row!, messages: messages ?? [], events: events ?? [] }
}

describe('whose conversation it is', () => {
  it('by phone, however it is written', async () => {
    const phone = phoneOf()
    const [id] = await inquiries({ row: { angler_name: 'Anna Phone', angler_phone: phone, trip_country: 'Iceland', status: 'waiting_guide' } })
    const written = phone.replace(/^\+44(\d{4})(\d{6})$/, '+44 $1 $2')
    const { best, choices } = await proposeClients(db, { contact: contact({ phone: written }), messages: [] })
    expect(best).toMatchObject({ id, name: 'Anna Phone', country: 'Iceland', phase: 'Waiting guide' })
    expect(choices).toHaveLength(1)
  })

  it('two with the same contact: a person chooses, unless one holds the conversation already', async () => {
    const email = `${unique()}@two.test`
    const text = `Is the second week of June free? ${unique()}`
    const [, second] = await inquiries(
      { row: { angler_email: email } },
      { row: { angler_email: email }, messages: [{ who: 'client', body: text, at: '2026-12-10T13:02:00Z', channel: 'whatsapp' }] },
    )
    expect(await proposeClients(db, { contact: contact({ email }), messages: [] })).toMatchObject({ best: null, choices: [{}, {}] })
    expect((await proposeClients(db, { contact: contact({ email }), messages: said(text) })).best?.id).toBe(second)
  })

  it('RED: a name alone points at nobody, it is only offered; with the text it does', async () => {
    const name = `Nadia N${unique().slice(0, 10)}`
    const text = `Three friends, sea trout in spring ${unique()}`
    const [id] = await inquiries({ row: { angler_name: name }, messages: [{ who: 'client', body: text, at: '2026-12-10T13:02:00Z', channel: 'whatsapp' }] })
    const byName = await proposeClients(db, { contact: contact({ name }), messages: said('Something else entirely, not said before') })
    expect(byName.best).toBeNull()
    expect(byName.choices.map(c => c.id)).toEqual([id])
    expect((await proposeClients(db, { contact: contact({ name }), messages: said(text) })).best?.id).toBe(id)
  })

  it('RED: "%" and "_" from a screenshot find nobody', async () => {
    await inquiries({ row: { angler_name: 'Per Cent' } })
    const got = await proposeClients(db, { contact: contact({ name: '%', email: '%@%.%', instagram: '_' }), messages: said('%', '____') })
    expect(got).toEqual({ best: null, choices: [] })
  })
})

describe('adding', () => {
  const talk = [
    m('client', '2026-12-10', '14:02', 'Hello! Is the second week of June still free?'),
    m('us', '2026-12-10', '14:20', 'Yes, 8 to 12 June is open.'),
    m('client', '2026-12-10', '14:21', 'Perfect.'), m('client', '2026-12-10', '14:21', 'Thank you!'),
  ]
  const add = (inquiryId: string, messages = talk) => addConversation(db, { inquiryId, actorId: STAFF, channel: 'whatsapp', messages })

  it('real order, time and channel; nothing waits to be sent and no draft is written', async () => {
    const [id] = await inquiries({ row: { status: 'qualifying', created_at: '2026-12-01T10:00:00Z' } })
    expect(await add(id)).toMatchObject({ added: 4, skipped: 0, phaseOk: true })
    const { messages, events } = await stateOf(id)
    expect(messages.map(x => [x.direction, x.channel, x.status, x.body])).toEqual([
      ['inbound', 'whatsapp', 'received', talk[0].text], ['outbound', 'whatsapp', 'sent', talk[1].text],
      ['inbound', 'whatsapp', 'received', 'Perfect.'], ['inbound', 'whatsapp', 'received', 'Thank you!'],
    ])
    expect(events.filter(e => e.type.startsWith('message.')).every(e => e.source === 'import')).toBe(true)
  })

  it('the same screenshots a second time add nothing; an overlapping one adds only what is new', async () => {
    const [id] = await inquiries({ row: { status: 'qualifying' } })
    await add(id)
    expect(await alreadyThere(db, id, talk)).toEqual([0, 1, 2, 3])
    expect(await add(id)).toMatchObject({ added: 0, skipped: 4 })
    expect(await add(id, [...talk.slice(2), m('us', '2026-12-10', '15:00', 'See you in June.')])).toMatchObject({ added: 1, skipped: 2 })
    expect((await stateOf(id)).messages).toHaveLength(5)
  })

  it('two clicks at the same moment save it once', async () => {
    const [id] = await inquiries({ row: { status: 'qualifying' } })
    const results = await Promise.all([add(id), add(id), add(id)])
    expect(results.map(r => r.added).sort()).toEqual([0, 0, 4])
    const { messages, events } = await stateOf(id)
    expect(messages).toHaveLength(4)
    expect(events.filter(e => e.type.startsWith('message.'))).toHaveLength(4)
  })

  it('a client\'s message newer than the phase moves it as always; an older one changes nothing', async () => {
    const since = '2026-12-01T10:00:00Z'
    const [old, fresh, postponed, back] = await inquiries(
      { row: { status: 'new' } }, { row: { status: 'new', created_at: since } },
      { row: { status: 'postponed', postponed_from: 'qualifying', postponed_until: '2027-06-01' } }, { row: { status: 'postponed', postponed_from: 'qualifying', postponed_until: '2027-06-01', created_at: since } },
    )
    for (const id of [old, fresh, postponed, back]) expect(await add(id)).toMatchObject({ added: 4, phaseOk: true })
    expect((await stateOf(old)).row.status).toBe('new')
    expect((await stateOf(fresh)).row.status).toBe('qualifying')
    const { data: marks } = await db.from('inquiries').select('id, status, postponed_client_wrote_at').in('id', [postponed, back])
    expect(marks!.find(x => x.id === postponed)).toMatchObject({ status: 'postponed', postponed_client_wrote_at: null })
    expect(marks!.find(x => x.id === back)!.postponed_client_wrote_at).not.toBeNull()
  })

  it('RED: a date in the future is refused, nothing is saved', async () => {
    const [id] = await inquiries({ row: { status: 'qualifying' } })
    await expect(add(id, [...talk, m('client', '2099-01-01', '10:00', 'From the future')])).rejects.toThrow('A message cannot have a date in the future.')
    expect((await stateOf(id)).messages).toHaveLength(0)
  })
})

describe('a new inquiry', () => {
  const create = async (over: Partial<PanelInquiry>) => {
    const id = randomUUID()
    made.push(id)
    await createPanelInquiry(db, {
      id, actorId: STAFF, name: 'Bo Created', email: null, phone: null, instagram: `bo.${unique().slice(0, 20)}`, country: 'Iceland', dates: [], people: null,
      origin: 'instagram', receivedOn: '2026-12-01', message: null, conversation: null, ...over,
    })
    return stateOf(id)
  }
  const client = m('client', '2026-12-10', '14:02', 'Hi, we are three friends.')
  const us = m('us', '2026-12-09', '09:00', 'Hi Bo, thanks for the follow!')

  it('with a reply from us: Collecting info; dated by the client\'s first message', async () => {
    const { row, messages } = await create({ conversation: { channel: 'instagram', messages: [client, us] } })
    expect(row).toMatchObject({ status: 'qualifying', party_size: null, internal_notes: 'Source: instagram' })
    expect(Date.parse(row.created_at)).toBe(Date.parse('2026-12-10T13:02:00Z'))
    expect(messages.map(x => x.direction)).toEqual(['outbound', 'inbound'])
  })

  it('with only the client: New, and it stays there', async () => {
    const { row, events } = await create({ conversation: { channel: 'instagram', messages: [client] } })
    expect(row.status).toBe('new')
    expect(events.map(e => e.type)).not.toContain('status.changed')
  })

  it('typed by hand: New, on the day given', async () => {
    const { row, messages } = await create({ instagram: null, phone: '+44 7700 900155', message: 'Call me' })
    expect(row).toMatchObject({ status: 'new', angler_phone: '+447700900155' })
    expect(row.created_at.slice(0, 10)).toBe('2026-12-01')
    expect(messages).toHaveLength(0)
  })

  it('is found by its contact afterwards; an e-mail can be added once', async () => {
    const instagram = `eva.${unique().slice(0, 20)}`
    await create({ instagram })
    const [found, ...others] = await clientsWithContact(db, { email: null, phone: null, instagram })
    expect(others).toEqual([])
    const email = `${unique()}@eva.test`
    await addEmail(db, { inquiryId: found.id, actorId: STAFF, email })
    expect((await clientsWithContact(db, { email: email.toUpperCase(), phone: null, instagram: null })).map(c => c.id)).toEqual([found.id])
    await expect(addEmail(db, { inquiryId: found.id, actorId: STAFF, email: 'other@eva.test' })).rejects.toThrow('has an e-mail already')
  })
})
