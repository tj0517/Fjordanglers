/**
 * The inquiry card and what can be saved on it (FA-A.23), against the real local Auth and database. The
 * fakes are Next's request scope and the two calls that leave this machine: the rate and the site.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@fa/core/inquiries/card', async (original) => {
  const real = await original<typeof import('@fa/core/inquiries/card')>()
  return { ...real, readInquiryCard: vi.fn(real.readInquiryCard) }
})

import { env } from '@fa/db/env'
import { readInquiryCard } from '@fa/core/inquiries/card'
import { signIn } from '@/actions/auth'
import * as actions from '@/actions/inquiries'
import PanelLayout from '@/app/(panel)/layout'
import CardPage from '@/app/(panel)/inquiries/[id]/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const NAME = 'FA-A.23 access client'
const LINK = 'plink_faa23panel'
const SEEN = '2026-11-10T10:00:00.123456+00:00'

const db = createServiceClient()
let guide: RoleTestUser
let cleanUp: (() => Promise<void>)[] = []
const fetched = vi.fn<(url: string, init?: RequestInit) => Response>()
const realFetch = globalThis.fetch

beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => { await guide.remove() })
beforeEach(() => {
  jar.clear()
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = 'test-secret-for-the-panel-actions-0001'
  env.PUBLIC_SITE_URL = 'http://localhost:9'
  fetched.mockImplementation(url => Response.json(url.includes('frankfurter') ? { rates: { USD: 1.16, NZD: 2 } } : { ok: true }))
  // Everything but the local database stays on this machine.
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    return url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL!) ? realFetch(input, init) : Promise.resolve().then(() => fetched(url, init))
  })
})
afterEach(async () => {
  vi.unstubAllGlobals()
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
async function make(row: TestInquiry['row'] = {}, rest: Omit<TestInquiry, 'row'> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ ...rest, row: { angler_name: NAME, ...row } }])
  cleanUp.push(remove)
  return ids[0]
}
/** A client who went silent long enough ago for the last follow-up to be due (FA-A.47). */
const wentSilent = (id: string) => db.from('inquiry_events').insert({
  inquiry_id: id, type: 'status.changed', actor_kind: 'system', source: 'cron', from_status: 'qualifying', to_status: 'lost',
  occurred_at: '2026-11-01T06:00:00Z', payload: { last_follow_up_on: '2026-11-17' },
})
async function stateOf(id: string) {
  const { data: row } = await db.from('inquiries').select('*').eq('id', id).single()
  const { data: events } = await db.from('inquiry_events').select('type, actor_kind, actor_id, from_status, to_status, payload, occurred_at').eq('inquiry_id', id).order('type')
  const { data: marks } = await db.from('inquiry_read_marks').select('user_id, seen_through').eq('inquiry_id', id)
  return { row: row!, events: events!, marks: marks! }
}
const card = (id: string, query = {}) => CardPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(query) })
const html = async (id: string, query = {}) => renderToStaticMarkup(await card(id, query))
const siteCalls = () => fetched.mock.calls.filter(([url]) => url.includes('deposit-link-off'))
const DEPOSIT = { from: 'awaiting_payment', amount: '700.50', currency: 'USD', paidOn: '2026-11-03' }

