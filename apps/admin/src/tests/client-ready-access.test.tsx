/**
 * "Guide sees this client" (FA-A.34), against the real local Auth and database: who may call the
 * actions, what they refuse, and what the list and the card then say. The fakes are Next's request
 * scope only.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { readClientReady } from '@fa/core/inquiries/client-ready-read'
import { listInquiries } from '@fa/core/inquiries/list'
import { signIn } from '@/actions/auth'
import { confirmDates } from '@/actions/care'
import * as actions from '@/actions/client-ready'
import { GuideSees } from '@/components/inquiries/guide-sees'
import { MissingMarks } from '@/components/inquiries/missing-marks'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z', angler_name: 'FA-A.34 client' }
const [KARI, NO_ACCOUNT] = [randomUUID(), randomUUID()]

const db = createServiceClient()
let guide: RoleTestUser
let cleanUp: (() => Promise<void>)[] = []
beforeAll(async () => {
  guide = await createRoleTestUser('guide')
  const { error } = await db.from('guides').insert([
    { id: KARI, user_id: guide.id, full_name: 'Kari Nordmann', country: 'Norway', slug: `kari-${KARI}` },
    { id: NO_ACCOUNT, user_id: null, full_name: 'Ola Nordmann', country: 'Norway', slug: `ola-${NO_ACCOUNT}` },
  ])
  if (error != null) throw new Error(error.message)
})
afterAll(async () => {
  await db.from('guides').delete().in('id', [KARI, NO_ACCOUNT])
  await guide.remove()
})
beforeEach(() => { jar.clear() })
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
async function make(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { ...PAID, ...row } }])
  cleanUp.push(remove)
  return ids[0]
}
async function stateOf(id: string) {
  const [{ data: inquiry }, { data: terms }, { data: events }] = await Promise.all([
    db.from('inquiries').select('assigned_guide_id, guide_assignment_no').eq('id', id).single(),
    db.from('inquiry_guide_terms').select('*').eq('inquiry_id', id).maybeSingle(),
    db.from('inquiry_events').select('type, actor_kind, actor_id').eq('inquiry_id', id).order('type'), // two events of one test can share a timestamp
  ])
  return { inquiry, terms, events: events! }
}
const missingOnList = async (id: string) => (await listInquiries(STAFF.id)).find(i => i.id === id)!.missing
const card = async (id: string) => renderToStaticMarkup(<GuideSees ready={(await readClientReady(id))!} choices={{ guides: [], dates: [] }} />)

/** One valid call of every action; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, (inquiryId: string) => Promise<unknown>> = {
  openClientReady:   inquiryId => actions.openClientReady(inquiryId),
  chooseGuide:       inquiryId => actions.chooseGuide({ inquiryId, guideId: KARI, assignmentNo: 0 }),
  allowWithoutDates: inquiryId => actions.allowWithoutDates({ inquiryId }),
  saveGuideAmount:   inquiryId => actions.saveGuideAmount({ inquiryId, assignmentNo: 1, amount: '2000', currency: 'EUR', lines: [] }),
}
const NAMES = Object.keys(calls) as (keyof typeof calls)[]

it.each(NAMES)('RED: %s is refused without a session, to a guide and to an angler, and writes nothing', async (name) => {
  const id = await make()
  await expect(calls[name](id)).rejects.toThrow('Not authenticated')
  for (const account of [guide, ANGLER]) {
    await signInAs(account)
    await expect(calls[name](id)).rejects.toThrow('staff role required')
  }
  expect(await stateOf(id)).toEqual({ inquiry: { assigned_guide_id: null, guide_assignment_no: 0 }, terms: null, events: [] })
})

describe.each([['staff', STAFF], ['admin', ADMIN]])('%s', (_role, account) => {
  beforeEach(() => signInAs(account))

  it('three marks, filled in one by one, end with "Visible to"; one event each, by that person', async () => {
    const id = await make()
    expect(await missingOnList(id)).toEqual(['guide', 'dates', 'amount'])
    expect(await card(id)).toContain('Not yet: no guide assigned, confirm dates, set guide amount')

    expect(await calls.chooseGuide(id)).toEqual({ ok: true })
    expect(await missingOnList(id)).toEqual(['dates', 'amount'])
    expect(await confirmDates({ inquiryId: id, start: '2027-05-06', end: '2027-05-09' })).toEqual({ ok: true })
    expect(await calls.saveGuideAmount(id)).toEqual({ ok: true })
    expect(await missingOnList(id)).toEqual([])
    const html = await card(id)
    expect(html).toContain('Visible to Kari Nordmann')
    expect(html).not.toContain('Not yet')
    const by = { actor_kind: 'admin', actor_id: account.id }
    expect((await stateOf(id)).events).toEqual([
      { type: 'guide.amount_set', ...by }, { type: 'guide.assigned', ...by }, { type: 'trip.dates_confirmed', ...by },
    ])
  })

  it('a value that is not valid is refused before the database, a change made meanwhile as stale', async () => {
    const id = await make()
    const amount = { inquiryId: id, assignmentNo: 0, amount: '2000', currency: 'EUR', lines: [] }
    for (const bad of [
      actions.chooseGuide({ inquiryId: id, guideId: 'kari', assignmentNo: 0 }), actions.allowWithoutDates({}),
      actions.saveGuideAmount({ ...amount, currency: 'PLN' }), actions.saveGuideAmount({ ...amount, amount: '-1' }), actions.saveGuideAmount(null),
    ]) expect(await bad).toMatchObject({ ok: false, reason: 'refused' })
    expect((await stateOf(id)).events).toEqual([])

    // The guide has to come first.
    expect(await actions.saveGuideAmount(amount)).toEqual({ ok: false, reason: 'refused', message: 'Choose the guide first.' })
    expect(await calls.chooseGuide(id)).toEqual({ ok: true })
    expect(await actions.saveGuideAmount(amount)).toMatchObject({ ok: false, reason: 'stale' })
    expect(await actions.saveGuideAmount({ ...amount, assignmentNo: 1, lines: [{ name: 'Guiding', amount: '1900' }] })).toEqual({
      ok: false, reason: 'refused', message: 'The lines add up to EUR\u00a01\u00a0900, the amount is EUR\u00a02\u00a0000',
    })
    expect((await stateOf(id)).terms).toBeNull()
  })
})

it('the card: a voucher, lines, and a guide without an account, which is not red', async () => {
  await signInAs(STAFF)
  const id = await make({ requested_dates: ['early May'] })
  expect(await card(id)).toContain('client asked for “early May”')
  await actions.chooseGuide({ inquiryId: id, guideId: NO_ACCOUNT, assignmentNo: 0 })
  await calls.allowWithoutDates(id)
  await actions.saveGuideAmount({ inquiryId: id, assignmentNo: 1, amount: '2000', currency: 'EUR', lines: [{ name: 'Guiding, 4 days', amount: '1600' }, { name: 'Boat', amount: '400' }] })
  const html = await card(id)
  for (const text of ['Visible once Ola Nordmann has an account', 'No dates · voucher', 'Set dates', 'Guiding, 4 days', 'EUR\u00a01\u00a0600']) expect(html).toContain(text)
  for (const text of ['text-danger', 'No dates: voucher', 'Not yet']) expect(html).not.toContain(text)
})

it('no marks and no forms for an unpaid client or a trip completed before "Opieka"', async () => {
  await signInAs(STAFF)
  const unpaid = await make({ status: 'awaiting_payment', stage_reached: 'offer_sent', deposit_paid_at: null })
  const old = await make({ status: 'completed', stage_reached: 'completed' })
  await db.from('inquiry_care').insert({ inquiry_id: old, predates_care: true })
  for (const id of [unpaid, old]) {
    expect(await missingOnList(id)).toEqual([])
    expect(await actions.openClientReady(id)).toBeNull()
    expect(await calls.chooseGuide(id)).toMatchObject({ ok: false, reason: 'refused' })
  }
})

it('on the list, "Set amount" waits for the guide', () => {
  const amountButton = (missing: Parameters<typeof MissingMarks>[0]['missing']) =>
    /<button[^>]*>Set amount/.exec(renderToStaticMarkup(<MissingMarks inquiryId={KARI} missing={missing} />))![0]
  expect(amountButton(['guide', 'dates', 'amount'])).toContain('disabled=""')
  expect(amountButton(['dates', 'amount'])).not.toContain('disabled=""')
})
