/**
 * The offer of the inquiry card (FA-A.26) against the local database; Stripe and the AI are fakes.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'
import { addPriceEntry, correctPriceEntry, proposePriceEntry, readPriceList, withdrawPriceEntry } from '@fa/db/guides/price-list'
import { createServiceClient } from '@fa/db/server'
import { createTestGuide } from '@fa/db/testing/guide-facts'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import type { DbClient } from '@fa/db/db-client'
import {
  createCardLink, draftCardOffer, NO_PRICE, OfferError, readCardOffer, readOfferFacts, saveCardOffer,
  type LinkTerms, type OfferDeps, type SaveOfferInput,
} from './card-offer'

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const actor = { kind: 'admin' as const, id: STAFF }
const nzd = (whole: number) => whole * 100
const db = createServiceClient()

// ─── Fakes ────────────────────────────────────────────────────────────────────

let links = 0
const stripeCalls = { created: [] as string[], off: [] as string[] }
const productUpdate = vi.fn(async (_id: string, _details: unknown) => ({}))
type FakePrice = { unit_amount: number; currency: string }
const prices = new Map<string, FakePrice>()
const linkPrices = new Map<string, FakePrice>()
const fakeStripe = {
  products:     { create: vi.fn(async () => ({ id: `prod_${++links}` })), update: productUpdate },
  prices:       { create: vi.fn(async ({ unit_amount, currency }: FakePrice) => { const id = `price_${prices.size + 1}`; prices.set(id, { unit_amount, currency }); return { id } }) },
  paymentLinks: {
    create: vi.fn(async ({ line_items }: { line_items: { price: string }[] }) => { const id = `plink_faa26_${links}_${Math.random().toString(36).slice(2, 8)}`; stripeCalls.created.push(id); linkPrices.set(id, prices.get(line_items[0].price)!); return { id, url: `https://buy.stripe.test/${id}` } }),
    update: vi.fn(async (id: string) => { stripeCalls.off.push(id); return {} }),
    listLineItems: vi.fn(async (id: string) => ({ data: [{ price: linkPrices.get(id) }] })),
  },
}
const stripe = fakeStripe as unknown as Stripe
const funnel = { readAiFacts: false, fetchEurRateOn: async () => 1.8 }
const linkDeps = { stripe, siteUrl: 'http://localhost:3430', funnel }
const switchOffLink = vi.fn(async (linkId: string) => { await fakeStripe.paymentLinks.update(linkId) })
const deps: OfferDeps = { fetchEurRateOn: async () => 1.8, switchOffLink, funnel }

beforeEach(() => {
  vi.clearAllMocks()
  stripeCalls.created.length = 0
  stripeCalls.off.length = 0
})

// ─── Data ─────────────────────────────────────────────────────────────────────

let josh: Awaited<ReturnType<typeof createTestGuide>>
let fullDay: string, threeDays: string, proposed: string, outOfDate: string
const cleanup: (() => Promise<void>)[] = []

beforeAll(async () => {
  josh = await createTestGuide('Josh Test FA-A.26')
  cleanup.push(josh.remove)
  fullDay = await addPriceEntry({ guideId: josh.id, actorId: STAFF, entry: { name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: nzd(1100) }] } })
  threeDays = await addPriceEntry({ guideId: josh.id, actorId: STAFF, entry: { name: '3-day trip', areaId: null, currency: 'NZD', days: 3, validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: nzd(3000) }] } })
  proposed = (await proposePriceEntry({ guideId: josh.id, actorId: null, source: { kind: 'conversation', ref: 'test:faa26', quote: 'half day 600' }, entry: { name: 'Half day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: nzd(600) }] } })) ?? ''
  outOfDate = await addPriceEntry({ guideId: josh.id, actorId: STAFF, entry: { name: 'Winter day', areaId: null, currency: 'NZD', validFrom: '2026-06-01', validTo: '2026-08-31', prices: [{ anglers: 2, priceCents: nzd(900) }] } })
})
afterAll(async () => { for (const step of cleanup.reverse()) await step() })

async function inquiry(row: Record<string, unknown> = {}) {
  const made = await createTestInquiries([{ row: { status: 'qualifying', party_size: 2, trip_country: 'New Zealand', ...row } }])
  cleanup.push(made.remove)
  return made.ids[0]
}

const input = (inquiryId: string, over: Partial<SaveOfferInput> = {}): SaveOfferInput => ({
  inquiryId, expectedOfferId: null, isNew: true, guideId: josh.id, entryId: fullDay, typedPrice: null,
  anglers: 2, days: 1, dateFrom: '2027-02-10', dateTo: '2027-02-10', clientPrice: null, ...over,
})

async function events(inquiryId: string, types?: string[]) {
  let q = db.from('inquiry_events').select('type, from_status, to_status, actor_id, payload').eq('inquiry_id', inquiryId)
  if (types != null) q = q.in('type', types)
  const { data } = await q.order('occurred_at').order('created_at')
  return data ?? []
}

async function row(inquiryId: string) {
  const { data } = await db.from('inquiries')
    .select('status, deposit_amount_cents, deposit_currency, deposit_eur_rate, deposit_payment_link_id, deposit_payment_link_url')
    .eq('id', inquiryId).single()
  return data
}

const amounts = async (inquiryId: string) => {
  const view = await readCardOffer(inquiryId)
  return { client: view?.offer?.clientCents, deposit: view?.offer?.depositCents, guide: view?.offer?.guideCents }
}

// ─── Draft and amounts ────────────────────────────────────────────────────────

describe('draft: every amount from the price list through the FA-A.10 rule', () => {
  it('Josh, 1,100 NZD, one day → client 1,320, deposit 330, guide 990; the inquiry\'s deposit follows', async () => {
    const id = await inquiry()
    const result = await draftCardOffer(db, id, { guideId: josh.id, entryId: fullDay, anglers: 2, days: 1, dateFrom: '2027-02-10', dateTo: '2027-02-10' }, { expectedOfferId: null, actor }, deps)
    expect(result.kind).toBe('saved')
    expect(await amounts(id)).toEqual({ client: nzd(1320), deposit: nzd(330), guide: nzd(990) })
    expect(await row(id)).toMatchObject({ deposit_amount_cents: nzd(330), deposit_currency: 'NZD', deposit_eur_rate: 1.8 })
    expect((await events(id, ['offer.drafted', 'deposit.amount_set'])).map(e => [e.type, e.actor_id])).toEqual([['offer.drafted', STAFF], ['deposit.amount_set', STAFF]])
  })

  it('an item for the whole trip of that length wins over the day price × days', async () => {
    const id = await inquiry()
    await saveCardOffer(db, input(id, { days: 3, dateTo: '2027-02-12' }), actor, deps)
    expect(await amounts(id)).toEqual({ client: nzd(3600), deposit: nzd(900), guide: nzd(2700) })
    expect((await readCardOffer(id))?.offer?.entryId).toBe(threeDays)
  })

  it('day price × days when no whole-trip item fits: three days → 3,960 / 990 / 2,970', async () => {
    const dayOnly = await createTestGuide('Day-only guide FA-A.26')
    cleanup.push(dayOnly.remove)
    const day = await addPriceEntry({ guideId: dayOnly.id, actorId: STAFF, entry: { name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: nzd(1100) }] } })
    const id = await inquiry()
    await saveCardOffer(db, input(id, { guideId: dayOnly.id, entryId: day, days: 3, dateTo: '2027-02-12' }), actor, deps)
    expect(await amounts(id)).toEqual({ client: nzd(3960), deposit: nzd(990), guide: nzd(2970) })
    // Josh has a 3-day item, but not a 2-day one: two days of his day price.
    const id2 = await inquiry()
    await saveCardOffer(db, input(id2, { days: 2, dateTo: '2027-02-11' }), actor, deps)
    expect(await amounts(id2)).toEqual({ client: nzd(2640), deposit: nzd(660), guide: nzd(1980) })
  })

  it.each<[string, () => string]>([
    ['unconfirmed (proposed)', () => proposed],
    ['out of date on the trip day', () => outOfDate],
  ])('RED: an entry that is %s → no price: the form opens with the message', async (_name, entry) => {
    const id = await inquiry()
    const result = await draftCardOffer(db, id, { guideId: josh.id, entryId: entry(), anglers: 2, days: 1, dateFrom: '2027-02-10', dateTo: null }, { expectedOfferId: null, actor }, deps)
    expect(result).toEqual({ kind: 'open', facts: expect.anything(), message: NO_PRICE })
    expect((await readCardOffer(id))?.offer).toBeNull()
  })

  it('RED: a rejected entry → no price', async () => {
    const rejected = (await proposePriceEntry({ guideId: josh.id, actorId: null, source: { kind: 'conversation', ref: 'test:faa26:r', quote: 'x' }, entry: { name: 'Dawn', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: nzd(500) }] } })) ?? ''
    await db.rpc('guide_price_entry_reject', { p_id: rejected, p_actor: STAFF })
    const id = await inquiry()
    await expect(saveCardOffer(db, input(id, { entryId: rejected }), actor, deps)).rejects.toThrow(NO_PRICE)
  })

  it('a typed guide price follows the same rule and adds nothing to the price list', async () => {
    const before = (await readPriceList(josh.id)).length
    const id = await inquiry()
    await saveCardOffer(db, input(id, { entryId: null, typedPrice: { text: '3300', currency: 'NZD', label: '' }, days: 3 }), actor, deps)
    expect(await amounts(id)).toEqual({ client: nzd(3960), deposit: nzd(990), guide: nzd(2970) })
    expect((await readPriceList(josh.id)).length).toBe(before)
  })

  it('a changed client price: 1,250 → guide 990, deposit 260', async () => {
    const id = await inquiry()
    const offerId = await saveCardOffer(db, input(id), actor, deps)
    await saveCardOffer(db, input(id, { isNew: false, expectedOfferId: offerId, clientPrice: '1250' }), actor, deps)
    expect(await amounts(id)).toEqual({ client: nzd(1250), deposit: nzd(260), guide: nzd(990) })
  })

  it.each(['990', '900'])('RED: a client price of %s leaves no deposit and is refused; nothing changes', async (price) => {
    const id = await inquiry()
    const offerId = await saveCardOffer(db, input(id), actor, deps)
    await expect(saveCardOffer(db, input(id, { isNew: false, expectedOfferId: offerId, clientPrice: price }), actor, deps)).rejects.toThrow(OfferError)
    expect(await amounts(id)).toEqual({ client: nzd(1320), deposit: nzd(330), guide: nzd(990) })
  })

  it('RED: an unsupported currency, a missing EUR rate → refused, nothing saved', async () => {
    const id = await inquiry()
    await expect(saveCardOffer(db, input(id, { entryId: null, typedPrice: { text: '1000', currency: 'GBP', label: '' } }), actor, deps)).rejects.toThrow(/EUR, USD, ISK and NZD/)
    await expect(saveCardOffer(db, input(id), actor, { ...deps, fetchEurRateOn: async () => null })).rejects.toThrow(/No EUR\/NZD rate/)
    expect((await readCardOffer(id))?.offer).toBeNull()
    expect((await row(id))?.deposit_amount_cents).toBeNull()
  })

  it('RED: a stale offer (someone drafted first) is refused', async () => {
    const id = await inquiry()
    await saveCardOffer(db, input(id), actor, deps)
    await expect(saveCardOffer(db, input(id), actor, deps)).rejects.toMatchObject({ stale: true })
  })
})

describe('what the AI read', () => {
  it('RED: an amount, an unknown guide and an unknown item in the answer → amount dropped, fields empty', async () => {
    const id = await inquiry({ assigned_guide_id: josh.id })
    const ask = vi.fn(async () => ({ guide: 'guide99', item: 'item99', anglers: 2, days: 1, date_from: '2027-02-10', date_to: '2027-02-10', price: 99, client_price_cents: 1 }))
    const facts = await readOfferFacts(db, id, ask)
    expect(facts).toEqual({ guideId: null, entryId: null, anglers: 2, days: 1, dateFrom: '2027-02-10', dateTo: '2027-02-10' })
    expect(JSON.stringify(ask.mock.calls)).not.toMatch(/110000|1100\b|3000\b/) // the model is shown no price
  })

  it('a known guide and its item are matched; an item of another guide is not', async () => {
    const id = await inquiry({ assigned_guide_id: josh.id })
    const prompt = async (_system: string, user: string) => {
      const guides = user.split('<guides>\n')[1].split('\n</guides>')[0].split('\n').map(l => JSON.parse(l) as { ref: string; name: string; items: { ref: string; name: string }[] })
      const g = guides.find(x => x.name === josh.name)
      return { guide: g?.ref ?? null, item: g?.items.find(i => i.name === 'Full day')?.ref ?? null, anglers: 2, days: 1, date_from: null, date_to: null }
    }
    expect(await readOfferFacts(db, id, prompt)).toMatchObject({ guideId: josh.id, entryId: fullDay })
  })
})

// ─── The link ─────────────────────────────────────────────────────────────────

const BOOKING_FEE = 'FjordAnglers booking & curation fee. The trip balance is paid directly to your guide after arrival.'

async function offerFor(status: string, row: Record<string, unknown> = {}) {
  const id = await inquiry({ status, ...row })
  const offerId = await saveCardOffer(db, input(id), actor, deps)
  return { id, offerId }
}

describe('Create Link', () => {
  it.each<[string, string[]]>([
    ['new', ['new→qualifying', 'qualifying→offer_presented', 'offer_presented→awaiting_payment']],
    ['qualifying', ['qualifying→offer_presented', 'offer_presented→awaiting_payment']],
    ['waiting_guide', ['waiting_guide→offer_presented', 'offer_presented→awaiting_payment']],
    ['offer_presented', ['offer_presented→awaiting_payment']],
    ['lost', ['lost→offer_presented', 'offer_presented→awaiting_payment']],
  ])('from %s it ends in Awaiting payment with every phase change in the history', async (status, steps) => {
    const { id, offerId } = await offerFor(status, status === 'lost' ? { lost_reason_code: 'price' } : {})
    const result = await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    expect(result).toMatchObject({ success: true })
    expect((await row(id))?.status).toBe('awaiting_payment')
    // As a set: steps written within the same moment may share their time.
    expect((await events(id, ['status.changed'])).map(e => `${e.from_status}→${e.to_status}`).sort()).toEqual([...steps].sort())
    expect(fakeStripe.prices.create).toHaveBeenCalledWith(expect.objectContaining({ unit_amount: nzd(330), currency: 'nzd' }))
    expect(fakeStripe.products.create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Guided fishing trip in New Zealand — 10 Feb 2027', description: BOOKING_FEE,
    }))
    expect((await readCardOffer(id))?.offer?.status).toBe('accepted')
  })

  it('status.changed carries the offer value in cents, its currency and the frozen rate', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    const [change] = await events(id, ['status.changed'])
    expect(change.payload).toMatchObject({ facts: { value_cents: nzd(1320), value_currency: 'NZD', value_eur_rate: 1.8, value_source: 'offer', party_size: 2, location: 'New Zealand' } })
  })

  it.each<[string, Record<string, unknown>]>([
    ['postponed', { status: 'postponed', postponed_until: '2099-01-01', postponed_from: 'qualifying' }],
    ['paid', { status: 'paid', deposit_paid_at: new Date().toISOString() }],
  ])('RED: refused when %s — no link, no write', async (_name, rowOver) => {
    const { id, offerId } = await offerFor('qualifying')
    await db.from('inquiries').update(rowOver).eq('id', id)
    const before = (await events(id)).length
    const result = await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    expect(result.success).toBe(false)
    expect(fakeStripe.paymentLinks.create).not.toHaveBeenCalled()
    expect((await events(id)).length).toBe(before)
    expect((await row(id))?.deposit_payment_link_id).toBeNull()
  })

  it('RED: two calls at once → one active link and one payment.link_sent', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    const [a, b] = await Promise.all([
      createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps),
      createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps),
    ])
    const stored = (await row(id))?.deposit_payment_link_id
    expect(a.success && b.success).toBe(true)
    expect(a.success && b.success && a.url === b.url).toBe(true)
    expect((await events(id, ['payment.link_sent'])).length).toBe(1)
    // Every link Stripe made, except the stored one, is switched off.
    expect(stripeCalls.created.filter(l => l !== stored).sort()).toEqual([...stripeCalls.off].sort())
  })

  // The moment the test above hits only now and then: the link is on the inquiry, its event is not written yet.
  it.each(['new', 'offer_presented'])('RED: a second call between the first one\'s claim and its event keeps the link (from %s)', async from => {
    const { id, offerId } = await offerFor(from)
    const second: { result?: Awaited<ReturnType<typeof createCardLink>> } = {}
    const first = await createCardLink(afterClaim(db, async () => {
      expect(await events(id, ['payment.link_sent'])).toEqual([])
      second.result = await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    }), { inquiryId: id, offerId, actor }, linkDeps)
    expect(first).toMatchObject({ success: true })
    expect(second.result).toMatchObject({ success: true, url: first.success ? first.url : '' })
    expect(stripeCalls.created).toHaveLength(1)
    expect(stripeCalls.off).toEqual([])
    expect(await row(id)).toMatchObject({ status: 'awaiting_payment', deposit_payment_link_id: stripeCalls.created[0] })
    expect(await events(id, ['payment.link_sent'])).toHaveLength(1)
    // Each phase once, whichever call made the step.
    const steps = (await events(id, ['status.changed'])).map(e => e.to_status)
    expect(new Set(steps).size).toBe(steps.length)
  })

  it('a link with no event for another amount is switched off and replaced', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    linkPrices.set('plink_faa26_noevent', { unit_amount: nzd(1), currency: 'nzd' })
    await db.from('inquiries').update({ deposit_payment_link_id: 'plink_faa26_noevent', deposit_payment_link_url: 'https://buy.stripe.test/noevent' }).eq('id', id)
    const result = await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    expect(result.success).toBe(true)
    expect(stripeCalls.off).toEqual(['plink_faa26_noevent'])
    expect((await row(id))?.deposit_payment_link_id).toBe(stripeCalls.created[0])
  })

  it('a changed amount switches the old link off; the next click makes a new one', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    const first = await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    const oldLink = (await row(id))?.deposit_payment_link_id
    await saveCardOffer(db, input(id, { isNew: false, expectedOfferId: offerId, clientPrice: '1250' }), actor, deps)
    expect(switchOffLink).toHaveBeenCalledWith(oldLink)
    expect(await row(id)).toMatchObject({ deposit_amount_cents: nzd(260), deposit_payment_link_id: null })
    expect((await readCardOffer(id))?.linkFresh).toBe(false)
    const second = await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    expect(second.success && first.success && second.url !== first.url).toBe(true)
    expect(fakeStripe.prices.create).toHaveBeenLastCalledWith(expect.objectContaining({ unit_amount: nzd(260) }))
  })

  it('RED: a failed switch-off leaves the offer, the deposit and the link as they were', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    const before = await row(id)
    const failing = { ...deps, switchOffLink: async () => { throw new Error('stripe down') } }
    await expect(saveCardOffer(db, input(id, { isNew: false, expectedOfferId: offerId, clientPrice: '1250' }), actor, failing)).rejects.toThrow(/could not be switched off/)
    expect(await row(id)).toEqual(before)
    expect((await amounts(id)).client).toBe(nzd(1320))
  })

  it('RED: a failed save of a new link switches that link off and says so', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    const result = await createCardLink(failingLinkSave(db), { inquiryId: id, offerId, actor }, linkDeps)
    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/switched off/) })
    expect(stripeCalls.off).toEqual(stripeCalls.created)
    expect((await row(id))?.deposit_payment_link_id).toBeNull()
    expect((await events(id, ['payment.link_sent'])).length).toBe(0)
  })

  it('RED: a Stripe error gives a message and no link', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    fakeStripe.paymentLinks.create.mockRejectedValueOnce(new Error('card_declined'))
    const result = await createCardLink(db, { inquiryId: id, offerId, actor }, linkDeps)
    expect(result.success).toBe(false)
    expect(await row(id)).toMatchObject({ status: 'offer_presented', deposit_payment_link_id: null })
  })

  it('RED: missing data (no offer drafted on the card) and a stale offer id', async () => {
    const id = await inquiry({ status: 'offer_presented' })
    expect(await createCardLink(db, { inquiryId: id, offerId: '00000000-0000-4000-8000-000000000026', actor }, linkDeps)).toMatchObject({ success: false })
    expect(fakeStripe.paymentLinks.create).not.toHaveBeenCalled()
  })

  it('location, guide, people, value and deposit of an offer read back with one query', async () => {
    const { id } = await offerFor('qualifying')
    const { data } = await db.from('offers')
      .select('location, guide_id, offer_options(party_size, price_cents, currency, deposit_cents, guide_price_cents)')
      .eq('inquiry_id', id).single()
    expect(data).toEqual({ location: 'New Zealand', guide_id: josh.id, offer_options: [{ party_size: 2, price_cents: nzd(1320), currency: 'NZD', deposit_cents: nzd(330), guide_price_cents: nzd(990) }] })
  })
})

describe('Create Link with what a person confirmed (FA-A.46)', () => {
  const TEXT = { name: 'Trout fishing in Southland — 10 Feb 2027', description: 'Two days on the river.' }
  /** The amounts and the text on the screen of the offer as it stands, with what the person changed. */
  async function terms(id: string, over: Partial<LinkTerms> = {}): Promise<LinkTerms> {
    const offer = (await readCardOffer(id))?.offer
    return { seen: offer?.stamp ?? '', guideCents: offer?.guideCents ?? 0, depositCents: offer?.depositCents ?? 0, clientCents: offer?.clientCents ?? 0, ...TEXT, ...over }
  }
  const linkIdOf = async (id: string) => (await row(id))?.deposit_payment_link_id
  const stripeUntouched = () => {
    for (const call of [fakeStripe.products.create, fakeStripe.prices.create, fakeStripe.paymentLinks.create, fakeStripe.paymentLinks.update, productUpdate]) expect(call).not.toHaveBeenCalled()
  }

  it('drafting, editing and opening the step call no Stripe; the step starts from the offer', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    await saveCardOffer(db, input(id, { isNew: false, expectedOfferId: offerId, dateTo: '2027-02-12' }), actor, deps)
    expect((await readCardOffer(id))?.linkText).toEqual({ name: 'Guided fishing trip in New Zealand — 10–12 Feb 2027', description: BOOKING_FEE })
    stripeUntouched()
  })

  it('without dates the name stands alone; without a country too', async () => {
    const id = await inquiry({ status: 'offer_presented' })
    await saveCardOffer(db, input(id, { dateFrom: null, dateTo: null }), actor, deps)
    expect((await readCardOffer(id))?.linkText.name).toBe('Guided fishing trip in New Zealand')
    const nowhere = await inquiry({ status: 'offer_presented', trip_country: null })
    await saveCardOffer(db, input(nowhere), actor, deps)
    expect((await readCardOffer(nowhere))?.linkText.name).toBe('Guided fishing trip — 10 Feb 2027')
  })

  it('the product has exactly the text of the form, the price the rounded deposit; the amounts are saved with their events', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    const result = await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id, { depositCents: nzd(350), clientCents: nzd(1340) }) }, linkDeps)
    expect(result).toMatchObject({ success: true })
    expect(fakeStripe.products.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(TEXT))
    expect(fakeStripe.prices.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ unit_amount: nzd(350), currency: 'nzd' }))
    expect(await amounts(id)).toEqual({ client: nzd(1340), deposit: nzd(350), guide: nzd(990) })
    expect(await row(id)).toMatchObject({ deposit_amount_cents: nzd(350), deposit_currency: 'NZD', status: 'awaiting_payment' })
    expect((await events(id, ['offer.updated'])).map(e => e.actor_id)).toEqual([STAFF])
    expect(await events(id, ['deposit.amount_set'])).toHaveLength(2)
  })

  it('a change of the text alone keeps the address and updates the product; the step then opens with it', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    const first = await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id) }, linkDeps)
    const text = { name: 'Another name', description: 'Another description.' }
    const second = await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id, text) }, linkDeps)
    expect(second.success && first.success && second.url === first.url).toBe(true)
    expect(productUpdate).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^prod_/), text)
    expect(stripeCalls.created).toHaveLength(1)
    expect(stripeCalls.off).toEqual([])
    expect((await readCardOffer(id))?.linkText).toEqual(text)
  })

  it('the client price and the guide\'s amount moved together: same deposit, same link', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id) }, linkDeps)
    const before = await linkIdOf(id)
    expect(await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id, { guideCents: nzd(1000), clientCents: nzd(1330) }) }, linkDeps)).toMatchObject({ success: true })
    expect(await linkIdOf(id)).toBe(before)
    expect(await amounts(id)).toEqual({ client: nzd(1330), deposit: nzd(330), guide: nzd(1000) })
  })

  it('a change of the amount switches the old link off before a new one is made', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id) }, linkDeps)
    const old = await linkIdOf(id)
    const result = await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id, { depositCents: nzd(350), clientCents: nzd(1340) }) }, linkDeps)
    expect(result).toMatchObject({ success: true })
    expect(stripeCalls.off).toEqual([old])
    expect(fakeStripe.paymentLinks.update.mock.invocationCallOrder[0]).toBeLessThan(fakeStripe.paymentLinks.create.mock.invocationCallOrder[1])
    expect(await linkIdOf(id)).toBe(stripeCalls.created[1])
  })

  it('RED: the old link cannot be switched off → nothing is saved and it stays', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id) }, linkDeps)
    const before = { row: await row(id), amounts: await amounts(id), events: (await events(id)).length }
    fakeStripe.paymentLinks.update.mockRejectedValueOnce(new Error('stripe down'))
    const result = await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id, { depositCents: nzd(350), clientCents: nzd(1340) }) }, linkDeps)
    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/could not be switched off/) })
    expect({ row: await row(id), amounts: await amounts(id), events: (await events(id)).length }).toEqual(before)
    expect(stripeCalls.created).toHaveLength(1)
  })

  it.each<[string, Partial<LinkTerms>, RegExp]>([
    ['no deposit left', { depositCents: 0, clientCents: nzd(990) }, /deposit is left/],
    ['a negative deposit', { depositCents: nzd(-90), clientCents: nzd(900) }, /deposit is left/],
    ['amounts that do not add up', { clientCents: nzd(1320) + 1 }, /add up/],
    ['an empty name', { name: '  ' }, /name is required/],
    ['a description that is too long', { description: 'x'.repeat(251) }, /limit is 250/],
    ['an offer changed since it was seen', { seen: 'an older state' }, /changed in the meantime/],
  ])('RED: %s is refused: no Stripe call, nothing written', async (_name, over, message) => {
    const { id, offerId } = await offerFor('offer_presented')
    const before = { row: await row(id), amounts: await amounts(id), events: (await events(id)).length }
    const result = await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id, over) }, linkDeps)
    expect(result).toMatchObject({ success: false, error: expect.stringMatching(message) })
    stripeUntouched()
    expect({ row: await row(id), amounts: await amounts(id), events: (await events(id)).length }).toEqual(before)
  })

  it('hand-set amounts survive an edit of the dates and are computed again after a change of the days', async () => {
    const { id, offerId } = await offerFor('offer_presented')
    await createCardLink(db, { inquiryId: id, offerId, actor, terms: await terms(id, { guideCents: nzd(1000), depositCents: nzd(350), clientCents: nzd(1350) }) }, linkDeps)
    const link = await linkIdOf(id)
    const edit = (over: Partial<SaveOfferInput>) => saveCardOffer(db, input(id, { isNew: false, expectedOfferId: offerId, ...over }), actor, deps)
    await edit({ dateFrom: '2027-02-20', dateTo: '2027-02-20' })
    expect(await amounts(id)).toEqual({ client: nzd(1350), deposit: nzd(350), guide: nzd(1000) })
    expect(await linkIdOf(id)).toBe(link)
    // A typed client price keeps the guide's amount set by hand.
    await edit({ clientPrice: '1,400' })
    expect(await amounts(id)).toEqual({ client: nzd(1400), deposit: nzd(400), guide: nzd(1000) })
    await edit({ days: 2, dateTo: '2027-02-11' })
    expect(await amounts(id)).toEqual({ client: nzd(2640), deposit: nzd(660), guide: nzd(1980) })
  })

  it('the card says when an edit would keep amounts the price list no longer gives', async () => {
    const guide = await createTestGuide('Changed price FA-A.46')
    cleanup.push(guide.remove)
    const content = (name: string, price: number) => ({ name, areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: nzd(price) }] })
    const entry = await addPriceEntry({ guideId: guide.id, actorId: STAFF, entry: content('Full day', 1100) })
    const id = await inquiry({ status: 'offer_presented' })
    const offerId = await saveCardOffer(db, input(id, { guideId: guide.id, entryId: entry }), actor, deps)
    const kept = async () => (await readCardOffer(id))?.kept
    const edit = (day: string) => saveCardOffer(db, input(id, { guideId: guide.id, entryId: entry, isNew: false, expectedOfferId: offerId, dateFrom: day, dateTo: day }), actor, deps)
    expect(await kept()).toBeNull()

    // Corrected as in the panel: each correction is a new entry. A new name alone changes no amount.
    const renamed = await correctPriceEntry({ guideId: guide.id, entryId: entry, actorId: STAFF, entry: content('Full day, river', 1100) })
    expect(await kept()).toBeNull()
    const dearer = await correctPriceEntry({ guideId: guide.id, entryId: renamed, actorId: STAFF, entry: content('Full day, river', 1200) })
    expect(await kept()).toEqual({ listed: { clientCents: nzd(1440), guideCents: nzd(1080), currency: 'NZD' } })
    await edit('2027-02-20')
    expect(await amounts(id)).toEqual({ client: nzd(1320), deposit: nzd(330), guide: nzd(990) })

    await withdrawPriceEntry(dearer, STAFF)
    expect(await kept()).toEqual({ listed: null })
    await edit('2027-02-21')
    expect(await amounts(id)).toEqual({ client: nzd(1320), deposit: nzd(330), guide: nzd(990) })
  })

  it('a typed price stays through an edit of the dates, and is asked for again when the anglers change', async () => {
    const id = await inquiry({ status: 'offer_presented' })
    const typed = (text: string) => ({ entryId: null, typedPrice: { text, currency: 'NZD', label: '' }, days: 3 })
    const offerId = await saveCardOffer(db, input(id, typed('3300')), actor, deps)
    await saveCardOffer(db, input(id, { ...typed(''), isNew: false, expectedOfferId: offerId, dateFrom: '2027-03-01', dateTo: '2027-03-03' }), actor, deps)
    expect(await amounts(id)).toEqual({ client: nzd(3960), deposit: nzd(990), guide: nzd(2970) })
    await expect(saveCardOffer(db, input(id, { ...typed(''), isNew: false, expectedOfferId: offerId, anglers: 1 }), actor, deps)).rejects.toThrow(/Enter the guide's price/)
  })
})

/** A client whose write of a link on the inquiry fails, as a lost connection would; everything else is real. */
function failingLinkSave(real: DbClient): DbClient {
  const failing = { data: null, error: { message: 'connection lost', code: '08006' } }
  return new Proxy(real, {
    get(target, key, receiver) {
      if (key !== 'rpc') return Reflect.get(target, key, receiver)
      return (name: string, ...args: unknown[]) => {
        if (name === 'claim_inquiry_deposit_link') return Promise.resolve(failing)
        return (Reflect.get(target, key, receiver) as (n: string, ...a: unknown[]) => unknown)(name, ...args)
      }
    },
  })
}

/** A client that runs `then` right after the link is claimed, before its caller goes on; everything else is real. */
function afterClaim(real: DbClient, then: () => Promise<void>): DbClient {
  return new Proxy(real, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target)
      if (typeof value !== 'function') return value
      if (key !== 'rpc') return value.bind(target)
      return async (name: string, ...args: unknown[]) => {
        const result: unknown = await value.call(target, name, ...args)
        if (name === 'claim_inquiry_deposit_link') await then()
        return result
      }
    },
  })
}
