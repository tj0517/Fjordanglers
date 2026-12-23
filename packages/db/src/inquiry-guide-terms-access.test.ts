/**
 * FA-A.34 — what a guide may be shown about a paid client. No session (anonymous, the angler whose
 * inquiry it is, the guide assigned to it, another guide, staff, an admin) reads or writes `inquiries`,
 * `inquiry_trip_details` or `inquiry_guide_terms`, or calls the write functions. The service key does; each function writes its
 * change and one event together, and the database refuses wrong amounts and lines by itself.
 */
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database, Json } from './database.types'
import { createTestInquiries } from './testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'

type Db = SupabaseClient<Database>
const DENIED = '42501'
const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'

const client = (key: string | undefined): Db => createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, key!, { auth: { autoRefreshToken: false, persistSession: false } },
)
const svc = client(process.env.SUPABASE_SERVICE_ROLE_KEY)
const must = ({ error }: { error: { message: string } | null }) => { if (error != null) throw new Error(error.message) }

const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }
const actor = randomUUID()
const [A, B] = [randomUUID(), randomUUID()]

let guideA: RoleTestUser
let guideB: RoleTestUser
let angler: RoleTestUser
let shared: string
const cleanUp: (() => Promise<void>)[] = []

async function make(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { ...PAID, ...row } }])
  cleanUp.push(remove)
  return ids[0]
}
const inquiryOf = async (id: string) => {
  const { data, error } = await svc.from('inquiries')
    .select('assigned_guide_id, assigned_at, guide_assignment_no, guide_acceptance, guide_decline_reason, guide_responded_at, guide_offer_eta').eq('id', id).single()
  if (error != null) throw new Error(error.message)
  return data
}
const termsOf = async (id: string) => (await svc.from('inquiry_guide_terms').select('*').eq('inquiry_id', id).maybeSingle()).data
const eventsOf = async (id: string) =>
  (await svc.from('inquiry_events').select('type, actor_kind, actor_id, source, payload').eq('inquiry_id', id).order('created_at')).data ?? []
const assign = (id: string, guide: string, no: number) =>
  svc.rpc('assign_guide', { p_inquiry_id: id, p_guide_id: guide, p_actor: actor, p_assignment_no: no })
const amount = (id: string, no: number, cents: number, lines: Json = [], currency = 'EUR') =>
  svc.rpc('set_guide_amount', { p_inquiry_id: id, p_actor: actor, p_assignment_no: no, p_amount_cents: cents, p_currency: currency, p_lines: lines })
const noDates = (id: string) => svc.rpc('allow_no_dates', { p_inquiry_id: id, p_actor: actor })

beforeAll(async () => {
  [guideA, guideB, angler] = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('guide'), createRoleTestUser('angler')])
  must(await svc.from('guides').insert([
    { id: A, user_id: guideA.id, full_name: 'FA-A.34 Guide A', country: 'Iceland', slug: `fa34-${A}` },
    { id: B, user_id: guideB.id, full_name: 'FA-A.34 Guide B', country: 'Iceland', slug: `fa34-${B}` },
  ]))
  shared = await make({ angler_email: angler.email, assigned_guide_id: A, internal_commission_eur: 400 })
  must(await svc.from('inquiry_trip_details').insert({ inquiry_id: shared, confirmed_party_size: 2 }))
})
afterAll(async () => {
  for (const remove of cleanUp) await remove()
  must(await svc.from('guides').delete().in('id', [A, B]))
  await Promise.all([guideA, guideB, angler].map(u => u.remove()))
})

