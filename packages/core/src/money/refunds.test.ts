/** Refunds that need the owner, and the daily money job (FA-A.40), on the real local database. Stripe and the rates are small fakes. */
import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { readInquiryCard } from '../inquiries/card'
import { runDailyMoney } from './daily'
import { fillDailyRates } from './rates'
import { openRefusals, recordStripeRefund, twinsOf, type StripeRefund } from './refunds'
import { payoutFees } from './stripe-sync'
import { markRefund, takeBackRefund } from './write'

const db = createServiceClient()
const person = randomUUID()
const cleanUp: (() => Promise<void>)[] = []
afterAll(async () => { for (const remove of cleanUp) await remove() })

async function paid(row: Record<string, unknown> = {}): Promise<string> {
  const session = `cs_test_${randomUUID()}`
  const { ids: [id], remove } = await createTestInquiries([{ row: {
    status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-11-10T10:00:00Z', deposit_stripe_session_id: session,
    deposit_amount_cents: 50000, deposit_currency: 'USD', deposit_eur_rate: 1.25, deposit_eur_rate_at: '2026-11-08T10:00:00Z', ...row,
  } }])
  cleanUp.push(remove)
  sessions.set(id, String(row.deposit_stripe_session_id ?? session))
  return id
}
const sessions = new Map<string, string>()
const fromStripe = (inquiryId: string, cents: number, over: Partial<StripeRefund> = {}): StripeRefund => ({
  inquiryId, sessionId: sessions.get(inquiryId)!, refundId: `re_${inquiryId}_${cents}`, cents, currency: 'usd', refundedAt: '2026-12-02T09:00:00Z', failed: false, ...over,
})
const byHand = (inquiryId: string, cents: number) => markRefund(db, { inquiryId, cents, refundedOn: '2026-12-02' }, person)
const cardOf = async (id: string) => (await readInquiryCard(id))!
const eventsOf = async (id: string) => (await cardOf(id)).history.map(e => e.type)

describe('the same refund in Stripe and by hand (tj, 2026-12-25)', () => {
  it('both count and the card warns; the warning goes after "Take back"', async () => {
    const id = await paid()
    await byHand(id, 10000)
    expect((await cardOf(id)).twinRefunds).toEqual([])
    expect(await recordStripeRefund(db, fromStripe(id, 10000), 'webhook')).toBe('recorded')
    const card = await cardOf(id)
    const hand = card.refunds.find(r => !r.stripe)!
    expect(card.refunds.map(r => r.cents)).toEqual([10000, 10000])
    expect(card.twinRefunds).toEqual([hand.id])
    expect(card.refundable).toEqual({ cents: 30000, currency: 'USD', paidOn: '2026-11-10' })

    await takeBackRefund(db, { inquiryId: id, refundId: hand.id }, person)
    const after = await cardOf(id)
    expect([after.refunds.map(r => [r.cents, r.stripe]), after.twinRefunds, after.refundable?.cents]).toEqual([[[10000, true]], [], 40000])
  })

  it.each([
    ['different amounts',  [{ id: 'a', cents: 1, stripe: true }, { id: 'b', cents: 2, stripe: false }], []],
    ['two from Stripe',    [{ id: 'a', cents: 1, stripe: true }, { id: 'b', cents: 1, stripe: true }], []],
    ['two marked by hand', [{ id: 'a', cents: 1, stripe: false }, { id: 'b', cents: 1, stripe: false }], []],
    ['one of each',        [{ id: 'a', cents: 1, stripe: true }, { id: 'b', cents: 1, stripe: false }], ['b']],
  ])('%s', (_name, refunds, twins) => { expect(twinsOf(refunds)).toEqual(twins) })
})

