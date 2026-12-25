/**
 * The deposit webhook and the money around it (FA-A.40): Stripe's fee and refunds. Real signature check,
 * real local database; Stripe's API is a small in-memory account. Nothing leaves the machine.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Stripe from 'stripe'

const SECRET = 'whsec_test_faa40'
const h = vi.hoisted(() => ({
  signature: '',
  /** What Stripe would answer now, by checkout session. */
  sessions: new Map<string, { intent: string; metadata: Record<string, string>; fee: number | null; refunds: { id: string; amount: number; status: string }[] }>(),
  down: false,
}))

vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'stripe-signature': h.signature }) }))
vi.mock('@/lib/env', () => ({ env: { STRIPE_WEBHOOK_SECRET: 'whsec_test_faa40', STRIPE_SECRET_KEY: 'sk_test_none', FA_EMAIL: 'fa@inquiry.test' } }))
vi.mock('@/lib/email', () => ({ sendDepositConfirmedAnglerEmail: vi.fn(), sendDepositConfirmedFaEmail: vi.fn(), sendBookingConfirmedGuideEmail: vi.fn() }))
vi.mock('@fa/core/stripe/client', async () => {
  const { default: RealStripe } = await import('stripe')
  const answer = <T,>(value: () => T) => { if (h.down) throw new Error('Stripe is down'); return value() }
  const byIntent = (intent: string) => [...h.sessions].filter(([, s]) => s.intent === intent)
  return {
    createStripeClient: () => ({
      webhooks: RealStripe.webhooks,
      paymentLinks: { retrieve: async () => ({ metadata: {} }) },
      checkout: { sessions: {
        list: async ({ payment_intent }: { payment_intent: string }) => answer(() => ({ data: byIntent(payment_intent).map(([id, s]) => ({ id, metadata: s.metadata, payment_link: null })) })),
        retrieve: async (id: string) => answer(() => {
          const s = h.sessions.get(id)!
          const settled = s.fee == null ? null : { id: `txn_${id}`, fee: s.fee, currency: 'pln' }
          return { id, payment_intent: { id: s.intent, latest_charge: { id: `ch_${id}`, created: NOW, balance_transaction: settled } } }
        }),
      } },
      refunds: { list: ({ payment_intent }: { payment_intent: string }) => answer(() => (async function* () {
        for (const [, s] of byIntent(payment_intent)) for (const r of s.refunds) yield { ...r, currency: 'usd', created: NOW }
      })()) },
    }),
  }
})
const NOW = vi.hoisted(() => Math.floor(Date.now() / 1000))

import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { sendDepositConfirmedFaEmail } from '@/lib/email'
import { POST } from '../stripe-deposit/route'

const db = createServiceClient()
const cleanUp: (() => Promise<void>)[] = []
afterAll(async () => { for (const remove of cleanUp) await remove() })
beforeEach(() => { h.down = false; vi.clearAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {}) })

async function deposit(row: Record<string, unknown> = {}, fee: number | null = 900) {
  const { ids: [id], remove } = await createTestInquiries([{ row: {
    status: 'awaiting_payment', stage_reached: 'offer_sent',
    deposit_amount_cents: 50000, deposit_currency: 'USD', deposit_eur_rate: 1.25, deposit_eur_rate_at: '2026-11-08T10:00:00Z', ...row,
  } }])
  cleanUp.push(remove)
  const session = `cs_test_${id}`
  h.sessions.set(session, { intent: `pi_${id}`, metadata: { payment_type: 'inquiry_deposit', inquiry_id: id }, fee, refunds: [] })
  return { id, session }
}

