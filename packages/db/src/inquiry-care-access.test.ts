/**
 * FA-A.29 — care after the deposit. `inquiry_care` and its two functions are server-only: no session
 * (anonymous, an angler, a guide, staff, an admin) reads, writes or calls them. The service key does,
 * and each function writes its change and its event together, once, only when the contact is due.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createTestInquiries } from './testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'

type Db = SupabaseClient<Database>
const PERMISSION_DENIED = '42501'

const client = (key: string | undefined): Db => createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, key!, { auth: { autoRefreshToken: false, persistSession: false } },
)
const svc = client(process.env.SUPABASE_SERVICE_ROLE_KEY)
const must = ({ error }: { error: { message: string } | null }) => { if (error != null) throw new Error(error.message) }

/** 'YYYY-MM-DD' in Europe/Warsaw, `days` from today — the clock the functions use. */
function day(days: number): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const careOf = async (id: string) => (await svc.from('inquiry_care').select('*').eq('inquiry_id', id).maybeSingle()).data
const eventsOf = async (id: string) =>
  (await svc.from('inquiry_events').select('type, actor_kind, actor_id, source, payload').eq('inquiry_id', id).order('created_at')).data ?? []

const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }
const actor = randomUUID()

let guide: RoleTestUser
let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
beforeAll(async () => {
  guide = await createRoleTestUser('guide')
  inquiries = await createTestInquiries([
    { row: PAID },                                             // 0: sessions try it
    { row: PAID },                                             // 1: dates + 30 days
    { row: PAID },                                             // 2: not due yet
    { row: { status: 'offer_presented' } },                   // 3: not paid
    { row: { status: 'completed', stage_reached: 'completed' } }, // 4: completed, predates care
    { row: PAID },                                             // 5: undo refused
  ])
})
afterAll(async () => {
  await inquiries.remove()
  await guide.remove()
})

