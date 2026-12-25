/**
 * FA-A.40 — money. No session (anonymous, angler, guide, staff, even the owner's own login) reads or
 * writes the new tables or calls the new functions; the service key does. The database itself refuses a
 * refund that does not fit the deposit, saves a Stripe refund and a fee once, and writes every refund
 * together with its event.
 */
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createTestInquiries } from './testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'

type Db = SupabaseClient<Database>
const DENIED = '42501'
const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'

const client = (key: string | undefined): Db => createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, key!, { auth: { autoRefreshToken: false, persistSession: false } },
)
const svc = client(process.env.SUPABASE_SERVICE_ROLE_KEY)
const must = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error != null) throw new Error(error.message)
  return data
}

const actor = randomUUID()
const cleanUp: (() => Promise<void>)[] = []
const sessionOf = (id: string) => `cs_test_${id}`

async function paid(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: {
    status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-11-10T10:00:00Z',
    deposit_amount_cents: 50000, deposit_currency: 'USD', deposit_eur_rate: 1.25, deposit_eur_rate_at: '2026-11-08T10:00:00Z', ...row,
  } }])
  cleanUp.push(remove)
  if (row.deposit_paid_at !== null) must(await svc.from('inquiries').update({ deposit_stripe_session_id: sessionOf(ids[0]) }).eq('id', ids[0]))
  return ids[0]
}
const stripeRefund = (id: string, refund: string, cents: number, over: { session?: string; failed?: boolean; at?: string; currency?: string } = {}) =>
  svc.rpc('record_stripe_refund', {
    p_inquiry_id: id, p_stripe_session_id: over.session ?? sessionOf(id), p_stripe_refund_id: refund, p_amount_cents: cents,
    p_currency: over.currency ?? 'usd', p_refunded_at: over.at ?? '2026-12-02T09:00:00Z', p_failed: over.failed ?? false, p_source: 'webhook',
  })
const mark = (id: string, cents: number, on = '2026-12-02') =>
  svc.rpc('mark_refund', { p_inquiry_id: id, p_actor: actor, p_amount_cents: cents, p_refunded_on: on })
const fee = (id: string, transaction: string, session = sessionOf(id)) => svc.rpc('record_payment_fee', {
  p_inquiry_id: id, p_stripe_session_id: session, p_balance_transaction_id: transaction, p_fee_cents: 900, p_currency: 'pln', p_charged_at: '2026-11-10T10:00:00Z',
})
const refundsOf = async (id: string) =>
  must(await svc.from('deposit_refunds').select('amount_cents, stripe_refund_id, taken_back_at').eq('inquiry_id', id).order('created_at')) ?? []
const eventsOf = async (id: string) =>
  must(await svc.from('inquiry_events').select('type, actor_kind, actor_id, source, channel, payload').eq('inquiry_id', id).order('created_at')) ?? []

afterAll(async () => { for (const remove of cleanUp) await remove() })

