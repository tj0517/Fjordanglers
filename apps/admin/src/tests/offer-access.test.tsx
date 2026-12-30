/**
 * The offer of the inquiry card (FA-A.26): who may read it and call its actions, against the real local
 * Auth and database. The fakes are Next's request scope and the calls that leave this machine: the EUR
 * rate and the site (which holds the Stripe and AI keys).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { addPriceEntry } from '@fa/db/guides/price-list'
import { createServiceClient } from '@fa/db/server'
import { createAnonTestClient } from '@fa/db/testing/anon-client'
import { createTestGuide } from '@fa/db/testing/guide-facts'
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

import { env } from '@fa/db/env'
import { signIn } from '@/actions/auth'
import * as actions from '@/actions/offers'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const db = createServiceClient()

let guideAccount: RoleTestUser
let josh: Awaited<ReturnType<typeof createTestGuide>>
let fullDay = ''
let cleanUp: (() => Promise<void>)[] = []
const fetched = vi.fn<(url: string, init?: RequestInit) => Response>()
const realFetch = globalThis.fetch

beforeAll(async () => {
  guideAccount = await createRoleTestUser('guide')
  josh = await createTestGuide('Josh FA-A.26 access')
  fullDay = await addPriceEntry({ guideId: josh.id, actorId: STAFF.id, entry: { name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 110_000 }] } })
})
afterAll(async () => { await guideAccount.remove(); await josh.remove() })
beforeEach(() => {
  jar.clear()
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = 'test-secret-for-the-offer-actions-0001'
  env.PUBLIC_SITE_URL = 'http://localhost:9'
  fetched.mockImplementation((url) => {
    if (url.includes('frankfurter')) return Response.json({ rates: { NZD: 1.8 } })
    if (url.includes('offer-draft-read')) return Response.json({ facts: { guideId: josh.id, entryId: fullDay, anglers: 2, days: 1, dateFrom: '2027-02-10', dateTo: null } })
    if (url.includes('deposit-link-create')) return Response.json({ url: 'https://buy.stripe.test/faa26' })
    return Response.json({ ok: true })
  })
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
async function make(): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { status: 'offer_presented', party_size: 2, trip_country: 'New Zealand' } }])
  cleanUp.push(remove)
  return ids[0]
}
async function stateOf(id: string) {
  const { data: row } = await db.from('inquiries').select('*').eq('id', id).single()
  const { data: offers } = await db.from('offers').select('*, offer_options(*)').eq('inquiry_id', id)
  const { data: events } = await db.from('inquiry_events').select('type, actor_id').eq('inquiry_id', id)
  return { row, offers, events }
}
const save = (inquiryId: string, extra: Record<string, unknown> = {}) => actions.saveOffer({
  inquiryId, expectedOfferId: null, isNew: true, guideId: josh.id, entryId: fullDay, typedPrice: null,
  anglers: 2, days: 1, dateFrom: '2027-02-10', dateTo: null, clientPrice: null, ...extra,
})
const OFFER_ID = '00000000-0000-4000-8000-0000000fa026'
const TERMS = { seen: 'as shown', guideCents: 99_000, depositCents: 35_000, clientCents: 134_000, name: 'Trout fishing', description: 'Two days.' }

/** One valid call of every action; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, (inquiryId: string) => Promise<unknown>> = {
  draftOffer: inquiryId => actions.draftOffer({ inquiryId, expectedOfferId: null }),
  saveOffer:  inquiryId => save(inquiryId),
  createLink: inquiryId => actions.createLink({ inquiryId, offerId: OFFER_ID, terms: TERMS }),
}
const NAMES = Object.keys(calls) as (keyof typeof calls)[]

describe('RED: nobody but the team reads the offer or calls an action', () => {
  it.each(NAMES)('%s is refused without a session, to a guide and to an angler; nothing is written or sent', async (name) => {
    const id = await make()
    const before = await stateOf(id)
    await expect(calls[name](id)).rejects.toThrow('Not authenticated')
    for (const account of [guideAccount, ANGLER]) {
      await signInAs(account)
      await expect(calls[name](id)).rejects.toThrow('staff role required')
    }
    expect(await stateOf(id)).toEqual(before)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('anonymous, a guide and an angler read no offer through the database API', async () => {
    const id = await make()
    await signInAs(STAFF)
    expect(await save(id)).toEqual({ ok: true })
    const readers = [['anonymous', createAnonTestClient()]] as [string, ReturnType<typeof createAnonTestClient>][]
    for (const [who, account] of [['guide', guideAccount], ['angler', ANGLER]] as const) {
      const client = createAnonTestClient()
      const { error } = await client.auth.signInWithPassword({ email: account.email, password: account.password })
      expect(error, who).toBeNull()
      readers.push([who, client])
    }
    for (const [who, client] of readers) {
      const offers = await client.from('offers').select('id').eq('inquiry_id', id)
      const options = await client.from('offer_options').select('id, price_cents')
      expect([who, offers.data ?? [], (options.data ?? []).length], who).toEqual([who, [], 0])
    }
  })
})

describe('staff', () => {
  it('an amount added to the request has no effect: the amounts come from the price list', async () => {
    const id = await make()
    await signInAs(STAFF)
    expect(await save(id, { clientCents: 1, depositCents: 99, guideCents: 1, priceCents: 1 })).toEqual({ ok: true })
    const { offers, row, events } = await stateOf(id)
    expect(offers?.[0].offer_options[0]).toMatchObject({ price_cents: 132_000, deposit_cents: 33_000, guide_price_cents: 99_000 })
    expect(row).toMatchObject({ deposit_amount_cents: 33_000, deposit_currency: 'NZD' })
    expect(new Set(events?.map(e => e.actor_id))).toEqual(new Set([STAFF.id]))
  })

  it('Draft offer asks the site to read the conversation, and saves the draft as this person', async () => {
    const id = await make()
    await signInAs(STAFF)
    expect(await actions.draftOffer({ inquiryId: id, expectedOfferId: null })).toEqual({ ok: true })
    const [read] = fetched.mock.calls.filter(([url]) => url.includes('offer-draft-read'))
    expect(JSON.parse(String(read[1]?.body))).toEqual({ inquiryId: id, actorId: STAFF.id })
    expect((await stateOf(id)).offers?.[0].offer_options[0].price_cents).toBe(132_000)
  })

  it('Create Link sends the site what the person confirmed, as this person, and nothing else', async () => {
    const id = await make()
    await signInAs(STAFF)
    await save(id)
    const offerId = (await stateOf(id)).offers?.[0].id
    expect(await actions.createLink({ inquiryId: id, offerId, terms: TERMS })).toEqual({ ok: true, url: 'https://buy.stripe.test/faa26', warning: null })
    const [call] = fetched.mock.calls.filter(([url]) => url.includes('deposit-link-create'))
    expect(JSON.parse(String(call[1]?.body))).toEqual({ inquiryId: id, offerId, actorId: STAFF.id, terms: TERMS })
    expect(new Headers(call[1]?.headers).get('authorization')).toBe(`Bearer ${env.PANEL_SITE_SECRET}`)
  })

  it('RED: an extra amount, half a cent or no confirmation at all is refused before the site is asked', async () => {
    const id = await make()
    await signInAs(STAFF)
    for (const bad of [{ terms: TERMS, amountCents: 1 }, { terms: { ...TERMS, depositCents: 0.5 } }, { terms: { ...TERMS, currency: 'EUR' } }, {}]) {
      expect(await actions.createLink({ inquiryId: id, offerId: OFFER_ID, ...bad })).toEqual({ ok: false, reason: 'refused', message: 'Not a valid request.' })
    }
    expect(fetched).not.toHaveBeenCalled()
  })

  it('a site that is still the version before says so clearly', async () => {
    const id = await make()
    await signInAs(STAFF)
    fetched.mockImplementation(() => Response.json({ error: 'Not a valid request' }, { status: 400 }))
    expect(await actions.createLink({ inquiryId: id, offerId: OFFER_ID, terms: TERMS })).toMatchObject({ ok: false, message: expect.stringMatching(/still being updated, so nothing was done/) })
  })

  it('the site\'s refusal reaches the person as its message', async () => {
    const id = await make()
    await signInAs(STAFF)
    fetched.mockImplementation(() => Response.json({ error: 'The inquiry is postponed. Restore it before creating a link.' }, { status: 422 }))
    expect(await actions.createLink({ inquiryId: id, offerId: OFFER_ID, terms: TERMS })).toEqual({ ok: false, reason: 'refused', message: 'The inquiry is postponed. Restore it before creating a link.' })
  })
})
