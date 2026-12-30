/**
 * The routes the new panel calls for the offer of an inquiry (FA-A.26): create its deposit link, read the
 * conversation for a draft. The database is real; Stripe and the AI are not.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { addPriceEntry } from '@fa/db/guides/price-list'
import { createServiceClient } from '@fa/db/server'
import { createTestGuide } from '@fa/db/testing/guide-facts'
import { createTestInquiries } from '@fa/db/testing/inquiries'

const h = vi.hoisted(() => ({
  linkCreate: vi.fn(), ask: vi.fn(),
}))
vi.mock('@fa/core/stripe/client', () => ({ createStripeClient: () => ({
  products:     { create: async () => ({ id: 'prod_faa26route' }) },
  prices:       { create: async () => ({ id: 'price_faa26route' }) },
  paymentLinks: { create: h.linkCreate, update: async () => ({}) },
}) }))
vi.mock('@fa/core/offers/card-offer', async (original) => {
  const real = await original<typeof import('@fa/core/offers/card-offer')>()
  return { ...real, claudeAsk: () => h.ask }
})
vi.mock('@fa/core/eur-rate', () => ({ fetchEurRateOn: async () => 1.8 }))

import { env } from '@fa/db/env'
import { readCardOffer, saveCardOffer } from '@fa/core/offers/card-offer'
import { POST as createLink } from './route'
import { POST as readDraft } from '../offer-draft-read/route'

const SECRET = 'test-secret-for-the-offer-routes-00001'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const db = createServiceClient()

let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
let josh: Awaited<ReturnType<typeof createTestGuide>>
let offerId = ''

beforeAll(async () => {
  josh = await createTestGuide('Josh FA-A.26 route')
  const entryId = await addPriceEntry({ guideId: josh.id, actorId: STAFF, entry: { name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 110_000 }] } })
  inquiries = await createTestInquiries([{ row: { status: 'offer_presented', party_size: 2, trip_country: 'New Zealand' } }])
  offerId = await saveCardOffer(db, {
    inquiryId: inquiries.ids[0], expectedOfferId: null, isNew: true, guideId: josh.id, entryId, typedPrice: null,
    anglers: 2, days: 1, dateFrom: '2027-02-10', dateTo: null, clientPrice: null,
  }, { kind: 'admin', id: STAFF }, { fetchEurRateOn: async () => 1.8, switchOffLink: async () => {}, funnel: { readAiFacts: false, fetchEurRateOn: async () => 1.8 } })
})
afterAll(async () => { await inquiries.remove(); await josh.remove() })
beforeEach(() => {
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = SECRET
  h.linkCreate.mockResolvedValue({ id: 'plink_faa26route', url: 'https://buy.stripe.test/faa26route' })
  h.ask.mockResolvedValue({ guide: null, item: null, anglers: 2, days: 1, date_from: null, date_to: null })
})

const request = (path: string, body: unknown, authorization: string | null = `Bearer ${SECRET}`) => new Request(`http://localhost${path}`, {
  method: 'POST', headers: authorization == null ? {} : { authorization }, body: typeof body === 'string' ? body : JSON.stringify(body),
})
const link = (body: unknown, auth?: string | null) => createLink(request('/api/deposit-link-create', body, auth))
const draft = (body: unknown, auth?: string | null) => readDraft(request('/api/offer-draft-read', body, auth))
const good = () => ({ inquiryId: inquiries.ids[0], offerId, actorId: STAFF })
const TERMS = { seen: '', guideCents: 99_000, depositCents: 35_000, clientCents: 134_000, name: 'Trout fishing', description: 'Two days.' }
const stateOf = async () => {
  const { data: row } = await db.from('inquiries').select('*').eq('id', inquiries.ids[0]).single()
  const { data: events } = await db.from('inquiry_events').select('id').eq('inquiry_id', inquiries.ids[0])
  return { row, events: events?.length }
}

describe('RED: refused, with no link, no AI call and no write', () => {
  it.each<[string, string | null]>([
    ['no signature', null], ['a wrong one', `Bearer ${SECRET}x`], ['an empty one', 'Bearer '], ['the secret without Bearer', SECRET],
  ])('%s → 401 on both routes', async (_name, authorization) => {
    const before = await stateOf()
    expect((await link(good(), authorization)).status).toBe(401)
    expect((await draft({ inquiryId: inquiries.ids[0], actorId: STAFF }, authorization)).status).toBe(401)
    expect(h.linkCreate).not.toHaveBeenCalled()
    expect(h.ask).not.toHaveBeenCalled()
    expect(await stateOf()).toEqual(before)
  })

  it('the site has no secret configured → 401', async () => {
    env.PANEL_SITE_SECRET = undefined
    expect((await link(good(), 'Bearer undefined')).status).toBe(401)
  })

  it.each<[string, () => unknown]>([
    ['not JSON', () => 'hello'],
    ['an amount added to the request', () => ({ ...good(), amountCents: 1 })],
    ['a currency added to the request', () => ({ ...good(), currency: 'EUR' })],
    ['an amount that is not whole cents', () => ({ ...good(), terms: { ...TERMS, depositCents: 1.5 } })],
    ['a field nobody knows in what was confirmed', () => ({ ...good(), terms: { ...TERMS, currency: 'EUR' } })],
    ['no person', () => ({ inquiryId: inquiries.ids[0], offerId })],
  ])('%s → 400', async (_name, body) => {
    const before = await stateOf()
    expect((await link(body())).status).toBe(400)
    expect(h.linkCreate).not.toHaveBeenCalled()
    expect(await stateOf()).toEqual(before)
  })

  it('a person who is not of the team → 403 on both routes', async () => {
    expect((await link({ ...good(), actorId: ANGLER })).status).toBe(403)
    expect((await draft({ inquiryId: inquiries.ids[0], actorId: ANGLER })).status).toBe(403)
    expect(h.linkCreate).not.toHaveBeenCalled()
    expect(h.ask).not.toHaveBeenCalled()
  })
})

it('reads the conversation and answers with facts, never an amount', async () => {
  h.ask.mockResolvedValue({ guide: null, item: null, anglers: 2, days: 1, date_from: '2027-02-10', date_to: null, price_cents: 1 })
  const response = await draft({ inquiryId: inquiries.ids[0], actorId: STAFF })
  expect([response.status, await response.json()]).toEqual([200, { facts: { guideId: null, entryId: null, anglers: 2, days: 1, dateFrom: '2027-02-10', dateTo: null } }])
})

it('RED: confirmed amounts that leave no deposit, or for an offer that changed → 422, no link, no write', async () => {
  const seen = (await readCardOffer(inquiries.ids[0]))?.offer?.stamp ?? ''
  const before = await stateOf()
  for (const terms of [{ ...TERMS, seen, depositCents: 0, clientCents: 99_000 }, { ...TERMS, seen: 'older' }]) {
    expect((await link({ ...good(), terms })).status).toBe(422)
  }
  expect(h.linkCreate).not.toHaveBeenCalled()
  expect(await stateOf()).toEqual(before)
})

it('the panel from before FA-A.46 sends no terms: creates the link of the saved offer, for its saved amount, as the person', async () => {
  const response = await link(good())
  expect([response.status, await response.json()]).toEqual([200, { url: 'https://buy.stripe.test/faa26route' }])
  const { data: sent } = await db.from('inquiry_events').select('actor_id, payload').eq('inquiry_id', inquiries.ids[0]).eq('type', 'payment.link_sent')
  expect(sent).toEqual([{ actor_id: STAFF, payload: expect.objectContaining({ amount_cents: 33_000, currency: 'NZD' }) }])
  expect((await stateOf()).row).toMatchObject({ status: 'awaiting_payment', deposit_payment_link_id: 'plink_faa26route' })
})

it('a client without an e-mail (FA-A.37): the link is created, no message is drafted', async () => {
  const { data: before } = await db.from('inquiries').update({ angler_email: null, angler_instagram: 'route.test' }).eq('id', inquiries.ids[0]).select('angler_email').single()
  expect(before).toEqual({ angler_email: null })
  const { count: drafts } = await db.from('messages').select('id', { count: 'exact', head: true }).eq('inquiry_id', inquiries.ids[0])
  const response = await link(good())
  expect([response.status, await response.json()]).toMatchObject([200, { url: 'https://buy.stripe.test/faa26route' }])
  expect((await db.from('messages').select('id', { count: 'exact', head: true }).eq('inquiry_id', inquiries.ids[0])).count).toBe(drafts)
})

it('what a person confirmed: the amounts are saved and the client gets a link for the new deposit', async () => {
  h.linkCreate.mockResolvedValue({ id: 'plink_faa46route', url: 'https://buy.stripe.test/faa46route' })
  const seen = (await readCardOffer(inquiries.ids[0]))?.offer?.stamp ?? ''
  const response = await link({ ...good(), terms: { ...TERMS, seen } })
  expect([response.status, await response.json()]).toMatchObject([200, { url: 'https://buy.stripe.test/faa46route' }])
  expect((await stateOf()).row).toMatchObject({ deposit_amount_cents: 35_000, deposit_payment_link_id: 'plink_faa46route' })
  expect((await readCardOffer(inquiries.ids[0]))?.linkText).toEqual({ name: 'Trout fishing', description: 'Two days.' })
})