describe('no session reads or writes money', () => {
  let guide: RoleTestUser
  let angler: RoleTestUser
  let inquiry: string
  beforeAll(async () => {
    [guide, angler] = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('angler')])
    inquiry = await paid({ angler_email: angler.email })
  })
  afterAll(async () => { await Promise.all([guide.remove(), angler.remove()]) })

  it.each<[string, () => { email: string; password: string } | null]>([
    ['an anonymous visitor', () => null],
    ['the angler who paid', () => angler],
    ['a guide', () => guide],
    ['a staff session', () => ({ email: 'staff@seed.test', password: 'seed-staff-password-2026' })],
    ['an admin session', () => ({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })],
  ])('RED: %s is refused every table and every function', async (_who, login) => {
    const c = client(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    const account = login()
    if (account != null) {
      const { error } = await c.auth.signInWithPassword({ email: account.email, password: account.password })
      if (error != null) throw new Error(`sign-in failed for test account: ${error.message}`)
    }
    const tries = await Promise.all([
      c.from('yearly_goals').select('year'),
      c.from('yearly_goals').insert({ year: 2090, updated_by: actor }),
      c.from('daily_rates').select('day'),
      c.from('daily_rates').insert({ day: '2090-01-01', currency: 'PLN', per_eur: 1, published_on: '2090-01-01' }),
      c.from('ad_campaign_countries').select('campaign_name'),
      c.from('ad_campaign_countries').insert({ campaign_name: 'x', country: 'Iceland', set_by: actor }),
      c.from('deposit_refunds').select('id'),
      c.from('deposit_refunds').insert({ inquiry_id: inquiry, amount_cents: 1, currency: 'USD', refunded_on: '2026-12-02', marked_by: actor }),
      c.from('stripe_fees').select('fee_cents'),
      c.from('stripe_fees').insert({ balance_transaction_id: 'txn_x', fee_cents: 1, currency: 'PLN', charged_at: '2026-12-02T00:00:00Z' }),
      c.rpc('mark_refund', { p_inquiry_id: inquiry, p_actor: actor, p_amount_cents: 1, p_refunded_on: '2026-12-02' }),
      c.rpc('take_back_refund', { p_refund_id: randomUUID(), p_actor: actor }),
      c.rpc('record_stripe_refund', { p_inquiry_id: inquiry, p_stripe_session_id: sessionOf(inquiry), p_stripe_refund_id: 're_x', p_amount_cents: 1, p_currency: 'usd', p_refunded_at: '2026-12-02T00:00:00Z', p_failed: false, p_source: 'webhook' }),
      c.rpc('record_payment_fee', { p_inquiry_id: inquiry, p_stripe_session_id: sessionOf(inquiry), p_balance_transaction_id: 'txn_x', p_fee_cents: 1, p_currency: 'pln', p_charged_at: '2026-12-02T00:00:00Z' }),
      c.rpc('add_fixed_fee', { p_name: 'x', p_amount_cents: 1, p_first_month: '2026-12-01' }),
      c.rpc('change_fixed_fee', { p_id: randomUUID(), p_amount_cents: 1 }),
      c.rpc('add_one_off_cost', { p_name: 'x', p_amount_cents: 1, p_spent_on: '2026-12-01' }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(17).fill(DENIED))
    // The tables that were here before have no policy for a session: nothing comes back.
    for (const table of ['fixed_costs', 'manual_cost_entries', 'ad_campaigns'] as const) {
      expect((await c.from(table).select('id')).data ?? []).toEqual([])
    }
    expect(await refundsOf(inquiry)).toEqual([])
    expect(await eventsOf(inquiry)).toEqual([])
  })

  it('RED: the service key cannot change or delete a frozen rate or a saved fee', async () => {
    const tries = await Promise.all([
      svc.from('daily_rates').update({ per_eur: 9 }).eq('currency', 'XXX'),
      svc.from('daily_rates').delete().eq('currency', 'XXX'),
      svc.from('stripe_fees').update({ fee_cents: 9 }).eq('currency', 'XXX'),
      svc.from('stripe_fees').delete().eq('currency', 'XXX'),
      svc.from('deposit_refunds').update({ amount_cents: 9 }).eq('currency', 'EUR'),
      svc.from('deposit_refunds').delete().eq('currency', 'EUR'),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(6).fill(DENIED))
  })
})

describe('refunds', () => {
  it('RED: the same Stripe refund reported twice, also at the same moment, is one refund with one event', async () => {
    const id = await paid()
    const refund = `re_${id}`
    const results = await Promise.all(Array.from({ length: 6 }, () => stripeRefund(id, refund, 20000)))
    expect(results.map(r => must(r)).sort()).toEqual(['recorded', ...Array(5).fill('unchanged')])
    expect(must(await stripeRefund(id, refund, 20000))).toBe('unchanged')
    expect(await refundsOf(id)).toEqual([{ amount_cents: 20000, stripe_refund_id: refund, taken_back_at: null }])
    expect(await eventsOf(id)).toEqual([{
      type: 'payment.refunded', actor_kind: 'system', actor_id: null, source: 'webhook', channel: 'stripe',
      payload: { refund_id: expect.any(String), amount_cents: 20000, currency: 'USD', refunded_on: '2026-12-02', stripe_refund_id: refund },
    }])
  })

  it('RED: more than what is left is refused, whoever asks: by hand, from Stripe, straight into the table, in parallel', async () => {
    const id = await paid()
    must(await mark(id, 30000))
    const codes = [
      (await mark(id, 20001)).error?.code,
      (await stripeRefund(id, `re_${id}`, 20001)).error?.code,
      (await svc.from('deposit_refunds').insert({ inquiry_id: id, amount_cents: 20001, currency: 'USD', refunded_on: '2026-12-02', marked_by: actor })).error?.code,
    ]
    expect(codes).toEqual(['23514', '23514', '23514'])
    const race = await Promise.all([mark(id, 15000), mark(id, 15000), mark(id, 15000)])
    expect(race.filter(r => r.error == null)).toHaveLength(1)
    expect((await refundsOf(id)).map(r => r.amount_cents)).toEqual([30000, 15000])
    expect(await eventsOf(id)).toHaveLength(2)
  })

  it('RED: a refund of another payment changes nothing; without a recorded deposit it is an error to try again', async () => {
    const id = await paid()
    expect(must(await stripeRefund(id, `re_${id}`, 100, { session: 'cs_test_duplicate' }))).toBe('not_this_payment')
    expect(must(await stripeRefund(randomUUID(), `re_${id}`, 100))).toBe('not_this_payment')
    expect(await refundsOf(id)).toEqual([])
    expect(await eventsOf(id)).toEqual([])
    const unpaid = await paid({ status: 'awaiting_payment', stage_reached: 'offer_sent', deposit_paid_at: null })
    expect((await stripeRefund(unpaid, `re_${unpaid}`, 100)).error?.code).toBe('55000')
    expect((await mark(unpaid, 100)).error?.code).toBe('55000')
  })

  it('RED: a refund of nothing, in another currency, before the payment or in the future is refused', async () => {
    const id = await paid()
    expect((await mark(id, 0)).error?.code).toBe('23514')
    expect((await stripeRefund(id, `re_${id}`, 100, { currency: 'nzd' })).error?.code).toBe('23514')
    expect((await mark(id, 100, '2026-11-09')).error?.code).toBe('22008')
    expect((await mark(id, 100, '2099-01-01')).error?.code).toBe('22008')
    expect(await refundsOf(id)).toEqual([])
  })

  it('a refund marked by hand can be taken back once, and then its amount can be refunded again', async () => {
    const id = await paid()
    const refund = must(await mark(id, 50000))!
    must(await svc.rpc('take_back_refund', { p_refund_id: refund, p_actor: actor }))
    expect((await svc.rpc('take_back_refund', { p_refund_id: refund, p_actor: actor })).error?.code).toBe('FA409')
    must(await mark(id, 5000))
    expect((await eventsOf(id)).map(e => [e.type, e.actor_id])).toEqual([
      ['payment.refunded', actor], ['payment.refund_taken_back', actor], ['payment.refunded', actor],
    ])
    must(await stripeRefund(id, `re_${id}`, 100))
    const fromStripe = must(await svc.from('deposit_refunds').select('id').eq('stripe_refund_id', `re_${id}`).single())!
    expect((await svc.rpc('take_back_refund', { p_refund_id: fromStripe.id, p_actor: actor })).error?.code).toBe('55000')
  })

  it('a Stripe refund that failed stops counting, also when the reports come in the wrong order', async () => {
    const id = await paid()
    expect(must(await stripeRefund(id, `re_a_${id}`, 50000))).toBe('recorded')
    expect(must(await stripeRefund(id, `re_a_${id}`, 50000, { failed: true }))).toBe('failed')
    expect(must(await stripeRefund(id, `re_b_${id}`, 50000, { failed: true }))).toBe('failed')
    expect(must(await stripeRefund(id, `re_b_${id}`, 50000))).toBe('unchanged')
    expect((await refundsOf(id)).filter(r => r.taken_back_at == null)).toEqual([])
    expect((await eventsOf(id)).map(e => e.type)).toEqual(['payment.refunded', 'payment.refund_failed', 'payment.refund_failed'])
  })

  it.each([
    ['mark_refund', `select public.mark_refund('$ID', '${actor}', 100, '2026-12-02')`],
    ['record_stripe_refund', `select public.record_stripe_refund('$ID', 'cs_test_$ID', 're_$ID', 100, 'usd', '2026-12-02T09:00:00Z', false, 'webhook')`],
  ])('RED: when the event cannot be written, %s saves no refund', async (_name, call) => {
    const id = await paid()
    const run = spawnSync('psql', [PG_URL, '-X', '-q', '-At'], {
      encoding: 'utf8',
      input: `begin;
        create function pg_temp.broken() returns trigger language plpgsql as $f$ begin raise exception 'event log is broken'; end $f$;
        create trigger fa40_broken before insert on public.inquiry_events for each row
          when (new.inquiry_id = '${id}') execute function pg_temp.broken();
        savepoint before_call;
        ${call.replaceAll('$ID', id)};
        rollback to before_call;
        select count(*) from public.deposit_refunds where inquiry_id = '${id}';
        rollback;`,
    })
    expect(run.stderr).toContain('event log is broken')
    expect(run.stdout.trim()).toBe('0')
  })
})

describe('Stripe fees', () => {
  it('RED: one fee per payment, also when two deliveries save it at the same moment, and none for another payment', async () => {
    const id = await paid()
    const results = await Promise.all(Array.from({ length: 6 }, () => fee(id, `txn_${id}`)))
    expect(results.map(r => must(r)).filter(saved => saved)).toHaveLength(1)
    const other = await paid()
    expect(must(await fee(other, `txn_${other}`, 'cs_test_duplicate'))).toBe(false)
    const rows = must(await svc.from('stripe_fees').select('inquiry_id, fee_cents, currency').in('inquiry_id', [id, other]))
    expect(rows).toEqual([{ inquiry_id: id, fee_cents: 900, currency: 'PLN' }])
    const unpaid = await paid({ status: 'awaiting_payment', stage_reached: 'offer_sent', deposit_paid_at: null })
    expect((await fee(unpaid, `txn_${unpaid}`)).error?.code).toBe('55000')
  })
})

describe('fixed fees', () => {
  const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' }).slice(0, 7) + '-01'
  const before = (() => { const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10) })()
  const feeOf = async (id: string) => must(await svc.from('fixed_costs').select('active, amount_cents, first_month, last_month').eq('id', id).single())
  afterAll(async () => { must(await svc.from('fixed_costs').delete().like('name', 'FA-A.40 %')) })

  it('the old panel adds one and switches it off: it counts from this month to this month', async () => {
    const { id } = must(await svc.from('fixed_costs').insert({ name: 'FA-A.40 old panel', amount_pln: 12.34, billing_cycle: 'monthly', category: 'tools', notes: null }).select('id').single())!
    expect(await feeOf(id)).toEqual({ active: true, amount_cents: 1234, first_month: month, last_month: null })
    must(await svc.from('fixed_costs').update({ active: false }).eq('id', id))
    expect(await feeOf(id)).toMatchObject({ active: false, last_month: month })
  })

  it('a chosen last month stays as chosen', async () => {
    const id = must(await svc.rpc('add_fixed_fee', { p_name: 'FA-A.40 chosen', p_amount_cents: 5000, p_first_month: '2026-06-01' }))!
    must(await svc.from('fixed_costs').update({ active: false, last_month: '2026-08-01' }).eq('id', id))
    expect(await feeOf(id)).toEqual({ active: false, amount_cents: 5000, first_month: '2026-06-01', last_month: '2026-08-01' })
  })

  it('a new amount starts this month and the months before keep the old one', async () => {
    const id = must(await svc.rpc('add_fixed_fee', { p_name: 'FA-A.40 price', p_amount_cents: 10000, p_first_month: '2026-06-01' }))!
    must(await svc.rpc('change_fixed_fee', { p_id: id, p_amount_cents: 12000 }))
    const rows = must(await svc.from('fixed_costs').select('id, active, amount_cents, first_month, last_month').eq('name', 'FA-A.40 price').order('first_month'))
    expect(rows).toEqual([
      { id, active: false, amount_cents: 10000, first_month: '2026-06-01', last_month: before },
      { id: expect.any(String), active: true, amount_cents: 12000, first_month: month, last_month: null },
    ])
    must(await svc.rpc('change_fixed_fee', { p_id: rows![1].id, p_amount_cents: 12500 }))
    expect(await feeOf(rows![1].id)).toMatchObject({ active: true, amount_cents: 12500, first_month: month })
    expect((await svc.rpc('change_fixed_fee', { p_id: id, p_amount_cents: 1 })).error?.code).toBe('FA409')
  })

  it('RED: a day that is not the first of a month, and an end before the start, are refused', async () => {
    expect((await svc.rpc('add_fixed_fee', { p_name: 'FA-A.40 bad', p_amount_cents: 1, p_first_month: '2026-06-02' })).error?.code).toBe('23514')
    const id = must(await svc.rpc('add_fixed_fee', { p_name: 'FA-A.40 order', p_amount_cents: 1, p_first_month: '2026-06-01' }))!
    expect((await svc.from('fixed_costs').update({ active: false, last_month: '2026-04-01' }).eq('id', id)).error?.code).toBe('23514')
    // The month before the first one: a fee that never counted.
    must(await svc.from('fixed_costs').update({ active: false, last_month: '2026-05-01' }).eq('id', id))
  })
})