describe('no session reads clients directly', () => {
  it.each<[string, () => { email: string; password: string } | null]>([
    ['an anonymous visitor', () => null],
    ['the angler whose inquiry it is', () => angler],
    ['the guide assigned to it', () => guideA],
    ['another guide', () => guideB],
    ['a staff session', () => ({ email: 'staff@seed.test', password: 'seed-staff-password-2026' })],
    ['an admin session', () => ({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })],
  ])('RED: %s is refused every read, write and call', async (_who, login) => {
    const c = client(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    const account = login()
    if (account != null) {
      const { error } = await c.auth.signInWithPassword({ email: account.email, password: account.password })
      if (error != null) throw new Error(`sign-in failed for test account: ${error.message}`)
    }
    const tries = await Promise.all([
      c.from('inquiries').select('id').eq('id', shared),
      c.from('inquiries').select('*').eq('id', shared),
      c.from('inquiries').update({ guide_offer_eta: 'x' }).eq('id', shared),
      c.from('inquiry_trip_details').select('inquiry_id').eq('inquiry_id', shared),
      c.from('inquiry_trip_details').update({ confirmed_party_size: 9 }).eq('inquiry_id', shared),
      c.from('inquiry_guide_terms').select('inquiry_id'),
      c.from('inquiry_guide_terms').insert({ inquiry_id: shared }),
      c.rpc('assign_guide', { p_inquiry_id: shared, p_guide_id: B, p_actor: actor, p_assignment_no: 0 }),
      c.rpc('allow_no_dates', { p_inquiry_id: shared, p_actor: actor }),
      c.rpc('set_guide_amount', { p_inquiry_id: shared, p_actor: actor, p_assignment_no: 0, p_amount_cents: 1, p_currency: 'EUR', p_lines: [] }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(10).fill(DENIED))
    expect(await termsOf(shared)).toBeNull()
    expect(await eventsOf(shared)).toEqual([])
  })

  it('the service key still reads both tables', async () => {
    const { data } = await svc.from('inquiries').select('id, details:inquiry_trip_details(confirmed_party_size)').eq('id', shared)
    expect(data).toEqual([{ id: shared, details: { confirmed_party_size: 2 } }])
  })
})

describe('assign_guide', () => {
  it('assigns and changes the guide, clears what the previous one answered, one event each', async () => {
    const id = await make()
    must(await assign(id, A, 0))
    must(await svc.from('inquiries').update({
      guide_acceptance: 'declined', guide_decline_reason: 'busy', guide_responded_at: '2026-12-02T10:00:00Z', guide_offer_eta: 'tomorrow',
    }).eq('id', id))
    must(await assign(id, B, 1))
    expect(await inquiryOf(id)).toEqual({
      assigned_guide_id: B, assigned_at: expect.any(String), guide_assignment_no: 2,
      guide_acceptance: null, guide_decline_reason: null, guide_responded_at: null, guide_offer_eta: null,
    })
    const by = { type: 'guide.assigned', actor_kind: 'admin', actor_id: actor, source: 'app' }
    expect(await eventsOf(id)).toEqual([
      { ...by, payload: { guide_id: A, previous_guide_id: null } },
      { ...by, payload: { guide_id: B, previous_guide_id: A } },
    ])
  })

  it('RED: a change seen too late, the same guide, no such guide, an unpaid trip and an old completed one are refused', async () => {
    const id = await make({ assigned_guide_id: A })
    const unpaid = await make({ status: 'offer_presented', stage_reached: 'offer_sent', deposit_paid_at: null })
    const old = await make({ status: 'completed', stage_reached: 'completed' })
    must(await svc.from('inquiry_care').insert({ inquiry_id: old, predates_care: true }))
    const codes = (await Promise.all([
      assign(id, B, 7), assign(id, A, 0), assign(id, randomUUID(), 0), assign(unpaid, A, 0), assign(old, A, 0),
      noDates(unpaid), noDates(old), amount(unpaid, 0, 100), amount(old, 0, 100),
    ])).map(r => r.error?.code)
    expect(codes).toEqual(['FA409', 'FA409', '22023', '55000', '55000', '55000', '55000', '55000', '55000'])
    for (const one of [id, unpaid, old]) expect(await eventsOf(one)).toEqual([])
    expect((await inquiryOf(id)).assigned_guide_id).toBe(A)
  })

  it('the assignment number moves on every real change, by any path, and not when the same guide is asked again', async () => {
    const id = await make({ assigned_guide_id: A })
    const ask = (guide: string) => svc.rpc('create_guide_request', {
      p_inquiry_id: id, p_guide_id: guide, p_channel: 'app', p_token_hash: (randomUUID() + randomUUID()).replaceAll('-', ''), p_admin_id: actor,
    })
    const no = async () => (await inquiryOf(id)).guide_assignment_no
    must(await ask(A))
    expect(await no()).toBe(0)
    const asked = await ask(B)
    must(asked)
    expect(await no()).toBe(1)
    must(await svc.rpc('withdraw_guide_request', { p_request_id: asked.data![0].request_id, p_admin_id: actor }))
    expect(await inquiryOf(id)).toMatchObject({ assigned_guide_id: null, guide_assignment_no: 2 })
    // An older path that writes the column alone.
    must(await svc.from('inquiries').update({ assigned_guide_id: A }).eq('id', id))
    expect(await no()).toBe(3)
    must(await svc.from('inquiries').update({ guide_offer_eta: 'x' }).eq('id', id))
    expect(await no()).toBe(3)
  })
})

describe('allow_no_dates', () => {
  it('records who and when, with one event; dates can still be confirmed after it', async () => {
    const id = await make()
    must(await noDates(id))
    expect((await noDates(id)).error?.code).toBe('FA409')
    expect(await termsOf(id)).toMatchObject({ no_dates_by: actor, no_dates_at: expect.any(String), amount_cents: null, lines: [] })
    must(await svc.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: actor, p_start: '2027-05-06', p_end: '2027-05-09' }))
    expect((await eventsOf(id)).map(e => [e.type, e.payload])).toEqual([
      ['trip.no_dates_allowed', { reason: 'voucher' }],
      ['trip.dates_confirmed', { trip_start: '2027-05-06', trip_end: '2027-05-09' }],
    ])
  })

  it('RED: refused once the dates are confirmed', async () => {
    const id = await make()
    must(await svc.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: actor, p_start: '2027-05-06', p_end: '2027-05-09' }))
    expect((await noDates(id)).error?.code).toBe('FA409')
    expect(await termsOf(id)).toBeNull()
  })
})