describe('inquiry_care access', () => {
  it.each<[string, () => { email: string; password: string } | null]>([
    ['an anonymous visitor', () => null],
    ['an angler', () => ({ email: 'angler@seed.test', password: 'seed-angler-password-2026' })],
    ['a guide', () => guide],
    ['a staff session', () => ({ email: 'staff@seed.test', password: 'seed-staff-password-2026' })],
    ['an admin session', () => ({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })],
  ])('RED: %s is refused every read, write and call, and nothing is written', async (_who, login) => {
    const c = client(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    const account = login()
    let me: string = actor
    if (account != null) {
      const { data, error } = await c.auth.signInWithPassword({ email: account.email, password: account.password })
      if (error != null) throw new Error(`sign-in failed for test account: ${error.message}`)
      me = data.user.id
    }
    const id = inquiries.ids[0]
    const tries = await Promise.all([
      c.from('inquiry_care').select('inquiry_id'),
      c.from('inquiry_care').insert({ inquiry_id: id, cared_at: new Date().toISOString(), cared_by: me }),
      c.from('inquiry_care').update({ cared_at: new Date().toISOString(), cared_by: me }).eq('inquiry_id', id),
      c.from('inquiry_care').delete().eq('inquiry_id', id),
      c.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: me, p_start: day(40), p_end: day(45) }),
      c.rpc('care_mark_done', { p_inquiry_id: id, p_actor: me, p_contact: 'cared' }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(6).fill(PERMISSION_DENIED))
    expect(await careOf(id)).toBeNull()
    expect(await eventsOf(id)).toEqual([])
  })
})

describe('care_confirm_dates and care_mark_done (service key)', () => {
  it('confirms the dates once; a trip starting in 30 days has its 30-day contact due; each change has its event', async () => {
    const id = inquiries.ids[1]
    must(await svc.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: actor, p_start: day(30), p_end: day(36) }))
    const again = await svc.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: actor, p_start: day(50), p_end: day(56) })
    expect(again.error?.code).toBe('FA409')

    must(await svc.rpc('care_mark_done', { p_inquiry_id: id, p_actor: actor, p_contact: 'before_30' }))
    const twice = await svc.rpc('care_mark_done', { p_inquiry_id: id, p_actor: actor, p_contact: 'before_30' })
    expect(twice.error?.code).toBe('FA409')

    expect(await careOf(id)).toMatchObject({
      trip_start: day(30), trip_end: day(36), dates_confirmed_by: actor, before_30_by: actor,
      cared_at: null, before_7_at: null, after_trip_at: null,
    })
    expect(await eventsOf(id)).toEqual([
      { type: 'trip.dates_confirmed', actor_kind: 'admin', actor_id: actor, source: 'app', payload: { trip_start: day(30), trip_end: day(36) } },
      { type: 'trip.care_contact_done', actor_kind: 'admin', actor_id: actor, source: 'app', payload: { contact: 'before_30' } },
    ])
  })

  it('RED: a contact that is not due, or a date contact before the dates are confirmed, is refused and nothing is written', async () => {
    const id = inquiries.ids[2]
    const undated = await svc.rpc('care_mark_done', { p_inquiry_id: id, p_actor: actor, p_contact: 'before_30' })
    expect(undated.error?.code).toBe('55000')
    must(await svc.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: actor, p_start: day(31), p_end: day(33) }))
    const tries = await Promise.all((['before_30', 'before_7', 'after_trip'] as const).map(contact =>
      svc.rpc('care_mark_done', { p_inquiry_id: id, p_actor: actor, p_contact: contact })))
    expect(tries.map(t => t.error?.code)).toEqual(['55000', '55000', '55000'])
    expect(await careOf(id)).toMatchObject({ before_30_at: null, before_7_at: null, after_trip_at: null })
    expect((await eventsOf(id)).map(e => e.type)).toEqual(['trip.dates_confirmed'])
  })

  it('RED: dates in the wrong order, a trip not paid, and a trip Completed before the feature are refused', async () => {
    const [, , , notPaid, old] = inquiries.ids
    const backwards = await svc.rpc('care_confirm_dates', { p_inquiry_id: inquiries.ids[5], p_actor: actor, p_start: day(10), p_end: day(9) })
    expect(backwards.error?.code).toBe('22023')
    const noActor = await svc.rpc('care_mark_done', { p_inquiry_id: inquiries.ids[5], p_actor: null as unknown as string, p_contact: 'cared' })
    expect(noActor.error?.code).toBe('22023')

    expect((await svc.rpc('care_confirm_dates', { p_inquiry_id: notPaid, p_actor: actor, p_start: day(10), p_end: day(12) })).error?.code).toBe('55000')
    expect((await svc.rpc('care_mark_done', { p_inquiry_id: notPaid, p_actor: actor, p_contact: 'cared' })).error?.code).toBe('55000')

    must(await svc.from('inquiry_care').insert({ inquiry_id: old, predates_care: true }))
    expect((await svc.rpc('care_mark_done', { p_inquiry_id: old, p_actor: actor, p_contact: 'cared' })).error?.code).toBe('55000')
    expect((await svc.rpc('care_confirm_dates', { p_inquiry_id: old, p_actor: actor, p_start: day(-9), p_end: day(-5) })).error?.code).toBe('55000')
    expect(await eventsOf(notPaid)).toEqual([])
    expect(await eventsOf(old)).toEqual([])
  })

  it('RED: a tick cannot be undone, and confirmed dates cannot be changed around care_change_dates(), not even with the service key', async () => {
    const id = inquiries.ids[5]
    must(await svc.rpc('care_mark_done', { p_inquiry_id: id, p_actor: actor, p_contact: 'cared' }))
    must(await svc.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: actor, p_start: day(60), p_end: day(62) }))
    const tries = await Promise.all([
      svc.from('inquiry_care').update({ cared_at: null, cared_by: null }).eq('inquiry_id', id),
      svc.from('inquiry_care').update({ trip_start: day(61) }).eq('inquiry_id', id),
      svc.from('inquiry_care').update({ predates_care: true }).eq('inquiry_id', id),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(['55000', '55000', '55000'])
    expect(await careOf(id)).toMatchObject({ cared_by: actor, trip_start: day(60), predates_care: false })
  })

  it('a trip Completed by hand after the feature, without dates, can still get them and its after-trip contact', async () => {
    const [done] = (await createTestInquiries([{ row: { status: 'completed', stage_reached: 'completed' } }])).ids
    must(await svc.rpc('care_confirm_dates', { p_inquiry_id: done, p_actor: actor, p_start: day(-9), p_end: day(-5) }))
    must(await svc.rpc('care_mark_done', { p_inquiry_id: done, p_actor: actor, p_contact: 'after_trip' }))
    expect((await eventsOf(done)).map(e => e.type)).toEqual(['trip.dates_confirmed', 'trip.care_contact_done'])
    must(await svc.from('inquiries').delete().eq('id', done))
  })

  it('RED: a date contact without confirmed dates is refused by the table itself', async () => {
    const id = inquiries.ids[3]
    const { error } = await svc.from('inquiry_care').insert({ inquiry_id: id, before_7_at: new Date().toISOString(), before_7_by: actor })
    expect(error?.code).toBe('23514')
  })
})