describe('a Stripe refund that does not fit the deposit', () => {
  it('RED: marked in full by hand, then reported by Stripe: refused, shown on the card once; "Take back" records it', async () => {
    const id = await paid()
    await byHand(id, 50000)
    const answers = await Promise.all(Array.from({ length: 5 }, () => recordStripeRefund(db, fromStripe(id, 50000), 'webhook')))
    expect(answers).toEqual(Array(5).fill('refused'))
    const card = await cardOf(id)
    expect(card.refunds.map(r => r.stripe)).toEqual([false])
    expect(card.refusedRefunds).toEqual([{ cents: 50000, currency: 'USD', on: '2026-12-02' }])
    expect((await eventsOf(id)).sort()).toEqual(['payment.refund_refused', 'payment.refunded'])

    await takeBackRefund(db, { inquiryId: id, refundId: card.refunds[0].id }, person)
    const after = await cardOf(id)
    expect([after.refunds.map(r => [r.cents, r.stripe]), after.refusedRefunds, after.refundable]).toEqual([[[50000, true]], [], null])
    expect((await eventsOf(id)).sort()).toEqual(['payment.refund_refused', 'payment.refund_taken_back', 'payment.refunded', 'payment.refunded'])
  })

  it('in another currency it stays shown; once Stripe says it failed, it is gone', async () => {
    const id = await paid()
    expect(await recordStripeRefund(db, fromStripe(id, 100, { currency: 'nzd' }), 'webhook')).toBe('refused')
    expect((await cardOf(id)).refusedRefunds).toHaveLength(1)
    expect(await recordStripeRefund(db, fromStripe(id, 100, { failed: true }), 'webhook')).toBe('failed')
    expect((await cardOf(id)).refusedRefunds).toEqual([])
  })
})

// ─── The daily job ────────────────────────────────────────────────────────────

type Txn = { id: string; fee: number; currency: string; created: number }
function fakeStripe(payouts: Partial<Record<string, Txn[]>>, fee: number | null = 900) {
  const asked: { type: string; since: number | null }[] = []
  const client = {
    checkout: { sessions: { retrieve: async (id: string) => {
      if (![...sessions.values()].includes(id)) throw new Error('no such session')
      return { payment_intent: { id: `pi_${id}`, latest_charge: { created: 1794304800, balance_transaction: fee == null ? null : { id: `txn_${id}`, fee, currency: 'pln' } } } }
    } } },
    refunds: { list: () => (async function* () {})() },
    balanceTransactions: { list: ({ type, created }: { type: string; created?: { gte: number } }) => {
      asked.push({ type, since: created?.gte ?? null })
      return (async function* () { yield* payouts[type] ?? [] })()
    } },
  }
  return { stripe: client as unknown as Stripe, asked }
}