/** One valid call of every action on an inquiry it fits; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, [TestInquiry['row'], (inquiryId: string) => Promise<unknown>]> = {
  changePhase:      [{ status: 'qualifying' }, inquiryId => actions.changePhase({ inquiryId, from: 'qualifying', to: 'waiting_guide' })],
  recordDeposit:    [{ status: 'awaiting_payment' }, inquiryId => actions.recordDeposit({ inquiryId, ...DEPOSIT })],
  changeReturnDate: [{ status: 'postponed', postponed_from: 'new', postponed_until: '2099-03-01' }, inquiryId => actions.changeReturnDate({ inquiryId, from: '2099-03-01', to: '2099-04-01' })],
  handOver:         [{ status: 'paid' }, inquiryId => actions.handOver({ inquiryId })],
  noFollowUp:       [{ status: 'lost', lost_reason_code: 'client_silent' }, inquiryId => actions.noFollowUp({ inquiryId })],
  markRead:         [{}, inquiryId => actions.markRead({ inquiryId, seenThrough: SEEN })],
}
const NAMES = Object.keys(calls) as (keyof typeof calls)[]

describe('RED: nobody else gets the card or an action', () => {
  it.each([['a guide', () => guide], ['an angler', () => ANGLER]])('%s: "No access", and the card is not even queried', async (_who, account) => {
    const id = await make()
    await signInAs(account())
    expect(await html(id)).toBe('')
    const screen = renderToStaticMarkup(await PanelLayout({ children: await card(id) }))
    expect(screen).toContain('No access')
    expect(screen).not.toContain(NAME)
    expect(readInquiryCard).not.toHaveBeenCalled()
  })

  it('an anonymous visitor', async () => {
    expect(await html(await make())).toBe('')
    expect(readInquiryCard).not.toHaveBeenCalled()
  })

  it.each(NAMES)('%s is refused without a session, to a guide and to an angler, and writes nothing', async (name) => {
    const [row, call] = calls[name]
    const id = await make(row)
    const before = await stateOf(id)
    await expect(call(id)).rejects.toThrow('Not authenticated')
    for (const account of [guide, ANGLER]) {
      await signInAs(account)
      await expect(call(id)).rejects.toThrow('staff role required')
    }
    expect(await stateOf(id)).toEqual(before)
    expect(fetched).not.toHaveBeenCalled()
  })
})

describe.each([['staff', STAFF], ['admin', ADMIN]])('%s', (_role, account) => {
  it('opens the card and saves with every action, as that person', async () => {
    await signInAs(account)
    for (const name of NAMES) {
      const [row, call] = calls[name]
      const id = await make(row)
      if (name === 'noFollowUp') await wentSilent(id)
      expect(await html(id), name).toContain(NAME)
      expect(await call(id), name).toEqual(name === 'markRead' ? undefined : { ok: true })
      const { events, marks } = await stateOf(id)
      if (name === 'markRead') expect([events, marks]).toEqual([[], [{ user_id: account.id, seen_through: SEEN }]])
      else {
        const own = events.filter(e => e.actor_kind !== 'system')
        expect(own.length, name).toBeGreaterThan(0)
        expect(new Set(own.map(e => `${e.actor_kind} ${e.actor_id}`)), name).toEqual(new Set([`admin ${account.id}`]))
      }
    }
  })
})

describe('changing the phase', () => {
  beforeEach(() => signInAs(STAFF))

  it('writes status.changed with the person, both phases and the funnel facts', async () => {
    const id = await make({ status: 'qualifying', trip_country: 'Iceland', party_size: 3, trip_length: '2-3' }, { ai: { trip_days: 3, value_cents: 90_000, value_currency: 'NZD' } })
    expect(await actions.changePhase({ inquiryId: id, from: 'qualifying', to: 'waiting_guide' })).toEqual({ ok: true })
    expect((await stateOf(id)).events).toMatchObject([{
      type: 'status.changed', actor_id: STAFF.id, from_status: 'qualifying', to_status: 'waiting_guide',
      payload: { facts: { location: 'Iceland', party_size: 3, trip_days: 3, value_cents: 90_000, value_eur_rate: 2 } },
    }])
  })

  it('Lost with a reason and a comment; Postponed with a date', async () => {
    const lost = await make({ status: 'qualifying' })
    expect(await actions.changePhase({ inquiryId: lost, from: 'qualifying', to: 'lost', lostReasonCode: 'price', lostReason: 'Too much' })).toEqual({ ok: true })
    expect((await stateOf(lost)).row).toMatchObject({ status: 'lost', lost_reason_code: 'price', lost_reason: 'Too much' })
    const later = await make({ status: 'qualifying' })
    expect(await actions.changePhase({ inquiryId: later, from: 'qualifying', to: 'postponed', postponedUntil: '2099-03-01' })).toEqual({ ok: true })
    expect((await stateOf(later)).row).toMatchObject({ status: 'postponed', postponed_until: '2099-03-01', postponed_from: 'qualifying' })
  })

  it('Paid needs no form once the deposit is recorded', async () => {
    const id = await make({ status: 'awaiting_payment', deposit_paid_at: '2026-11-03T12:00:00Z' })
    expect(await html(id)).not.toContain('Payment date')
    expect(await actions.changePhase({ inquiryId: id, from: 'awaiting_payment', to: 'paid' })).toEqual({ ok: true })
    expect((await stateOf(id)).row.status).toBe('paid')
  })

  it.each<[string, TestInquiry['row'], object, RegExp]>([
    ['a forbidden move', { status: 'new' }, { from: 'new', to: 'offer_presented' }, /not an allowed transition/],
    ['a final phase', { status: 'cancelled' }, { from: 'cancelled', to: 'qualifying' }, /not an allowed transition/],
    ['Postponed to Paid', { status: 'postponed', postponed_from: 'awaiting_payment', postponed_until: '2099-03-01', deposit_paid_at: '2026-11-03T12:00:00Z' }, { from: 'postponed', to: 'paid' }, /not an allowed transition/],
    ['Lost without a reason', { status: 'qualifying' }, { from: 'qualifying', to: 'lost' }, /loss reason is required/],
    ['Lost with an unknown reason', { status: 'qualifying' }, { from: 'qualifying', to: 'lost', lostReasonCode: 'x' }, /not valid/],
    ['Postponed without a date', { status: 'qualifying' }, { from: 'qualifying', to: 'postponed' }, /return date is required/],
    ['Postponed with a past date', { status: 'qualifying' }, { from: 'qualifying', to: 'postponed', postponedUntil: '2020-01-01' }, /in the past/],
    ['Paid without a deposit', { status: 'awaiting_payment' }, { from: 'awaiting_payment', to: 'paid' }, /No deposit is recorded/],
    ['a phase somebody changed meanwhile', { status: 'waiting_guide' }, { from: 'qualifying', to: 'offer_presented' }, /changed in the meantime/],
    ['a phase that does not exist', { status: 'new' }, { from: 'new', to: 'handed_over' }, /not valid/],
  ])('RED: %s, posted straight to the action, is refused: no write, no event', async (_name, row, input, why) => {
    const id = await make(row)
    const before = await stateOf(id)
    expect(await actions.changePhase({ inquiryId: id, ...input })).toMatchObject({ ok: false, message: expect.stringMatching(why) })
    expect(await stateOf(id)).toEqual(before)
  })
})

describe('a deposit paid outside the link', () => {
  beforeEach(() => signInAs(STAFF))
  const withLink = { status: 'awaiting_payment', deposit_payment_link_id: LINK, deposit_payment_link_url: 'https://buy.stripe.test/x' }

  it('is recorded in cents with the rate of that day, both events, and no active link', async () => {
    const id = await make(withLink)
    expect(await actions.recordDeposit({ inquiryId: id, ...DEPOSIT })).toEqual({ ok: true })
    const { row, events } = await stateOf(id)
    expect(row).toMatchObject({
      status: 'paid', deposit_amount_cents: 70_050, deposit_currency: 'USD', deposit_eur_rate: 1.16,
      deposit_payment_link_id: null, deposit_payment_link_url: null,
    })
    expect(row.deposit_paid_at).toContain('2026-11-03')
    expect(events).toMatchObject([
      { type: 'payment.received', actor_id: STAFF.id, payload: { amount_cents: 70_050, currency: 'USD' } },
      { type: 'status.changed', actor_id: STAFF.id, from_status: 'awaiting_payment', to_status: 'paid' },
    ])
    expect(fetched.mock.calls[0][0]).toContain('/2026-11-03?from=EUR&to=USD')
    expect(siteCalls()).toHaveLength(1)
    const [url, init] = siteCalls()[0]
    expect(url).toBe('http://localhost:9/api/deposit-link-off')
    expect(JSON.parse(String(init?.body))).toEqual({ inquiryId: id, linkId: LINK })
    expect(init?.headers).toMatchObject({ authorization: `Bearer ${env.PANEL_SITE_SECRET}` })
  })

  it.each<[string, () => void, RegExp]>([
    ['Stripe refuses', () => fetched.mockImplementation(url => url.includes('frankfurter') ? Response.json({ rates: { USD: 1.16 } }) : Response.json({ error: 'Stripe did not switch the link off' }, { status: 502 })), /Stripe did not switch the link off/],
    ['the site does not answer', () => fetched.mockImplementation((url) => { if (url.includes('frankfurter')) return Response.json({ rates: { USD: 1.16 } }); throw new TypeError('fetch failed') }), /fetch failed/],
    ['the panel has no secret', () => { env.PANEL_SITE_SECRET = undefined }, /PANEL_SITE_SECRET is not set/],
    ['no rate for that day', () => fetched.mockImplementation(() => new Response(null, { status: 500 })), /Could not fetch the EUR\/USD rate/],
  ])('RED: when %s, nothing changes and the person sees why', async (_name, breakIt, why) => {
    const id = await make(withLink)
    const before = await stateOf(id)
    breakIt()
    expect(await actions.recordDeposit({ inquiryId: id, ...DEPOSIT })).toMatchObject({ ok: false, message: expect.stringMatching(why) })
    expect(await stateOf(id)).toEqual(before)
  })

  it.each<[string, TestInquiry['row'], object, RegExp]>([
    ...(['new', 'qualifying', 'waiting_guide', 'offer_presented', 'lost', 'cancelled'] as const).map(status =>
      [`from ${status}, which cannot reach Paid`, { ...withLink, status }, { from: status }, /not an allowed transition/] as [string, object, object, RegExp]),
    ['from Postponed', { ...withLink, status: 'postponed', postponed_from: 'awaiting_payment', postponed_until: '2099-03-01' }, { from: 'postponed' }, /not an allowed transition/],
    ['from another phase than the one on the screen', { ...withLink, status: 'qualifying' }, {}, /changed in the meantime/],
    ['a second time', { ...withLink, deposit_paid_at: '2026-11-01T12:00:00Z' }, {}, /already has a deposit/],
    ['with a date in the future', withLink, { paidOn: '2099-01-01' }, /in the future/],
    ['with an unclear amount', withLink, { amount: '1,100' }, /Enter an amount/],
    ['with another currency', withLink, { currency: 'PLN' }, /not valid/],
  ])('RED: %s it is refused, and the link is not touched', async (_name, row, over, why) => {
    const id = await make(row)
    const before = await stateOf(id)
    expect(await actions.recordDeposit({ inquiryId: id, ...DEPOSIT, ...over })).toMatchObject({ ok: false, message: expect.stringMatching(why) })
    expect(await stateOf(id)).toEqual(before)
    expect(siteCalls()).toEqual([])
  })
})

describe('Handed over', () => {
  beforeEach(() => signInAs(STAFF))

  it('on Paid: who and when, the phase stays; RED: a second time is refused', async () => {
    const id = await make({ status: 'paid' })
    expect(await actions.handOver({ inquiryId: id })).toEqual({ ok: true })
    const after = await stateOf(id)
    expect(after.row).toMatchObject({ status: 'paid', handed_over_by: STAFF.id, handed_over_at: expect.any(String) })
    expect(after.events).toMatchObject([{ type: 'contacts.exchanged', actor_id: STAFF.id }])
    expect(await actions.handOver({ inquiryId: id })).toMatchObject({ ok: false, message: 'Contacts are already exchanged' })
    expect(await stateOf(id)).toEqual(after)
  })

  it.each(['awaiting_payment', 'completed', 'lost'])('RED: refused on %s', async (status) => {
    const id = await make({ status })
    expect(await actions.handOver({ inquiryId: id })).toMatchObject({ ok: false, message: expect.stringContaining('paid inquiry') })
    expect((await stateOf(id)).row.handed_over_at).toBeNull()
  })
})

describe('the page', () => {
  beforeEach(() => signInAs(STAFF))

  it('rendering it, as a prefetch does, marks nothing as read', async () => {
    const id = await make({}, { messages: [{ who: 'client', at: '2026-11-10T10:00:00Z', body: 'Hi' }] })
    expect(await html(id)).toContain('Hi')
    expect((await stateOf(id)).marks).toEqual([])
  })

  it('a failed read is an error, with the way back, not an empty card', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(readInquiryCard).mockRejectedValueOnce(new Error('messages: connection refused'))
    const page = await html(await make(), { waiting: '1' })
    expect(page).toContain('This inquiry could not be loaded')
    expect(page).toContain('href="/inquiries?waiting=1"')
    expect(page).not.toContain('History')
    expect(page).not.toContain('connection refused')
    log.mockRestore()
  })

  it.each(['a2300000-0000-4000-8000-00000000dead', 'not-an-id'])('an unknown inquiry (%s) is "not found"', async (id) => {
    await expect(card(id)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })
})