describe('set_guide_amount', () => {
  const LINES = [{ name: 'Guiding, 4 days', cents: 160000 }, { name: 'Boat', cents: 40000 }]

  it('an amount without lines passes, and then with lines that add up; one event each', async () => {
    const id = await make({ assigned_guide_id: A })
    must(await amount(id, 0, 200000))
    expect(await termsOf(id)).toMatchObject({ amount_cents: 200000, currency: 'EUR', lines: [], amount_confirmed_by: actor, amount_assignment_no: 0 })
    must(await amount(id, 0, 200000, LINES))
    expect((await termsOf(id))?.lines).toEqual(LINES)
    expect((await eventsOf(id)).map(e => [e.type, e.payload])).toEqual([
      ['guide.amount_set', { guide_id: A, amount_cents: 200000, currency: 'EUR', lines: [] }],
      ['guide.amount_set', { guide_id: A, amount_cents: 200000, currency: 'EUR', lines: LINES }],
    ])
  })

  it.each<[string, number, Json, string?]>([
    ['lines that do not add up', 200000, [{ name: 'Guiding', cents: 190000 }]],
    ['a line without a name', 200000, [{ name: '  ', cents: 200000 }]],
    ['a line with no name field', 200000, [{ cents: 200000 }]],
    ['a line of zero', 200000, [{ name: 'Guiding', cents: 200000 }, { name: 'Boat', cents: 0 }]],
    ['a negative line', 200000, [{ name: 'Guiding', cents: 210000 }, { name: 'Discount', cents: -10000 }]],
    ['a fraction of a cent', 200000, [{ name: 'Guiding', cents: 199999.5 }, { name: 'Boat', cents: 0.5 }]],
    ['an extra field on a line', 200000, [{ name: 'Guiding', cents: 200000, client_price: 1 }]],
    ['lines that are not a list', 200000, { name: 'Guiding', cents: 200000 }],
    ['a line that is not an object', 200000, [200000]],
    ['an amount of zero', 0, []],
    ['an amount below zero', -100, []],
    ['a currency we do not use', 200000, [], 'PLN'],
  ])('RED: the database refuses %s; nothing is written', async (_what, cents, lines, currency) => {
    const id = await make({ assigned_guide_id: A })
    const { error } = await amount(id, 0, cents, lines, currency)
    expect(error?.code).toBe('23514')
    expect(await termsOf(id)).toBeNull()
    expect(await eventsOf(id)).toEqual([])
  })

  it('RED: no guide yet, or the guide changed since the person looked', async () => {
    const id = await make()
    expect((await amount(id, 0, 200000)).error?.code).toBe('55000')
    must(await assign(id, A, 0))
    expect((await amount(id, 0, 200000)).error?.code).toBe('FA409')
    expect(await termsOf(id)).toBeNull()
  })
})

describe('the event and the change are one transaction', () => {
  it.each([
    ['assign_guide', `select public.assign_guide('$ID', '${B}', '${actor}', 0)`],
    ['allow_no_dates', `select public.allow_no_dates('$ID', '${actor}')`],
    ['set_guide_amount', `select public.set_guide_amount('$ID', '${actor}', 0, 5000, 'EUR', '[]')`],
  ])('RED: when the event cannot be written, %s changes nothing', async (_name, call) => {
    const id = await make({ assigned_guide_id: A })
    // The broken event log lives only inside this transaction, which is rolled back. After the refused
    // call, the savepoint shows what would have been left behind by anything that caught the error.
    const run = spawnSync('psql', [PG_URL, '-X', '-q', '-At'], {
      encoding: 'utf8',
      input: `begin;
        create function pg_temp.broken() returns trigger language plpgsql as $f$ begin raise exception 'event log is broken'; end $f$;
        create trigger fa34_broken before insert on public.inquiry_events for each row
          when (new.inquiry_id = '${id}') execute function pg_temp.broken();
        savepoint before_call;
        ${call.replace('$ID', id)};
        rollback to before_call;
        select (select assigned_guide_id = '${A}' and guide_assignment_no = 0 from public.inquiries where id = '${id}'),
               (select count(*) from public.inquiry_guide_terms where inquiry_id = '${id}');
        rollback;`,
    })
    expect(run.stderr).toContain('event log is broken')
    expect(run.stdout.trim()).toBe('t|0')
    expect(await termsOf(id)).toBeNull()
    expect(await eventsOf(id)).toEqual([])
  })
})
