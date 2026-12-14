/**
 * FA-S.02 — the SMS channel's DB functions and the take-over action against the real local stack
 * (.env.test, 127.0.0.1 only). requireAdmin is mocked; everything else is real: the functions,
 * their refusals, the messages rows and the inquiry_events they write in the same transaction.
 * Nothing is sent (no Twilio).
 *
 * Self-contained: fixed ids under f5a0…, phones under +1415555019x; swept in beforeAll / afterAll.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

type Db = SupabaseClient<Database>

function svc(): Db {
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
}
function anon(): Db {
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
}

const requireAdmin = vi.fn()
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: () => svc() }))
vi.mock('@/lib/auth/guards', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/auth/guards')>()),
  requireAdmin: () => requireAdmin(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { takeOverCloserThread } from '../closer'
import { UnauthorizedError } from '@/lib/auth/guards'
import { claimCloserTurn, recordCloserTakeover, recordSmsInbound, recordSmsOptOut, recordSmsOutbound, releaseCloserTurn } from '@/lib/closer-sms/store'
import { getCloserEvents, getCloserThreadList, isSmsOptedOut, recordUnmatchedSms } from '@/lib/supabase/queries'

const INQ   = 'f5a00000-0000-4000-8000-000000000001'
const PHONE = '+14155550190'
const STRANGER = '+14155550199'
const PERMISSION_DENIED = '42501'
let ADMIN_ID = ''

async function events() {
  const { data, error } = await svc().from('inquiry_events')
    .select('type, actor_kind, actor_id, source, channel, payload, message_id').eq('inquiry_id', INQ).order('occurred_at')
  if (error != null) throw new Error(error.message)
  return data
}
async function messages() {
  const { data, error } = await svc().from('messages')
    .select('id, channel, direction, counterpart, body, external_id, status, drafted_by').eq('inquiry_id', INQ).order('created_at')
  if (error != null) throw new Error(error.message)
  return data
}

async function sweep() {
  const s = svc()
  await s.from('inquiries').delete().eq('id', INQ)
  await s.from('unmatched_messages').delete().eq('from_identifier', STRANGER)
  // sms_opt_outs is append-only for service_role (no DELETE grant): the test phones are cleaned by
  // the postgres role through a DB reset only, so each test uses an assertion that holds either way.
}

beforeAll(async () => {
  await sweep()
  const { data: users } = await svc().auth.admin.listUsers({ perPage: 1000 })
  ADMIN_ID = users?.users.find(u => u.email === 'admin@seed.test')?.id ?? ''
  if (ADMIN_ID === '') throw new Error('admin@seed.test missing — run supabase db reset')
})
afterAll(sweep)

beforeEach(async () => {
  requireAdmin.mockReset()
  requireAdmin.mockResolvedValue({ userId: ADMIN_ID })
  const s = svc()
  await s.from('inquiries').delete().eq('id', INQ)
  const i = await s.from('inquiries').insert({
    id: INQ, angler_name: 'FA-S.02 Angler', angler_email: 'fas02-angler@seed.test', angler_phone: PHONE,
    status: 'new', trip_country: 'Iceland', party_size: 2, requested_dates: [],
  })
  if (i.error != null) throw new Error(i.error.message)
})

describe('record_closer_sms_outbound', () => {
  it('one messages row (sms, outbound, drafted_by closer) + message.sent + closer.sms_sent, linked by message_id', async () => {
    const id = await recordSmsOutbound(svc(), { inquiryId: INQ, body: 'Hi Anna, FjordAnglers assistant here. Which date?', externalId: 'SMout1' })
    expect(await messages()).toEqual([expect.objectContaining({ id, channel: 'sms', direction: 'outbound', counterpart: 'angler', external_id: 'SMout1', status: 'sent', drafted_by: 'closer' })])
    const ev = await events()
    expect(ev.map(e => e.type)).toEqual(['message.sent', 'closer.sms_sent'])
    expect(ev.every(e => e.message_id === id && e.channel === 'sms' && e.actor_kind === 'agent')).toBe(true)
    expect(ev[1]!.payload).toEqual({ chars: 49 })
    expect(JSON.stringify(ev)).not.toContain('Which date')
  })
  it('red: empty body → refused, nothing written', async () => {
    await expect(recordSmsOutbound(svc(), { inquiryId: INQ, body: '  ', externalId: null })).rejects.toThrow()
    expect(await messages()).toEqual([])
    expect(await events()).toEqual([])
  })
})

describe('record_closer_sms_inbound', () => {
  it('one row + message.received + closer.sms_received; the same Twilio SID again → same id, nothing new', async () => {
    const at = new Date('2026-12-13T23:36:00Z')
    const a = await recordSmsInbound(svc(), { inquiryId: INQ, body: 'May 12', externalId: 'SMin1', occurredAt: at })
    const b = await recordSmsInbound(svc(), { inquiryId: INQ, body: 'May 12', externalId: 'SMin1', occurredAt: at })
    expect(b).toBe(a)
    expect(await messages()).toHaveLength(1)
    expect((await events()).map(e => e.type)).toEqual(['message.received', 'closer.sms_received'])
    expect((await events()).every(e => e.actor_kind === 'angler' && e.source === 'webhook')).toBe(true)
  })
})

describe('record_sms_opt_out', () => {
  it('the phone is opted out; closer.sms_opted_out on the inquiry once; a second STOP adds nothing', async () => {
    await recordSmsOptOut(svc(), { phone: PHONE, keyword: 'STOP', inquiryId: INQ })
    await recordSmsOptOut(svc(), { phone: PHONE, keyword: 'STOP', inquiryId: INQ })
    expect(await isSmsOptedOut(svc(), PHONE)).toBe(true)
    // At most one: on a re-run against the same stack the phone was opted out in an earlier run.
    expect((await events()).filter(e => e.type === 'closer.sms_opted_out').length).toBeLessThanOrEqual(1)
  })
  it('red: not an E.164 number → refused by the CHECK', async () => {
    await expect(recordSmsOptOut(svc(), { phone: '415-555-0190', keyword: 'STOP', inquiryId: null })).rejects.toThrow()
  })
  it('red: an opt-out cannot be deleted or undone by the service role', async () => {
    await recordSmsOptOut(svc(), { phone: PHONE, keyword: 'STOP', inquiryId: null })
    await svc().from('sms_opt_outs').delete().eq('phone', PHONE)
    expect(await isSmsOptedOut(svc(), PHONE)).toBe(true)
  })
  it('red: anon cannot read the opt-out list or call the function', async () => {
    const r = await anon().from('sms_opt_outs').select('phone')
    expect(r.error?.code === PERMISSION_DENIED || (r.data ?? []).length === 0).toBe(true)
    const f = await anon().rpc('record_sms_opt_out', { p_phone: '+14155550191', p_keyword: 'STOP' })
    expect(f.error?.code).toBe(PERMISSION_DENIED)
  })
})

describe('take over', () => {
  it('the action writes closer.human_took_over once (actor admin); the second time is "already"', async () => {
    expect(await takeOverCloserThread(INQ, 'take_over')).toEqual({ success: true, already: false })
    expect(await takeOverCloserThread(INQ, 'stop')).toEqual({ success: true, already: true })
    const ev = (await events()).filter(e => e.type === 'closer.human_took_over')
    expect(ev).toEqual([expect.objectContaining({ actor_kind: 'admin', actor_id: ADMIN_ID, channel: 'sms', payload: { mode: 'take_over' } })])
    expect((await getCloserEvents(svc(), INQ)).map(e => e.type)).toContain('closer.human_took_over')
  })
  it('red: not an admin → UnauthorizedError, nothing written', async () => {
    requireAdmin.mockRejectedValue(new UnauthorizedError('not an admin'))
    await expect(takeOverCloserThread(INQ, 'take_over')).rejects.toBeInstanceOf(UnauthorizedError)
    expect(await events()).toEqual([])
  })
  it('an unknown inquiry → not_found, no event', async () => {
    expect(await recordCloserTakeover(svc(), { inquiryId: 'f5a00000-0000-4000-8000-0000000000ff', adminId: ADMIN_ID, mode: 'stop' })).toBe('not_found')
  })
  it('red: anon cannot call the function', async () => {
    const r = await anon().rpc('record_closer_takeover', { p_inquiry_id: INQ, p_admin_id: ADMIN_ID, p_mode: 'stop' })
    expect(r.error?.code).toBe(PERMISSION_DENIED)
    expect(await events()).toEqual([])
  })
})

describe('reads', () => {
  it('an unknown number is queued in unmatched_messages with source sms', async () => {
    await recordUnmatchedSms(svc(), { from: STRANGER, body: 'Hello?', messageSid: 'SMx' })
    const { data } = await svc().from('unmatched_messages').select('source, content').eq('from_identifier', STRANGER)
    expect(data).toEqual([{ source: 'sms', content: 'Hello?' }])
  })
  it('the thread list shows an inquiry once the bot has an event on it', async () => {
    await takeOverCloserThread(INQ, 'stop')
    const row = (await getCloserThreadList(svc())).find(r => r.inquiryId === INQ)
    expect(row?.events.map(e => e.type)).toEqual(['closer.human_took_over'])
  })
})

describe('claim_closer_turn — one turn at a time per inquiry', () => {
  it('ten concurrent claims → exactly one holder; after release the next claim wins', async () => {
    const got = await Promise.all(Array.from({ length: 10 }, () => claimCloserTurn(svc(), INQ)))
    const holders = got.filter((h): h is string => h != null)
    expect(holders).toHaveLength(1)
    expect(await claimCloserTurn(svc(), INQ)).toBeNull()
    await releaseCloserTurn(svc(), INQ, holders[0]!)
    const next = await claimCloserTurn(svc(), INQ)
    expect(next).not.toBeNull()
    await releaseCloserTurn(svc(), INQ, next!)
  })
  it('a lapsed lease can be claimed again; the old holder cannot free the new one', async () => {
    const old = await claimCloserTurn(svc(), INQ, 1)
    await new Promise(r => setTimeout(r, 1100))
    const fresh = await claimCloserTurn(svc(), INQ)
    expect(fresh).not.toBeNull()
    await releaseCloserTurn(svc(), INQ, old!)                 // no effect
    expect(await claimCloserTurn(svc(), INQ)).toBeNull()
    await releaseCloserTurn(svc(), INQ, fresh!)
  })
  it('red: a ttl out of range is refused', async () => {
    await expect(claimCloserTurn(svc(), INQ, 0)).rejects.toThrow()
    await expect(claimCloserTurn(svc(), INQ, 3600)).rejects.toThrow()
  })
  it('red: anon cannot claim', async () => {
    const r = await anon().rpc('claim_closer_turn', { p_inquiry_id: INQ })
    expect(r.error?.code).toBe(PERMISSION_DENIED)
  })
})
