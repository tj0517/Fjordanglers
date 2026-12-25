/**
 * FA-A.42 — ordering an offer (20261225200000_fa_a42_offer_requests.sql).
 *
 * No session reads or writes any of it: anonymous, the angler whose inquiry it is, the guide assigned to
 * it, staff, an admin. The service key does, through functions: each writes its change and one event
 * together. At most one order is open per client, and only a file uploaded after the order is its offer.
 */
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createServiceClient } from './server'
import { createAnonTestClient } from './testing/anon-client'
import { localPsql } from './testing/guide-facts'
import { createTestInquiries } from './testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'
import { seedSessionClient } from './testing/seed-session'

const DENIED = '42501'
const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'
/** supabase/seed.sql */
const OWNER = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const DUE = '2099-07-01'

const svc = createServiceClient()
const guideId = randomUUID()
function must<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error != null) throw new Error(error.message)
  return data as NonNullable<T>
}

let guide: RoleTestUser
let angler: RoleTestUser
let shared: { id: string; request: string }
const cleanUp: (() => Promise<void>)[] = []

async function make(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row }])
  cleanUp.push(remove)
  return ids[0]
}
const ask = (id: string, over: Partial<Database['public']['Functions']['offer_request_add']['Args']> = {}) =>
  svc.rpc('offer_request_add', { p_inquiry_id: id, p_actor: OWNER, p_assignee: STAFF, p_deadline: DUE, ...over })
const on = (id: string, request: string) => ({ p_inquiry_id: id, p_actor: STAFF, p_request_id: request })
const ready = (id: string, request: string) => svc.rpc('offer_request_ready', on(id, request))
const addFile = async (id: string, expected?: string) => must(await svc.rpc('client_offer_file_add', {
  p_inquiry_id: id, p_actor: STAFF, p_path: `${id}/${randomUUID()}/offer.pdf`, p_name: 'offer.pdf',
  p_mime_type: 'application/pdf', p_size_bytes: 20, p_expected_file_id: expected,
}))
const removeFile = (id: string, file: string) => svc.rpc('client_offer_file_withdraw', { p_inquiry_id: id, p_actor: STAFF, p_file_id: file })
const message = async (id: string, row: { status?: string; counterpart?: string } = {}) => must(await svc.from('messages').insert({
  inquiry_id: id, channel: 'email', direction: 'outbound', counterpart: 'angler', body: 'Here is your offer', status: 'sent', drafted_by: 'admin', ...row,
}).select('id').single()).id
const sentWith = (id: string, messageId: string, file: string) =>
  svc.rpc('offer_request_sent_with', { p_inquiry_id: id, p_actor: OWNER, p_message_id: messageId, p_file_id: file })

const requestsOf = async (id: string) => must(await svc.from('offer_requests').select('*').eq('inquiry_id', id).order('asked_at'))
/** The events of the orders and the files: message events are not ours. */
const eventsOf = async (id: string) => must(await svc.from('inquiry_events')
  .select('type, actor_kind, actor_id, payload').eq('inquiry_id', id).like('type', 'offer.%').order('created_at'))
const typesOf = async (id: string) => (await eventsOf(id)).map(e => e.type)
const stateOf = async (id: string) => ({ requests: await requestsOf(id), events: await eventsOf(id) })

beforeAll(async () => {
  [guide, angler] = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('angler')])
  must(await svc.from('guides').insert({ id: guideId, user_id: guide.id, full_name: 'FA-A.42 Guide', country: 'Iceland', slug: `fa42-${guideId}` }).select('id'))
  const id = await make({ angler_email: angler.email, assigned_guide_id: guideId })
  shared = { id, request: must(await ask(id, { p_wants: 'A week of trout' })) }
})
afterAll(async () => {
  for (const remove of cleanUp) await remove()
  must(await svc.from('guides').delete().eq('id', guideId).select('id'))
  await Promise.all([guide.remove(), angler.remove()])
})

const signIn = async (user: RoleTestUser): Promise<SupabaseClient<Database>> => {
  const client = createAnonTestClient()
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password })
  if (error != null) throw new Error(error.message)
  return client
}
const SESSIONS: [string, () => Promise<SupabaseClient<Database>>][] = [
  ['an anonymous visitor', async () => createAnonTestClient()],
  ['the angler whose inquiry it is', () => signIn(angler)],
  ['the guide assigned to it', () => signIn(guide)],
  ['a staff session', () => seedSessionClient('staff')],
  ['an admin session', () => seedSessionClient('admin')],
]