// Each run walks through every paid deposit in the database, also those of tests running beside it.
describe('daily job', { timeout: 30_000 }, () => {
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {})
  const tag = randomUUID()
  const seconds = (iso: string) => Date.parse(iso) / 1000
  // Rows of stripe_fees and daily_rates cannot be removed by the app; the local stack keeps them.
  const payouts = {
    payout:         [{ id: `txn_p1_${tag}`, fee: 250, currency: 'pln', created: seconds('2026-12-01T08:00:00Z') }, { id: `txn_free_${tag}`, fee: 0, currency: 'pln', created: seconds('2026-12-01T08:00:00Z') }],
    payout_failure: [{ id: `txn_p2_${tag}`, fee: -250, currency: 'pln', created: seconds('2026-12-02T08:00:00Z') }],
  }
  const feesOf = async (ids: string[]) =>
    ((await db.from('stripe_fees').select('balance_transaction_id, inquiry_id, fee_cents, currency').in('balance_transaction_id', ids).order('balance_transaction_id')).data ?? [])

  it('payout fees: the ones with a fee, also one given back', async () => {
    const { stripe, asked } = fakeStripe(payouts)
    expect((await payoutFees(stripe, new Date('2026-11-01T00:00:00Z'))).map(f => [f.id, f.feeCents, f.currency])).toEqual([[`txn_p1_${tag}`, 250, 'PLN'], [`txn_p2_${tag}`, -250, 'PLN']])
    expect(asked).toEqual(['payout', 'payout_cancel', 'payout_failure'].map(type => ({ type, since: seconds('2026-11-01T00:00:00Z') })))
  })

  it('RED: rates that cannot be fetched stop nothing else; the next run makes up for them, and one more the same day changes nothing', async () => {
    const errors = quiet()
    const id = await paid()
    const fee = `txn_${sessions.get(id)}`
    const { stripe } = fakeStripe(payouts)
    // A cost on a day long before any other test's, so that some days surely have no rate.
    const first = dayBefore(await earliestRate(), 5)
    const { data: campaign } = await db.from('ad_campaigns').insert({ date: first, campaign_name: `test ${tag}`, platform: 'google_ads', spend: 1, clicks: 0, impressions: 0, avg_cpc: 0 }).select('id').single()
    cleanUp.push(async () => { await db.from('ad_campaigns').delete().eq('id', campaign!.id) })

    const broken = await runDailyMoney(db, stripe, async () => { throw new Error('exchange rates: HTTP 503') })
    expect(broken).toMatchObject({ rates: 0, payoutFees: 2 })
    expect(broken.failed).toBeGreaterThanOrEqual(1)
    expect(errors.mock.calls.flat().join(' ')).toContain('exchange rates: HTTP 503')
    expect(await feesOf([fee, `txn_p1_${tag}`, `txn_p2_${tag}`])).toHaveLength(3)

    const published = vi.fn(async (from: string) => new Map([[from, 4.25]]))
    // Only the first day of the run is published; the days after it carry it, ten at most.
    const second = await runDailyMoney(db, stripe, published)
    expect(second.rates).toBeGreaterThanOrEqual(1)
    const { data: stored } = await db.from('daily_rates').select('day, per_eur, published_on').eq('day', first).single()
    expect(stored).toEqual({ day: first, per_eur: 4.25, published_on: dayBefore(first, 10) })

    const third = await runDailyMoney(db, stripe, async () => new Map([[first, 9.99]]))
    expect(third).toMatchObject({ paymentFees: 0, payoutFees: 0 })
    expect((await db.from('daily_rates').select('per_eur').eq('day', first).single()).data).toEqual({ per_eur: 4.25 })
    expect(await feesOf([fee])).toEqual([{ balance_transaction_id: fee, inquiry_id: id, fee_cents: 900, currency: 'PLN' }])
    errors.mockRestore()
  })

  it('a day without a published rate (weekend, holiday) carries the last one; today never gets one', async () => {
    const today = new Date().toISOString().slice(0, 10)
    await fillDailyRates(db, async (from, to) => new Map([[from, 4.1], [to, 4.2]]), today)
    const { data } = await db.from('daily_rates').select('day').gte('day', today)
    expect(data).toEqual([])
    const { data: rows } = await db.from('daily_rates').select('day, published_on').limit(1000)
    expect(rows!.every(r => r.published_on <= r.day)).toBe(true)
  })

  it('RED: a payment whose fee is not known yet is asked for again the next day', async () => {
    const errors = quiet()
    const id = await paid()
    const rates = async (from: string) => new Map([[from, 4]])
    expect((await feesAfter(null, id, rates))).toEqual([])
    expect((await feesAfter(700, id, rates))).toEqual([700])
    errors.mockRestore()
  })
  async function feesAfter(fee: number | null, id: string, rates: (from: string) => Promise<Map<string, number>>) {
    await runDailyMoney(db, fakeStripe({}, fee).stripe, rates)
    return ((await db.from('stripe_fees').select('fee_cents').eq('inquiry_id', id)).data ?? []).map(f => f.fee_cents)
  }

  it('RED: a refused refund is recorded by the daily job when it fits by then', async () => {
    const errors = quiet()
    const id = await paid()
    await byHand(id, 50000)
    await recordStripeRefund(db, fromStripe(id, 50000), 'webhook')
    const { data } = await db.from('deposit_refunds').select('id').eq('inquiry_id', id).single()
    // Taken back without the retry that follows it in the panel, as if that had failed.
    await db.rpc('take_back_refund', { p_refund_id: data!.id, p_actor: person })
    expect(await openRefusals(db, id)).toHaveLength(1)
    const result = await runDailyMoney(db, fakeStripe({}).stripe, async from => new Map([[from, 4]]))
    expect(result.refunds).toBeGreaterThanOrEqual(1)
    expect(await openRefusals(db, id)).toEqual([])
    errors.mockRestore()
  })
})

const dayBefore = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10)
async function earliestRate(): Promise<string> {
  const { data } = await db.from('daily_rates').select('day').order('day').limit(1)
  return data?.[0]?.day ?? '2026-06-01'
}
