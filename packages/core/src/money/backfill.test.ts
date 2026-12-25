/** The one-time backfill (FA-A.40) on the real local database: the preview writes nothing, a second run changes nothing. */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type Stripe from 'stripe'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { applyBackfill, planBackfill } from './backfill'

const db = createServiceClient()
const tag = randomUUID()
const NOW = Math.floor(Date.now() / 1000)
let ids: string[]
let remove: () => Promise<void>

const session = (i: number) => `cs_test_${tag}_${i}`
/** Two paid deposits: one with a partial refund, one not settled yet. Any other session in the database is empty. */
const stripe = {
  checkout: { sessions: { retrieve: async (id: string) => {
    const i = [session(0), session(1)].indexOf(id)
    if (i < 0) return { payment_intent: null }
    return { payment_intent: { id: `pi_${id}`, latest_charge: { created: NOW, balance_transaction: i === 0 ? { id: `txn_${id}`, fee: 1234, currency: 'pln' } : null } } }
  } } },
  refunds: { list: ({ payment_intent }: { payment_intent: string }) => (async function* () {
    if (payment_intent === `pi_${session(0)}`) yield { id: `re_${tag}`, amount: 5000, currency: 'eur', created: NOW, status: 'succeeded' }
  })() },
  balanceTransactions: { list: ({ type }: { type: string }) => (async function* () {
    if (type === 'payout') yield { id: `txn_payout_${tag}`, fee: 300, currency: 'pln', created: NOW }
  })() },
} as unknown as Stripe
const rates = async (from: string) => new Map([[from, 4]])

beforeAll(async () => {
  const deposit = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-11-10T10:00:00Z', deposit_amount_cents: 20000, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: '2026-11-08T10:00:00Z' }
  const made = await createTestInquiries([0, 1].map(i => ({ row: { ...deposit, deposit_stripe_session_id: session(i) } })))
  ids = made.ids
  remove = made.remove
  const { error } = await db.from('fixed_costs').insert([
    { name: `on ${tag}`, amount_pln: 10, billing_cycle: 'monthly', category: 'tools', first_month: null, active: true, created_at: '2026-06-05T10:00:00Z', updated_at: '2026-06-05T10:00:00Z' },
    { name: `off ${tag}`, amount_pln: 20, billing_cycle: 'monthly', category: 'tools', first_month: null, active: false, created_at: '2026-06-05T10:00:00Z', updated_at: '2026-08-31T22:30:00Z' },
  ])
  if (error != null) throw new Error(error.message)
})
afterAll(async () => { await remove(); await db.from('fixed_costs').delete().like('name', `%${tag}`) })

/** Everything the backfill may write, of these two deposits and two fees. */
async function state() {
  const [fees, refunds, events, fixed, payouts] = await Promise.all([
    db.from('stripe_fees').select('fee_cents').in('inquiry_id', ids), db.from('deposit_refunds').select('amount_cents').in('inquiry_id', ids),
    db.from('inquiry_events').select('type, source').in('inquiry_id', ids), db.from('fixed_costs').select('name, first_month, last_month').like('name', `%${tag}`).order('name'),
    db.from('stripe_fees').select('fee_cents').eq('balance_transaction_id', `txn_payout_${tag}`),
  ])
  return [fees, refunds, events, fixed, payouts].map(r => r.data)
}

// Walks through every paid deposit in the database, also those of tests running beside it.
it('preview: says what is missing and writes nothing; write saves it; a second write changes nothing', { timeout: 30_000 }, async () => {
  const before = await state()
  const plan = await planBackfill(db, stripe)
  expect(await state()).toEqual(before)
  expect(plan.paymentFees.count).toBeGreaterThanOrEqual(1)
  expect(plan.paymentFees.pending).toBeGreaterThanOrEqual(1)
  expect(plan.refunds).toEqual([expect.objectContaining({ cents: 5000, currency: 'EUR', failed: false })])
  const mine = plan.fixedFees.filter(f => f.name.endsWith(tag))
  // 22:30 UTC on 31 August is September in Warsaw.
  expect(mine.map(f => [f.name, f.firstMonth, f.lastMonth])).toEqual([[`off ${tag}`, '2026-06', '2026-09'], [`on ${tag}`, '2026-06', null]])

  const agreed = mine.map(f => (f.active ? f : { ...f, lastMonth: '2026-08' }))
  const saved = await applyBackfill(db, stripe, rates, plan, agreed)
  expect(saved).toMatchObject({ refunds: 1, refused: 0, payoutFees: 1, fixedFees: 2 })
  const after = await state()
  expect(after).toEqual([
    [{ fee_cents: 1234 }], [{ amount_cents: 5000 }], [{ type: 'payment.refunded', source: 'backfill' }],
    [{ name: `off ${tag}`, first_month: '2026-06-01', last_month: '2026-08-01' }, { name: `on ${tag}`, first_month: '2026-06-01', last_month: null }],
    [{ fee_cents: 300 }],
  ])

  const again = await planBackfill(db, stripe)
  expect([again.refunds, again.payoutFees, again.fixedFees.filter(f => f.name.endsWith(tag))]).toEqual([[], [], []])
  expect(await applyBackfill(db, stripe, rates, plan, agreed)).toMatchObject({ paymentFees: 0, refunds: 0, refused: 0, payoutFees: 0, fixedFees: 0 })
  expect(await state()).toEqual(after)
})