/** The same event has the same body, so parallel deliveries of it all carry a valid signature. */
function send(type: string, object: { id: string } & Record<string, unknown>, secret = SECRET): Promise<Response> {
  const body = JSON.stringify({ id: `evt_${type}_${object.id}`, object: 'event', type, data: { object } })
  h.signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret })
  return POST(new Request('http://localhost/api/webhooks/stripe-deposit', { method: 'POST', body }))
}
const paid = (session: string) => send('checkout.session.completed', { id: session, payment_status: 'paid', metadata: h.sessions.get(session)!.metadata, payment_link: null, amount_total: 50000, currency: 'usd' })
const refunded = (session: string, type = 'refund.created') => send(type, { id: 're_any', payment_intent: h.sessions.get(session)!.intent })

async function stateOf(id: string) {
  const [inquiry, fees, refunds, events] = await Promise.all([
    db.from('inquiries').select('deposit_paid_at, status').eq('id', id).single(),
    db.from('stripe_fees').select('fee_cents, currency').eq('inquiry_id', id),
    db.from('deposit_refunds').select('amount_cents, taken_back_at').eq('inquiry_id', id),
    db.from('inquiry_events').select('type').eq('inquiry_id', id).like('type', 'payment.%').order('created_at'),
  ])
  return {
    paid: inquiry.data!.deposit_paid_at != null, status: inquiry.data!.status,
    fees: fees.data!.map(f => `${f.fee_cents} ${f.currency}`),
    refunds: refunds.data!.filter(r => r.taken_back_at == null).map(r => r.amount_cents).sort((a, b) => a - b),
    events: events.data!.map(e => e.type),
  }
}

describe('Stripe fee', () => {
  it('RED: the same event twice and five at once: one deposit, one fee, one e-mail', async () => {
    const { id, session } = await deposit()
    const answers = await Promise.all(Array.from({ length: 5 }, () => paid(session)))
    answers.push(await paid(session))
    // None was turned away at the signature; one that came too early may ask to be sent again.
    expect(answers.filter(a => a.status === 400)).toEqual([])
    expect(answers.at(-1)!.status).toBe(200)
    expect(await stateOf(id)).toEqual({ paid: true, status: 'paid', fees: ['900 PLN'], refunds: [], events: ['payment.received'] })
    expect(sendDepositConfirmedFaEmail).toHaveBeenCalledTimes(1)
  })

  it('RED: when the fee cannot be read or saved, the deposit is recorded, and the next delivery saves the fee', async () => {
    const { id, session } = await deposit()
    h.down = true
    expect((await paid(session)).status).toBe(500)
    expect(await stateOf(id)).toMatchObject({ paid: true, status: 'paid', fees: [], events: ['payment.received'] })
    h.down = false
    expect((await paid(session)).status).toBe(200)
    expect(await stateOf(id)).toMatchObject({ fees: ['900 PLN'], events: ['payment.received'] })
    expect(sendDepositConfirmedFaEmail).toHaveBeenCalledTimes(1)
  })

  it('a payment Stripe has not settled yet: recorded, no fee, no retry asked for', async () => {
    const { id, session } = await deposit({}, null)
    expect((await paid(session)).status).toBe(200)
    expect(await stateOf(id)).toMatchObject({ paid: true, fees: [] })
  })

  it('a client without an e-mail or a number of people (FA-A.37): the deposit, the fee and the refund are recorded all the same', async () => {
    const { id, session } = await deposit({ angler_email: null, angler_phone: '+15005550006', party_size: null })
    expect((await paid(session)).status).toBe(200)
    h.sessions.get(session)!.refunds = [{ id: `re_${id}`, amount: 10000, status: 'succeeded' }]
    expect((await refunded(session)).status).toBe(200)
    expect(sendDepositConfirmedFaEmail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ anglerEmail: 'No e-mail yet', partySize: null }))
    const state = await stateOf(id)
    expect([state.paid, state.status, state.fees.length, state.refunds.length]).toEqual([true, 'paid', 1, 1])
  })
})

