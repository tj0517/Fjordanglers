/**
 * FA-A.34 against the local database: the writes that make a paid client ready, and the only two
 * functions a guide's clients are read through.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import { createGuideRequest, withdrawGuideRequest } from '../guide-requests/send'
import { readCareBoard } from './care-board'
import { confirmTripDates } from './care-write'
import { readClientReady } from './client-ready-read'
import { allowNoDates, assignGuide, setGuideAmount } from './client-ready-write'
import { clientForGuide, clientsForGuide } from './guide-clients'

const db = createServiceClient()
const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }
const [A, B, PAGE_GUIDE] = [randomUUID(), randomUUID(), randomUUID()]
const DATES = { start: '2027-05-06', end: '2027-05-09' }

let users: RoleTestUser[] = []
const cleanUp: (() => Promise<void>)[] = []
const actor = () => ({ kind: 'admin' as const, id: users[0].id })

beforeAll(async () => {
  users = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('guide')])
  const { error } = await db.from('guides').insert([
    { id: A, user_id: users[0].id, full_name: 'Ready Guide A', country: 'Iceland', slug: `ready-${A}` },
    { id: B, user_id: users[1].id, full_name: 'Ready Guide B', country: 'Iceland', slug: `ready-${B}` },
    { id: PAGE_GUIDE, user_id: null, full_name: 'Ready Page Guide', country: 'Iceland', slug: `ready-${PAGE_GUIDE}` },
  ])
  if (error != null) throw new Error(error.message)
})
afterAll(async () => {
  for (const remove of cleanUp) await remove()
  await db.from('guides').delete().in('id', [A, B, PAGE_GUIDE])
  await Promise.all(users.map(u => u.remove()))
})

async function make(row: Record<string, unknown> = {}, rest: Omit<TestInquiry, 'row'> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { ...PAID, ...row }, ...rest }])
  cleanUp.push(remove)
  return ids[0]
}
const noOf = async (id: string) => (await db.from('inquiries').select('guide_assignment_no').eq('id', id).single()).data!.guide_assignment_no
const assign = async (id: string, guideId: string) => assignGuide(db, id, { guideId, assignmentNo: await noOf(id), actor: actor() })
const pay = async (id: string, amount = '2000', lines: { name: string; amount: string }[] = []) =>
  setGuideAmount(db, id, { form: { amount, currency: 'EUR', lines }, assignmentNo: await noOf(id), actor: actor() })
const dates = (id: string) => confirmTripDates(db, id, { ...DATES, actor: actor() })
const sees = async (guideId: string, id: string) => {
  const [one, list] = await Promise.all([clientForGuide(guideId, id), clientsForGuide(guideId)])
  // The two functions must never disagree.
  expect(list.find(c => c.inquiryId === id) ?? null).toEqual(one)
  return one != null
}
const typesOf = async (id: string) => ((await db.from('inquiry_events').select('type').eq('inquiry_id', id).order('type')).data ?? []).map(e => e.type)

describe('which clients a guide may see', () => {
  it('paid, assigned, dates and amount confirmed → returned to that guide with exactly the agreed fields', async () => {
    const id = await make({
      angler_phone: '+1 555 010 0199', trip_country: 'Iceland', party_size: 2, internal_deal_total_eur: 2400, internal_commission_eur: 400,
      deposit_amount_cents: 40000, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: '2026-12-01', requested_dates: ['2027-07-01'], guide_id: PAGE_GUIDE,
    }, { confirmedPartySize: 3 })
    await assign(id, A)
    await dates(id)
    await pay(id, '2000', [{ name: 'Guiding, 4 days', amount: '1600' }, { name: 'Boat', amount: '400' }])

    const client = await clientForGuide(A, id)
    expect(Object.keys(client!).sort()).toEqual([
      'amountCents', 'anglers', 'country', 'currency', 'email', 'end', 'inquiryId', 'lines', 'name', 'phone', 'start', 'voucher',
    ])
    expect(client).toEqual({
      inquiryId: id, name: 'Test Client', email: `client-${id}@inquiry.test`, phone: '+1 555 010 0199', anglers: 3, country: 'Iceland',
      start: DATES.start, end: DATES.end, voucher: false, amountCents: 200000, currency: 'EUR',
      lines: [{ name: 'Guiding, 4 days', cents: 160000 }, { name: 'Boat', cents: 40000 }],
    })
    expect(Object.keys(client!.lines[0])).toEqual(['name', 'cents'])
    expect(await sees(A, id)).toBe(true)
    // RED: neither another guide nor the guide of the page the inquiry came from.
    expect(await sees(B, id)).toBe(false)
    expect(await sees(PAGE_GUIDE, id)).toBe(false)
  })

  it('only an Instagram name (FA-A.37): returned with no contact, and the name is not in it', async () => {
    const id = await make()
    await assign(id, A); await dates(id); await pay(id)
    const { error } = await db.from('inquiries').update({ angler_email: null, angler_phone: null, angler_instagram: 'guide.view.test' }).eq('id', id)
    expect(error).toBeNull()
    expect(await sees(A, id)).toBe(true)
    const client = await clientForGuide(A, id)
    expect(client).toMatchObject({ email: null, phone: null })
    expect(JSON.stringify(client)).not.toContain('guide.view.test')
  })

  it('completed after "Opieka" shipped is still returned', async () => {
    const id = await make()
    await assign(id, A); await dates(id); await pay(id)
    await db.from('inquiries').update({ status: 'completed', stage_reached: 'completed' }).eq('id', id)
    expect(await sees(A, id)).toBe(true)
  })

  it.each<[string, (id: string) => Promise<unknown>]>([
    ['no guide', async (id) => { await dates(id) }],
    ['no confirmed dates and no exception', async (id) => { await assign(id, A); await pay(id) }],
    ['no amount', async (id) => { await assign(id, A); await dates(id) }],
    ['not paid', async (id) => {
      await assign(id, A); await dates(id); await pay(id)
      await db.from('inquiries').update({ status: 'cancelled' }).eq('id', id)
    }],
  ])('RED: %s → nobody sees the client', async (_what, prepare) => {
    // The client asked for dates: they must not stand in for confirmed ones.
    const id = await make({ requested_dates: ['2027-05-06', '2027-05-09'] })
    await prepare(id)
    expect(await sees(A, id)).toBe(false)
    expect(await sees(B, id)).toBe(false)
  })

  it('RED: completed before "Opieka" → never, though guide, exception and amount are all there', async () => {
    const id = await make({ status: 'completed', stage_reached: 'completed', assigned_guide_id: A })
    const at = '2026-12-02T10:00:00Z'
    const terms = await db.from('inquiry_guide_terms').insert({
      inquiry_id: id, no_dates_at: at, no_dates_by: users[0].id, amount_cents: 200000, currency: 'EUR',
      amount_confirmed_at: at, amount_confirmed_by: users[0].id, amount_assignment_no: 0,
    })
    expect(terms.error).toBeNull()
    expect(await sees(A, id)).toBe(true)
    expect((await db.from('inquiry_care').insert({ inquiry_id: id, predates_care: true })).error).toBeNull()
    expect(await sees(A, id)).toBe(false)
  })

  it('RED: an id that is not one is not a client', async () => {
    expect(await clientForGuide(A, 'not-an-id')).toBeNull()
    expect(await clientForGuide(A, randomUUID())).toBeNull()
  })
})

describe('a change of guide', () => {
  it('RED: A → B → A leaves the client unseen until the amount is saved again; the old one is only a suggestion', async () => {
    const id = await make()
    await assign(id, A); await dates(id); await pay(id, '2000', [{ name: 'All of it', amount: '2000' }])
    expect(await sees(A, id)).toBe(true)

    await assign(id, B)
    expect([await sees(A, id), await sees(B, id)]).toEqual([false, false])
    await assign(id, A)
    expect(await sees(A, id)).toBe(false)
    expect(await readClientReady(id)).toMatchObject({
      guide: { id: A, hasAccount: true }, amount: null, missing: ['amount'],
      amountPrefill: { cents: 200000, currency: 'EUR', lines: [{ name: 'All of it', cents: 200000 }] },
    })

    await pay(id)
    expect(await sees(A, id)).toBe(true)
  })

  it('RED: the same after "Ask guide" assigns someone else, and after a request is withdrawn', async () => {
    const id = await make()
    await assign(id, A); await dates(id); await pay(id)
    const request = await createGuideRequest(db, { inquiryId: id, guideId: B, channel: 'app', adminId: users[0].id })
    expect([await sees(A, id), await sees(B, id)]).toEqual([false, false])
    await pay(id)
    expect(await sees(B, id)).toBe(true)
    expect(await withdrawGuideRequest(db, { requestId: request.requestId, adminId: users[0].id })).toBe('withdrawn')
    expect(await sees(B, id)).toBe(false)
    expect((await readClientReady(id))?.missing).toEqual(['guide', 'amount'])
  })

  it('RED: a save made for the guide the person saw is refused once the guide is another one', async () => {
    const id = await make()
    await assign(id, A)
    const seen = await noOf(id)
    await assign(id, B)
    const form = { amount: '2000', currency: 'EUR' as const, lines: [] }
    await expect(setGuideAmount(db, id, { form, assignmentNo: seen, actor: actor() })).rejects.toMatchObject({ stale: true })
    await expect(assignGuide(db, id, { guideId: A, assignmentNo: seen, actor: actor() })).rejects.toMatchObject({ stale: true })
    expect(await typesOf(id)).toEqual(['guide.assigned', 'guide.assigned'])
  })
})

describe('the voucher', () => {
  it('visible without dates; confirming dates ends it: dates, and no voucher flag; then it is refused', async () => {
    const id = await make({ requested_dates: ['early May'] })
    await assign(id, A); await pay(id)
    await allowNoDates(db, id, { actor: actor() })
    expect(await clientForGuide(A, id)).toMatchObject({ voucher: true, start: null, end: null })
    expect(await readClientReady(id)).toMatchObject({ noDates: true, dates: null, askedDates: 'early May', missing: [] })
    // "Opieka" shows the assigned guide and asks for no dates.
    const board = await readCareBoard()
    expect(board.trips.find(t => t.id === id)).toMatchObject({ guide: 'Ready Guide A', noDates: true, due: ['cared'] })

    await dates(id)
    expect(await clientForGuide(A, id)).toMatchObject({ voucher: false, ...DATES })
    expect(await readClientReady(id)).toMatchObject({ noDates: false, dates: DATES })
    await expect(allowNoDates(db, id, { actor: actor() })).rejects.toMatchObject({ stale: true })
    expect(await typesOf(id)).toEqual(['guide.amount_set', 'guide.assigned', 'trip.dates_confirmed', 'trip.no_dates_allowed'])
  })
})

it('"Opieka" shows the assigned guide, not the guide of the page', async () => {
  const [assigned, onlyPage] = [await make({ guide_id: PAGE_GUIDE, assigned_guide_id: B }), await make({ guide_id: PAGE_GUIDE })]
  const { trips } = await readCareBoard()
  expect(trips.find(t => t.id === assigned)?.guide).toBe('Ready Guide B')
  expect(trips.find(t => t.id === onlyPage)?.guide).toBeNull()
})

it('the section is not for unpaid trips, nor for trips completed before "Opieka"', async () => {
  const unpaid = await make({ status: 'offer_presented', stage_reached: 'offer_sent', deposit_paid_at: null })
  const old = await make({ status: 'completed', stage_reached: 'completed' })
  await db.from('inquiry_care').insert({ inquiry_id: old, predates_care: true })
  expect(await readClientReady(unpaid)).toBeNull()
  expect(await readClientReady(old)).toBeNull()
  expect(await readClientReady(randomUUID())).toBeNull()
})

it('a guide without an account is not something missing', async () => {
  const id = await make()
  await assign(id, PAGE_GUIDE); await dates(id); await pay(id)
  expect(await readClientReady(id)).toMatchObject({ guide: { name: 'Ready Page Guide', hasAccount: false }, missing: [] })
})

it('the suggestion is read from the stored numbers and from the current offer', async () => {
  const deposit = { deposit_currency: 'NZD', deposit_amount_cents: 68000, deposit_eur_rate: 1.95, deposit_eur_rate_at: '2026-12-01' }
  const usd = { ...deposit, deal_currency: 'USD', internal_deal_total_eur: 2300, internal_commission_eur: 400 }
  const [noOffer, withOffer] = [await make(usd), await make(usd, { messages: [{ who: 'us', at: '2026-11-20T10:00:00Z', body: 'Our offer' }] })]
  const message = (await db.from('messages').select('id').eq('inquiry_id', withOffer).single()).data!.id
  const offer = await db.rpc('create_offer_with_options', {
    p_inquiry_id: withOffer, p_guide_id: A, p_source_message_id: message, p_created_by: users[0].id,
    p_options: [{ label: 'Trip', price_cents: 396000, currency: 'NZD' }],
  })
  expect(offer.error).toBeNull()
  expect((await readClientReady(noOffer))?.amountPrefill).toEqual({ cents: 190000, currency: 'USD', lines: [] })
  expect((await readClientReady(withOffer))?.amountPrefill).toEqual({ cents: 328000, currency: 'NZD', lines: [] })
  expect((await readClientReady(withOffer))?.amount).toBeNull()
})