describe('no session reaches the orders', () => {
  it.each(SESSIONS)('RED: %s is refused every read and write of the table, and every function', async (_who, login) => {
    const c = await login()
    const before = await stateOf(shared.id)
    const its = on(shared.id, shared.request)
    const tries = await Promise.all([
      c.from('offer_requests').select('id').eq('inquiry_id', shared.id),
      c.from('offer_requests').insert({ inquiry_id: shared.id, assignee_id: STAFF, asked_by: OWNER, deadline: DUE }),
      c.from('offer_requests').update({ deadline: '2099-01-01' }).eq('id', shared.request),
      c.from('offer_requests').delete().eq('id', shared.request),
      c.rpc('offer_request_add', { p_inquiry_id: shared.id, p_actor: OWNER, p_assignee: STAFF, p_deadline: DUE }),
      c.rpc('offer_request_deadline', { ...its, p_deadline: '2099-01-01' }),
      c.rpc('offer_request_withdraw', its),
      c.rpc('offer_request_ready', its),
      c.rpc('offer_request_mark_sent', its),
      c.rpc('offer_request_sent_with', { p_inquiry_id: shared.id, p_actor: OWNER, p_message_id: randomUUID(), p_file_id: randomUUID() }),
      c.rpc('offer_request_email_again', its),
      c.rpc('offer_request_email_done', { p_inquiry_id: shared.id, p_request_id: shared.request, p_sent: true }),
      c.rpc('lock_offer_request', { ...its, p_states: ['asked'] }),
      c.rpc('check_offer_deadline', { p_deadline: DUE }),
      c.rpc('client_offer_mark', { p_inquiry_id: shared.id, p_actor: OWNER, p_on: false }),
      c.rpc('client_offer_file_withdraw', { p_inquiry_id: shared.id, p_actor: OWNER, p_file_id: randomUUID() }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(16).fill(DENIED))
    expect(await stateOf(shared.id)).toEqual(before)
  })

  it('row level security is on, and its one policy is for the service role', () => {
    expect(localPsql(`select relrowsecurity from pg_class where oid = 'public.offer_requests'::regclass`).out).toBe('t')
    expect(localPsql(`select roles::text, cmd from pg_policies where tablename = 'offer_requests'`).out).toBe('{service_role}|ALL')
  })

  it('every function has a fixed search_path and no EXECUTE for a browser role', () => {
    expect(localPsql(`select count(*), count(*) filter (where proconfig::text like '%search_path=%'),
        count(*) filter (where has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute')),
        count(*) filter (where has_function_privilege('service_role', oid, 'execute'))
      from pg_proc where pronamespace = 'public'::regnamespace
        and (proname like 'offer\\_request\\_%' or proname in ('lock_offer_request', 'check_offer_deadline', 'client_offer_mark', 'client_offer_file_withdraw'))`).out)
      .toBe('12|12|0|12')
  })
})

describe('one order from asking to sending', () => {
  it('ask → deadline → file → ready → reply with the file: each step is one event', async () => {
    const id = await make()
    const request = must(await ask(id, { p_wants: '  A week of trout ', p_trip_dates: '10–16 Jul 2027', p_anglers: 2, p_budget: ' ' }))
    expect(await requestsOf(id)).toMatchObject([{
      state: 'asked', assignee_id: STAFF, asked_by: OWNER, wants: 'A week of trout', trip_dates: '10–16 Jul 2027', anglers: 2, budget: null,
      deadline: DUE, stale_file_id: null, email_state: 'sending',
    }])
    expect(must(await svc.from('inquiries').select('has_custom_offer').eq('id', id).single()).has_custom_offer).toBe(true)

    expect((await svc.rpc('offer_request_deadline', { ...on(id, request), p_deadline: '2099-07-05' })).error).toBeNull()
    const file = await addFile(id)
    expect((await ready(id, request)).error).toBeNull()
    const reply = await message(id)
    expect(must(await sentWith(id, reply, file))).toBe(true)

    expect(await requestsOf(id)).toMatchObject([{ state: 'sent', deadline: '2099-07-05', ready_by: STAFF, closed_by: OWNER, sent_message_id: reply }])
    expect(await eventsOf(id)).toEqual([
      { type: 'offer.requested', actor_kind: 'admin', actor_id: OWNER, payload: { request_id: request, assignee_id: STAFF, deadline: DUE, marked: true } },
      { type: 'offer.request_deadline_changed', actor_kind: 'admin', actor_id: STAFF, payload: { request_id: request, from: DUE, to: '2099-07-05' } },
      { type: 'offer.file_added', actor_kind: 'admin', actor_id: STAFF, payload: { file_id: file } },
      { type: 'offer.request_ready', actor_kind: 'admin', actor_id: STAFF, payload: { request_id: request, file_id: file } },
      { type: 'offer.request_sent', actor_kind: 'admin', actor_id: OWNER, payload: { request_id: request, by_hand: false, message_id: reply, file_id: file } },
    ])
  })

  it('the client wants changes: a second order, and the file already sent does not count', async () => {
    const id = await make()
    const first = must(await ask(id))
    const old = await addFile(id)
    expect((await ready(id, first)).error).toBeNull()
    expect((await svc.rpc('offer_request_mark_sent', on(id, first))).error).toBeNull()

    const second = must(await ask(id))
    expect((await requestsOf(id)).map(r => [r.state, r.stale_file_id])).toEqual([['sent', null], ['asked', old]])
    expect((await ready(id, second)).error).toMatchObject({ code: '55000', message: 'upload the offer first' })
    expect(must(await sentWith(id, await message(id), old))).toBe(false)
    expect((await requestsOf(id))[1].state).toBe('asked')

    await addFile(id, old)
    expect((await ready(id, second)).error).toBeNull()
  })

  it('withdrawn: closed, the marker and the file stay, and a new order can follow', async () => {
    const id = await make()
    const request = must(await ask(id))
    const file = await addFile(id)
    expect((await svc.rpc('offer_request_withdraw', on(id, request))).error).toBeNull()
    expect(await requestsOf(id)).toMatchObject([{ state: 'withdrawn', closed_by: STAFF }])
    expect(must(await svc.from('client_offer_files').select('id').eq('inquiry_id', id).is('retired_at', null))).toEqual([{ id: file }])
    expect((await ask(id)).error).toBeNull()
    expect(await typesOf(id)).toEqual(['offer.requested', 'offer.file_added', 'offer.request_withdrawn', 'offer.requested'])
  })
})

describe('what the database refuses', () => {
  it('RED: a second open order, one after the other and at the same moment', async () => {
    const id = await make()
    const results = await Promise.all([ask(id), ask(id)])
    expect(results.map(r => r.error?.code ?? 'ok').sort()).toEqual(['FA409', 'ok'])
    expect((await ask(id)).error).toMatchObject({ code: 'FA409', message: 'an offer for this client has already been asked for' })
    expect(await typesOf(id)).toEqual(['offer.requested'])
    const { error } = await svc.from('offer_requests').insert({ inquiry_id: id, assignee_id: STAFF, asked_by: OWNER, deadline: DUE })
    expect(error).toMatchObject({ code: '23505', message: expect.stringContaining('offer_requests_one_open') })
    expect(await requestsOf(id)).toHaveLength(1)
  })

  it('RED: no deadline, a day that has passed, someone outside the team, a lost client, no such client', async () => {
    const id = await make()
    const yesterday = localPsql(`select (now() at time zone 'Europe/Warsaw')::date - 1`).out
    const today = localPsql(`select (now() at time zone 'Europe/Warsaw')::date`).out
    expect(localPsql(`select public.offer_request_add('${id}', '${OWNER}', '${STAFF}', null)`).err).toContain('set a deadline')
    expect((await ask(id, { p_deadline: yesterday })).error).toMatchObject({ code: '22023', message: 'the deadline cannot be in the past' })
    expect((await ask(id, { p_assignee: guide.id })).error).toMatchObject({ code: '22023', message: 'choose a person of the team' })
    expect((await ask(id, { p_assignee: randomUUID() })).error?.code).toBe('22023')
    expect((await ask(id, { p_anglers: 0 })).error?.code).toBe('23514')
    expect((await ask(randomUUID())).error?.code).toBe('P0002')
    for (const status of ['lost', 'cancelled']) expect((await ask(await make({ status }))).error).toMatchObject({ code: '55000', message: `this client is ${status}, no offer can be asked for` })
    expect(await stateOf(id)).toEqual({ requests: [], events: [] })
    expect(must(await svc.from('inquiries').select('has_custom_offer').eq('id', id).single()).has_custom_offer).toBe(false)
    expect((await ask(id, { p_deadline: today })).error).toBeNull()
  })

  it('RED: "Offer ready" without a file; removing the file of a ready offer sends it back', async () => {
    const id = await make()
    const request = must(await ask(id))
    expect((await ready(id, request)).error).toMatchObject({ code: '55000', message: 'upload the offer first' })
    const file = await addFile(id)
    expect((await ready(id, request)).error).toBeNull()
    expect((await ready(id, request)).error?.code).toBe('FA409')
    expect((await removeFile(id, file)).error).toBeNull()
    expect(await requestsOf(id)).toMatchObject([{ state: 'asked', ready_at: null, ready_by: null }])
    expect((await ready(id, request)).error?.code).toBe('55000')
    expect((await eventsOf(id)).slice(1).map(e => [e.type, e.payload])).toEqual([
      ['offer.file_added', { file_id: file }],
      ['offer.request_ready', { request_id: request, file_id: file }],
      ['offer.file_removed', { file_id: file, request_id: request }],
    ])
  })

  it('RED: the marker cannot be turned off while an offer is asked for; after "Withdraw" it can', async () => {
    const id = await make()
    const request = must(await ask(id))
    const off = () => svc.rpc('client_offer_mark', { p_inquiry_id: id, p_actor: OWNER, p_on: false })
    expect((await off()).error).toMatchObject({ code: '55000', message: 'an offer has been asked for, withdraw that first' })
    expect((await svc.rpc('offer_request_withdraw', on(id, request))).error).toBeNull()
    expect((await off()).error).toBeNull()
  })

  it('RED: "Mark as sent" and a deadline change need the right state; an order of another client is refused', async () => {
    const [id, other] = [await make(), await make()]
    const request = must(await ask(id))
    expect((await svc.rpc('offer_request_mark_sent', on(id, request))).error?.code).toBe('FA409')
    expect((await svc.rpc('offer_request_deadline', { ...on(id, request), p_deadline: DUE })).error?.code).toBe('FA409')
    expect((await svc.rpc('offer_request_withdraw', on(other, request))).error?.code).toBe('FA409')
    await addFile(id)
    expect((await ready(id, request)).error).toBeNull()
    expect((await svc.rpc('offer_request_deadline', { ...on(id, request), p_deadline: '2099-08-01' })).error?.code).toBe('FA409')
  })

  it('RED: a reply that failed, one to the guide and a file of another client do not close it', async () => {
    const [id, other] = [await make(), await make()]
    must(await ask(id))
    must(await ask(other))
    const [file, foreign] = [await addFile(id), await addFile(other)]
    expect((await sentWith(id, await message(id, { status: 'failed' }), file)).error?.code).toBe('55000')
    expect((await sentWith(id, await message(id, { counterpart: 'guide' }), file)).error?.code).toBe('55000')
    expect((await sentWith(id, await message(other), file)).error?.code).toBe('55000')
    expect((await sentWith(id, await message(id), foreign)).error?.code).toBe('22023')
    expect((await requestsOf(id))[0].state).toBe('asked')
    // Without an open order a reply with an offer writes nothing here.
    const plain = await make()
    expect((await svc.rpc('client_offer_mark', { p_inquiry_id: plain, p_actor: OWNER, p_on: true })).error).toBeNull()
    expect(must(await sentWith(plain, await message(plain), await addFile(plain)))).toBe(false)
    expect(await typesOf(plain)).toEqual(['offer.custom_set', 'offer.file_added'])
  })
})

describe('the e-mail about the order', () => {
  const done = (id: string, request: string, sent: boolean) => svc.rpc('offer_request_email_done', { p_inquiry_id: id, p_request_id: request, p_sent: sent })
  const again = (id: string, request: string) => svc.rpc('offer_request_email_again', { p_inquiry_id: id, p_actor: OWNER, p_request_id: request })

  it('failed → "Send again" once → sent; never a second order', async () => {
    const id = await make()
    const request = must(await ask(id))
    expect((await again(id, request)).error).toMatchObject({ code: 'FA409', message: 'the e-mail is being sent' })
    expect((await done(id, request, false)).error).toBeNull()
    const clicks = await Promise.all([again(id, request), again(id, request)])
    expect(clicks.map(r => r.error?.code ?? 'ok').sort()).toEqual(['FA409', 'ok'])
    expect((await done(id, request, true)).error).toBeNull()
    // Sent is final: a late "failed" of the first try, and another "Send again", are refused.
    expect((await done(id, request, false)).error?.code).toBe('FA409')
    expect((await again(id, request)).error?.code).toBe('FA409')
    expect(await requestsOf(id)).toMatchObject([{ state: 'asked', email_state: 'sent' }])
    expect((await eventsOf(id)).slice(1)).toEqual([
      { type: 'offer.request_emailed', actor_kind: 'system', actor_id: null, payload: { request_id: request, sent: false } },
      { type: 'offer.request_email_retried', actor_kind: 'admin', actor_id: OWNER, payload: { request_id: request } },
      { type: 'offer.request_emailed', actor_kind: 'system', actor_id: null, payload: { request_id: request, sent: true } },
    ])
  })

  it('a try that said nothing for 2 minutes can be sent again', async () => {
    const id = await make()
    const request = must(await ask(id))
    must(await svc.from('offer_requests').update({ email_started_at: new Date(Date.now() - 121_000).toISOString() }).eq('id', request).select('id'))
    expect((await again(id, request)).error).toBeNull()
  })
})

describe('the event and the change are one transaction', () => {
  it.each<[name: string, call: string, first?: 'made ready' | 'e-mail failed']>([
    ['offer_request_add',          `select public.offer_request_add('$OTHER', '${OWNER}', '${STAFF}', '${DUE}')`],
    ['offer_request_deadline',     `select public.offer_request_deadline('$ID', '${OWNER}', '$REQUEST', '2099-08-01')`],
    ['offer_request_withdraw',     `select public.offer_request_withdraw('$ID', '${OWNER}', '$REQUEST')`],
    ['offer_request_ready',        `select public.offer_request_ready('$ID', '${OWNER}', '$REQUEST')`],
    ['offer_request_sent_with',    `select public.offer_request_sent_with('$ID', '${OWNER}', '$MESSAGE', '$FILE')`],
    ['offer_request_mark_sent',    `select public.offer_request_mark_sent('$ID', '${OWNER}', '$REQUEST')`, 'made ready'],
    ['offer_request_email_again',  `select public.offer_request_email_again('$ID', '${OWNER}', '$REQUEST')`, 'e-mail failed'],
    ['offer_request_email_done',   `select public.offer_request_email_done('$ID', '$REQUEST', true)`],
    ['client_offer_file_withdraw', `select public.client_offer_file_withdraw('$ID', '${OWNER}', '$FILE')`],
  ])('RED: when the event cannot be written, %s changes nothing', async (_name, call, first) => {
    const [id, other] = [await make(), await make()]
    const request = must(await ask(id))
    const file = await addFile(id)
    const messageId = await message(id)
    // Each function is called on an order it would change.
    if (first === 'made ready') must(await ready(id, request).then(r => ({ ...r, data: true })))
    if (first === 'e-mail failed') must(await svc.rpc('offer_request_email_done', { p_inquiry_id: id, p_request_id: request, p_sent: false }).then(r => ({ ...r, data: true })))
    const before = await stateOf(id)
    // The broken event log lives only inside this transaction, which is rolled back.
    const run = spawnSync('psql', [PG_URL, '-X', '-q', '-At'], {
      encoding: 'utf8',
      input: `begin;
        create function pg_temp.broken() returns trigger language plpgsql as $f$ begin raise exception 'event log is broken'; end $f$;
        create trigger fa42_broken before insert on public.inquiry_events for each row
          when (new.inquiry_id in ('${id}', '${other}')) execute function pg_temp.broken();
        savepoint before_call;
        ${call.replace('$ID', id).replace('$OTHER', other).replace('$REQUEST', request).replace('$MESSAGE', messageId).replace('$FILE', file)};
        rollback to before_call;
        select string_agg(state || ' ' || deadline || ' ' || email_state, ',') from public.offer_requests where inquiry_id in ('${id}', '${other}');
        rollback;`,
    })
    expect(run.stderr).toContain('event log is broken')
    expect(run.stdout.trim()).toBe(`${first === 'made ready' ? 'ready' : 'asked'} ${DUE} ${first === 'e-mail failed' ? 'failed' : 'sending'}`)
    expect(await stateOf(id)).toEqual(before)
    expect(await requestsOf(other)).toEqual([])
  })
})