describe('refunds', () => {
  it('RED: a refund reported six times is one refund; a second partial one adds to it; the phase stays', async () => {
    const { id, session } = await deposit()
    await paid(session)
    h.sessions.get(session)!.refunds = [{ id: `re_1_${id}`, amount: 20000, status: 'succeeded' }]
    const answers = await Promise.all(Array.from({ length: 6 }, () => refunded(session)))
    expect(answers.map(a => a.status)).toEqual(Array(6).fill(200))
    expect((await refunded(session, 'refund.updated')).status).toBe(200)
    expect(await stateOf(id)).toMatchObject({ refunds: [20000], events: ['payment.received', 'payment.refunded'] })
    h.sessions.get(session)!.refunds.push({ id: `re_2_${id}`, amount: 30000, status: 'pending' })
    await refunded(session)
    expect(await stateOf(id)).toMatchObject({ status: 'paid', refunds: [20000, 30000] })
    h.sessions.get(session)!.refunds[1].status = 'failed'
    await refunded(session, 'refund.failed')
    expect(await stateOf(id)).toMatchObject({ refunds: [20000] })
  })

  it('RED: a refund that arrives before its payment is recorded is sent again, and nothing is lost', async () => {
    const { id, session } = await deposit()
    h.sessions.get(session)!.refunds = [{ id: `re_${id}`, amount: 50000, status: 'succeeded' }]
    expect((await refunded(session)).status).toBe(500)
    expect(await stateOf(id)).toMatchObject({ paid: false, refunds: [], events: [] })
    expect((await paid(session)).status).toBe(200)
    expect(await stateOf(id)).toMatchObject({ paid: true, refunds: [50000], events: ['payment.received', 'payment.refunded'] })
  })

  it('RED: a refund of another payment changes nothing: a second payment, one without our metadata, an unknown one', async () => {
    const { id, session } = await deposit()
    await paid(session)
    const before = await stateOf(id)
    const refunds = [{ id: `re_x_${id}`, amount: 50000, status: 'succeeded' }]
    h.sessions.set(`cs_test_second_${id}`, { intent: `pi_second_${id}`, metadata: { payment_type: 'inquiry_deposit', inquiry_id: id }, fee: 700, refunds })
    h.sessions.set(`cs_test_foreign_${id}`, { intent: `pi_foreign_${id}`, metadata: {}, fee: 700, refunds })
    const answers = [
      await refunded(`cs_test_second_${id}`), await refunded(`cs_test_foreign_${id}`),
      await send('refund.created', { id: 're_unknown', payment_intent: 'pi_unknown' }), await send('refund.created', { id: 're_none', payment_intent: null }),
    ]
    expect(answers.map(a => a.status)).toEqual([200, 200, 200, 200])
    expect(await stateOf(id)).toEqual(before)
  })

  it('a refund larger than what is left is refused by the database, kept once for the panel to show, and not asked for again', async () => {
    const { id, session } = await deposit()
    await paid(session)
    h.sessions.get(session)!.refunds = [{ id: `re_big_${id}`, amount: 50001, status: 'succeeded' }]
    for (let i = 0; i < 2; i++) expect((await refunded(session)).status).toBe(200)
    const { refunds, events } = await stateOf(id)
    expect([refunds, [...events].sort()]).toEqual([[], ['payment.received', 'payment.refund_refused']])
  })
})

it('RED: a bad signature writes nothing, for a payment and for a refund', async () => {
  const { id, session } = await deposit()
  h.sessions.get(session)!.refunds = [{ id: `re_${id}`, amount: 100, status: 'succeeded' }]
  const wrong = await send('checkout.session.completed', { id: session, payment_status: 'paid', metadata: h.sessions.get(session)!.metadata }, 'whsec_wrong')
  expect([wrong.status, await wrong.text()]).toEqual([400, 'Invalid signature'])
  expect((await send('refund.created', { id: 're_any', payment_intent: `pi_${id}` }, 'whsec_wrong')).status).toBe(400)
  expect(await stateOf(id)).toEqual({ paid: false, status: 'awaiting_payment', fees: [], refunds: [], events: [] })
})
