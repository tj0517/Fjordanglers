/**
 * FA-A.38 — client handling on the card (20261226100000_fa_a38_client_handling.sql): copies of mails sent
 * from the mailbox, changing confirmed dates, trip problems, the message after the trip, deleting an inquiry.
 *
 * No session reads, writes or calls any of it: anonymous, the angler whose inquiry it is, the guide assigned
 * to it, staff, an admin. The service key does, through functions, each writing its change and its event
 * together. Everyone here is invented.
 */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createServiceClient } from './server'
import { createAnonTestClient } from './testing/anon-client'
import { localPsql, sql } from './testing/guide-facts'
import { createTestInquiries } from './testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'
import { seedSessionClient } from './testing/seed-session'

type Args<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args']

const DENIED = '42501'
const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'
/** supabase/seed.sql */
const OWNER = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const hash = () => createHash('sha256').update(randomUUID()).digest('hex')
const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }

const svc = createServiceClient()
function must<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error != null) throw new Error(error.message)
  return data as NonNullable<T>
}
/** 'YYYY-MM-DD' in Europe/Warsaw, `days` from today — the clock the functions use. */
function day(days: number): string {
  const d = new Date(`${new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

let guide: RoleTestUser
let angler: RoleTestUser
const guideId = randomUUID()
const cleanUp: (() => Promise<void>)[] = []

async function make(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row }])
  cleanUp.push(remove)
  return ids[0]
}
const statusOf = async (id: string) => must(await svc.from('inquiries').select('status').eq('id', id).single()).status
const careOf = async (id: string) => must(await svc.from('inquiry_care').select('*').eq('inquiry_id', id).single())
const eventsOf = async (id: string) => must(await svc.from('inquiry_events')
  .select('type, actor_kind, actor_id, from_status, to_status, message_id, payload').eq('inquiry_id', id).order('occurred_at').order('created_at'))
const typesOf = async (id: string) => (await eventsOf(id)).map(e => e.type)
const mail = (id: string, over: Partial<Args<'record_email'>> = {}) => svc.rpc('record_email', {
  p_inquiry_id: id, p_direction: 'outbound', p_counterpart: 'angler', p_body: 'Hello from the mailbox', p_external_id: randomUUID(), ...over,
})
const changeDates = (id: string, from: [number, number], to: [number, number], actor = STAFF) => svc.rpc('care_change_dates', {
  p_inquiry_id: id, p_actor: actor, p_from_start: day(from[0]), p_from_end: day(from[1]), p_start: day(to[0]), p_end: day(to[1]),
})
const withDates = async (start: number, end: number, row: Record<string, unknown> = PAID) => {
  const id = await make(row)
  must({ data: true, error: (await svc.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: OWNER, p_start: day(start), p_end: day(end) })).error })
  return id
}

beforeAll(async () => {
  [guide, angler] = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('angler')])
  must(await svc.from('guides').insert({ id: guideId, user_id: guide.id, full_name: 'FA-A.38 Guide', country: 'Iceland', slug: `fa38-${guideId}` }).select('id'))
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
  ['the guide of the trip', () => signIn(guide)],
  ['a staff session', () => seedSessionClient('staff')],
  ['an admin session', () => seedSessionClient('admin')],
]

describe('no session reaches any of it', () => {
  let id: string
  let incident: string
  beforeAll(async () => {
    id = await withDates(40, 45, { ...PAID, angler_email: angler.email, assigned_guide_id: guideId })
    incident = must(await svc.rpc('incident_open', { p_inquiry_id: id, p_actor: STAFF, p_what: 'The boat broke' }))
  })

  it.each(SESSIONS)('RED: %s is refused every read, write and call, and nothing changes', async (_who, login) => {
    const c = await login()
    const state = async () => ({ events: await eventsOf(id), care: await careOf(id), incidents: must(await svc.from('trip_incidents').select('*').eq('inquiry_id', id)) })
    const before = await state()
    const tries = await Promise.all([
      c.from('trip_incidents').select('id').eq('inquiry_id', id),
      c.from('trip_incidents').insert({ inquiry_id: id, what: 'x', opened_by: STAFF }),
      c.from('trip_incidents').update({ what: 'x' }).eq('id', incident),
      c.from('trip_incidents').delete().eq('id', incident),
      c.rpc('record_email', { p_inquiry_id: id, p_direction: 'outbound', p_counterpart: 'angler', p_body: 'x', p_external_id: 'x' }),
      c.rpc('guide_mail_candidates', { p_emails: [guide.email] }),
      c.rpc('care_change_dates', { p_inquiry_id: id, p_actor: OWNER, p_from_start: day(40), p_from_end: day(45), p_start: day(50), p_end: day(55) }),
      c.rpc('incident_open', { p_inquiry_id: id, p_actor: OWNER, p_what: 'x' }),
      c.rpc('incident_resolve', { p_inquiry_id: id, p_actor: OWNER, p_incident_id: incident, p_outcome: 'x' }),
      c.rpc('after_trip_message_sent', { p_inquiry_id: id, p_actor: OWNER, p_message_id: randomUUID(), p_with_link: true }),
      c.rpc('same_person_name', { p_a: 'a', p_b: 'a' }),
      c.rpc('inquiry_delete_check', { p_inquiry_id: id }),
      c.rpc('inquiry_delete', { p_inquiry_id: id, p_actor: OWNER, p_name: 'Test Client' }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(13).fill(DENIED))
    expect(await state()).toEqual(before)
  })

  it('row level security is on, its one policy is for the service role, and every function is closed', () => {
    expect(sql(`select relrowsecurity from pg_class where oid = 'public.trip_incidents'::regclass`)).toBe('t')
    expect(sql(`select roles::text, cmd from pg_policies where tablename = 'trip_incidents'`)).toBe('{service_role}|ALL')
    expect(sql(`select count(*), count(*) filter (where proconfig::text like '%search_path=%'),
        count(*) filter (where has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute')),
        count(*) filter (where has_function_privilege('service_role', oid, 'execute'))
      from pg_proc where pronamespace = 'public'::regnamespace and proname in ('record_email', 'guide_mail_candidates', 'inquiry_care_set_once',
        'care_change_dates', 'incident_open', 'incident_resolve', 'after_trip_message_sent', 'same_person_name', 'inquiry_delete_check', 'inquiry_delete')`))
      .toBe('10|10|0|10')
  })
})

describe('record_email', () => {
  it('a mail to the client: one message sent by us with the date it was sent, one event, once', async () => {
    const id = await make({ last_contact_at: '2026-01-01T00:00:00Z' })
    const same = { p_external_id: randomUUID(), p_message_id: `<${randomUUID()}@mail.test>`, p_sent_at: '2026-12-20T08:15:00Z', p_subject: 'Your trip' }
    const first = must(await mail(id, same))
    expect((await mail(id, same)).data).toBeNull()                                       // the webhook again
    expect((await mail(id, { ...same, p_external_id: randomUUID() })).data).toBeNull()   // a second copy of the same mail
    const rows = must(await svc.from('messages').select('id, direction, counterpart, status, drafted_by, occurred_at, subject').eq('inquiry_id', id))
    expect(rows).toEqual([{ id: first, direction: 'outbound', counterpart: 'angler', status: 'sent', drafted_by: 'admin', occurred_at: '2026-12-20T08:15:00+00:00', subject: 'Your trip' }])
    expect(await eventsOf(id)).toMatchObject([{ type: 'message.sent', actor_kind: 'admin', message_id: first, payload: { drafted_by: 'admin' } }])
    expect(must(await svc.from('inquiries').select('last_contact_at').eq('id', id).single()).last_contact_at).toBe('2026-01-01T00:00:00+00:00')
  })

  it('a mail to a guide names the guide; the first one is also the first contact; a date ahead becomes now', async () => {
    const id = await make()
    const to = { p_counterpart: 'guide', p_counterpart_id: guideId }
    must(await mail(id, { ...to, p_sent_at: '2099-01-01T00:00:00Z' }))
    must(await mail(id, to))
    const rows = must(await svc.from('messages').select('counterpart, counterpart_id, occurred_at').eq('inquiry_id', id))
    expect(rows).toMatchObject(Array(2).fill({ counterpart: 'guide', counterpart_id: guideId }))
    expect(rows.every(r => Date.parse(r.occurred_at) < Date.now() + 60_000)).toBe(true)
    expect((await typesOf(id)).sort()).toEqual(['guide.contacted', 'message.sent', 'message.sent'])
  })

  it('RED: no provider id, or no such inquiry — nothing is stored', async () => {
    const id = await make()
    expect((await mail(id, { p_external_id: ' ' })).error?.code).toBe('22023')
    expect((await mail(randomUUID())).error?.code).toBe('P0002')
    expect(await eventsOf(id)).toEqual([])
  })
})

describe('guide_mail_candidates', () => {
  it('finds the guide by the address of the account, and the open clients: assigned, asked, written about', async () => {
    const assigned = await make({ assigned_guide_id: guideId })
    const asked = await make()
    const written = await make()
    const lost = await make({ assigned_guide_id: guideId, status: 'lost' })
    must(await svc.from('guide_requests').insert({ inquiry_id: asked, guide_id: guideId, token_hash: hash(), token_expires_at: '2099-01-01T00:00:00Z', channel: 'app', created_by: OWNER }).select('id'))
    must(await mail(written, { p_counterpart: 'guide', p_counterpart_id: guideId }))
    const found = must(await svc.rpc('guide_mail_candidates', { p_emails: [` ${guide.email.toUpperCase()} `] }))
    expect(new Set(found.map(f => f.guide_id))).toEqual(new Set([guideId]))
    const inquiries = found.map(f => f.inquiry_id)
    expect(inquiries).toEqual(expect.arrayContaining([assigned, asked, written]))
    expect(inquiries).not.toContain(lost)
  })

  it('RED: an address that is nobody\'s, or a pattern, finds nothing', async () => {
    expect(must(await svc.rpc('guide_mail_candidates', { p_emails: ['nobody@guide.test', '%', guide.email.replace('role', '____'), ''] }))).toEqual([])
  })
})

describe('care_change_dates', () => {
  it('new dates, the old ones in the event, ticks stay', async () => {
    const id = await withDates(20, 25)
    must({ data: true, error: (await svc.rpc('care_mark_done', { p_inquiry_id: id, p_actor: OWNER, p_contact: 'before_30' })).error })
    const before = await careOf(id)
    expect(must(await changeDates(id, [20, 25], [60, 66]))).toBe(false)
    const after = await careOf(id)
    expect(after).toMatchObject({ trip_start: day(60), trip_end: day(66), dates_confirmed_by: STAFF, before_30_at: before.before_30_at, before_30_by: OWNER })
    expect((await eventsOf(id)).at(-1)).toMatchObject({
      type: 'trip.dates_changed', actor_kind: 'admin', actor_id: STAFF,
      payload: { from_start: day(20), from_end: day(25), trip_start: day(60), trip_end: day(66) },
    })
  })

  it('a Completed trip with an end still ahead is Paid again, with its step; with an end in the past it stays Completed', async () => {
    const done = { ...PAID, status: 'completed', stage_reached: 'completed' }
    const ahead = await withDates(-9, -5, done)
    expect(must(await changeDates(ahead, [-9, -5], [-1, 0]))).toBe(true)
    expect(await statusOf(ahead)).toBe('paid')
    expect((await eventsOf(ahead)).slice(-2)).toMatchObject([
      { type: 'trip.dates_changed' },
      { type: 'status.changed', from_status: 'completed', to_status: 'paid', actor_kind: 'admin', actor_id: STAFF },
    ])
    const past = await withDates(-9, -5, done)
    expect(must(await changeDates(past, [-9, -5], [-8, -1]))).toBe(false)
    expect(await statusOf(past)).toBe('completed')
    expect((await typesOf(past)).at(-1)).toBe('trip.dates_changed')
  })

  it('RED: dates someone else changed, the same dates, a wrong order, no person — refused, nothing changes', async () => {
    const id = await withDates(20, 25)
    const before = { care: await careOf(id), events: await eventsOf(id) }
    expect((await changeDates(id, [19, 25], [60, 66])).error?.code).toBe('FA409')
    expect((await changeDates(id, [20, 25], [20, 25])).error?.code).toBe('22023')
    expect((await changeDates(id, [20, 25], [66, 60])).error?.code).toBe('22023')
    expect((await changeDates(id, [20, 25], [60, 66], null as unknown as string)).error?.code).toBe('22023')
    expect({ care: await careOf(id), events: await eventsOf(id) }).toEqual(before)
  })

  it('RED: a trip not paid, without confirmed dates, or Completed before the care feature', async () => {
    expect((await changeDates(await make({ status: 'offer_presented' }), [1, 2], [3, 4])).error?.code).toBe('55000')
    expect((await changeDates(await make(PAID), [1, 2], [3, 4])).error?.code).toBe('55000')
    const old = await make({ ...PAID, status: 'completed' })
    must(await svc.from('inquiry_care').insert({ inquiry_id: old, predates_care: true }).select('inquiry_id'))
    expect((await changeDates(old, [1, 2], [3, 4])).error?.code).toBe('55000')
  })

  it('RED: around the function the dates cannot change, also when another trip is being changed, and never to nothing', async () => {
    const id = await withDates(20, 25)
    expect((await svc.from('inquiry_care').update({ trip_start: day(21) }).eq('inquiry_id', id)).error?.code).toBe('55000')
    const inTransaction = (setting: string, set: string) =>
      localPsql(`begin; select set_config('fa.changing_trip_dates', '${setting}', true); update public.inquiry_care set ${set} where inquiry_id = '${id}'; commit;`)
    expect(inTransaction(randomUUID(), `trip_start = '${day(21)}'`).err).toContain('55000')
    expect(inTransaction(id, 'trip_start = null, trip_end = null, dates_confirmed_at = null, dates_confirmed_by = null').err).toContain('55000')
    // The permission ends with the function, inside the same transaction too.
    expect(localPsql(`begin; select public.care_change_dates('${id}', '${STAFF}', '${day(20)}', '${day(25)}', '${day(30)}', '${day(35)}');
      update public.inquiry_care set trip_start = '${day(31)}' where inquiry_id = '${id}'; commit;`).err).toContain('55000')
    expect(await careOf(id)).toMatchObject({ trip_start: day(20), trip_end: day(25) })
  })
})

describe('trip problems', () => {
  it('opened and resolved once, each with its event, under the guide of the trip; events carry no text', async () => {
    const id = await make({ ...PAID, assigned_guide_id: guideId })
    const incident = must(await svc.rpc('incident_open', { p_inquiry_id: id, p_actor: STAFF, p_what: ' The boat broke ' }))
    const resolve = () => svc.rpc('incident_resolve', { p_inquiry_id: id, p_actor: OWNER, p_incident_id: incident, p_outcome: 'Another boat came' })
    expect((await resolve()).error).toBeNull()
    expect((await resolve()).error?.code).toBe('FA409')
    expect(must(await svc.from('trip_incidents').select('*').eq('id', incident).single())).toMatchObject({
      what: 'The boat broke', guide_id: guideId, opened_by: STAFF, outcome: 'Another boat came', resolved_by: OWNER,
    })
    expect(await eventsOf(id)).toMatchObject([
      { type: 'incident.opened', actor_id: STAFF, payload: { incident_id: incident, guide_id: guideId } },
      { type: 'incident.resolved', actor_id: OWNER, payload: { incident_id: incident, guide_id: guideId } },
    ])
    expect(JSON.stringify(await eventsOf(id))).not.toContain('boat')
  })

  it('RED: not a trip, an empty text, another inquiry\'s problem', async () => {
    const id = await make(PAID)
    const open = (inquiry: string, what: string) => svc.rpc('incident_open', { p_inquiry_id: inquiry, p_actor: STAFF, p_what: what })
    expect((await open(await make(), 'x')).error?.code).toBe('55000')
    expect((await open(id, '  ')).error?.code).toBe('23514')
    const incident = must(await open(id, 'x'))
    const resolve = (inquiry: string, outcome: string) => svc.rpc('incident_resolve', { p_inquiry_id: inquiry, p_actor: STAFF, p_incident_id: incident, p_outcome: outcome })
    expect((await resolve(await make(PAID), 'x')).error?.code).toBe('P0002')
    expect((await resolve(id, ' ')).error?.code).toBe('22023')
    expect(await typesOf(id)).toEqual(['incident.opened'])
  })
})

describe('after_trip_message_sent', () => {
  const sent = (id: string, message: string, link: boolean) =>
    svc.rpc('after_trip_message_sent', { p_inquiry_id: id, p_actor: STAFF, p_message_id: message, p_with_link: link })

  it('with the link: the contact is ticked and the link recorded, once; without it: only ticked', async () => {
    const id = await withDates(-9, -5)
    const message = must(await mail(id))
    expect(must(await sent(id, message, true))).toBe(true)
    expect((await sent(id, message, true)).data).toBe(false)
    expect(await careOf(id)).toMatchObject({ after_trip_by: STAFF })
    expect((await typesOf(id)).sort()).toEqual(['message.sent', 'review.link_sent', 'trip.care_contact_done', 'trip.dates_confirmed'])

    const bare = await withDates(-9, -5)
    expect(must(await sent(bare, must(await mail(bare)), false))).toBe(true)
    expect(await typesOf(bare)).not.toContain('review.link_sent')
  })

  it('RED: a message that did not go out, or went to the guide, ticks nothing', async () => {
    const id = await withDates(-9, -5)
    const draft = must(await svc.from('messages').insert({ inquiry_id: id, channel: 'email', direction: 'outbound', counterpart: 'angler', body: 'x', status: 'draft' }).select('id').single()).id
    const toGuide = must(await mail(id, { p_counterpart: 'guide', p_counterpart_id: guideId }))
    for (const message of [draft, toGuide, randomUUID()]) expect((await sent(id, message, true)).error?.code).toBe('55000')
    expect((await careOf(id)).after_trip_at).toBeNull()
    expect(await typesOf(id)).not.toContain('review.link_sent')
  })
})

// ─── Deleting ────────────────────────────────────────────────────────────────

const del = (id: string, over: Partial<Args<'inquiry_delete'>> = {}) =>
  svc.rpc('inquiry_delete', { p_inquiry_id: id, p_actor: OWNER, p_name: 'Test Client', ...over })
const exists = async (id: string) => must(await svc.from('inquiries').select('id').eq('id', id)).length === 1
const vector = `[${Array(1024).fill(0.1).join(',')}]`

/** An imported conversation with a search entry per message, from the export `importId`. */
async function archived(importId: string, inquiryId: string | null, title: string, authors: string[], group = false) {
  const conversation = must(await svc.from('archive_conversations').insert({
    channel: 'whatsapp', match_key: randomUUID(), title, is_group: group,
    inquiry_id: inquiryId, matched_by: inquiryId == null ? null : 'manual', participants: [...new Set(authors)], message_count: authors.length,
  }).select('id').single()).id
  must(await svc.from('archive_import_conversations').insert({ import_id: importId, conversation_id: conversation }).select('import_id'))
  const messages = must(await svc.from('archive_messages').insert(authors.map((author, i) => ({
    conversation_id: conversation, import_id: importId, author, body: `Written by ${author}`, dedup_key: randomUUID(), occurred_at: `2026-0${i + 1}-01T10:00:00Z`,
  }))).select('id, author, body'))
  must(await svc.from('archive_chunks').insert(messages.map(m => ({
    conversation_id: conversation, message_ids: [m.id], body: `${m.author}: ${m.body}`, content_hash: hash(), model: 'test', embedding: vector,
  }))).select('id'))
  must(await svc.from('archive_index_state').insert({ conversation_id: conversation, model: 'test', messages: authors.length, documents: 0 }).select('conversation_id'))
  return conversation
}
const importOf = async (fileName: string, failures: string[] = []) => {
  const id = must(await svc.from('archive_imports').insert({ file_name: fileName, failures }).select('id').single()).id
  cleanUp.push(async () => { must(await svc.from('archive_imports').delete().eq('id', id).select('id')) })
  return id
}
const removeConversations = (...ids: string[]) =>
  cleanUp.push(async () => { must(await svc.from('archive_conversations').delete().in('id', ids).select('id')) })
const archiveLeft = async (conversation: string) => ({
  conversation: must(await svc.from('archive_conversations').select('title, inquiry_id, matched_by, message_count, participants').eq('id', conversation).maybeSingle()),
  authors: must(await svc.from('archive_messages').select('author').eq('conversation_id', conversation).order('occurred_at')).map(m => m.author),
  chunks: must(await svc.from('archive_chunks').select('body').eq('conversation_id', conversation)).map(c => c.body).sort(),
  indexed: must(await svc.from('archive_index_state').select('conversation_id').eq('conversation_id', conversation)).length,
})

describe('inquiry_delete', () => {
  it('nothing of the client is left anywhere; another person of the same export is untouched; the audit row names nobody', async () => {
    const name = `Zebulon Quixley ${randomUUID().slice(0, 8)}`
    const email = `${randomUUID()}@zebulon.test`
    const id = await make({ angler_name: name, angler_email: email })
    const message = must(await mail(id))
    const opened = must(await svc.rpc('offer_request_add', { p_inquiry_id: id, p_actor: OWNER, p_assignee: STAFF, p_deadline: '2099-07-01', p_wants: name }))
    expect(opened).toBeTruthy()
    must(await svc.from('unmatched_messages').insert({ source: 'email', from_identifier: email, content: `I am ${name}`, matched_inquiry_id: id }).select('id'))
    must(await svc.from('requests').insert({ client_name: name, client_email: email, legacy_inquiry_id: id }).select('id'))
    const review = must(await svc.from('reviews').insert({ inquiry_id: id, token: randomUUID() }).select('id').single()).id

    const own = await importOf(`WhatsApp Chat with ${name}.zip`)
    const shared = await importOf('export.zip', [name, 'Someone Else'])
    const alone = await archived(own, id, name, [name, 'FjordAnglers'])
    const inShared = await archived(shared, id, name, [name])
    const other = await archived(shared, null, 'Other Person', ['Other Person'])
    removeConversations(other)
    const otherBefore = await archiveLeft(other)

    expect(must(await del(id, { p_name: `  ${name.toUpperCase()} ` }))).toEqual({ reviews: [review], reindex: false })

    // Every text column of every table, not only the tables known today.
    const holds = sql(`do $$ declare r record; n int; found text := ''; begin
        for r in select c.table_schema, c.table_name, c.column_name from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
                 where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.data_type in ('text', 'jsonb', 'ARRAY', 'uuid') loop
          execute format('select count(*) from %I.%I where %I::text ilike any (array[%L, %L, %L, %L])', r.table_schema, r.table_name, r.column_name,
                         '%${name}%', '%${email}%', '%${message}%', '%${id}%') into n;
          if n > 0 then found := found || r.table_name || '.' || r.column_name || ' '; end if;
        end loop; perform set_config('fa.found', found, false); end $$; select current_setting('fa.found')`)
    expect(holds.trim()).toBe('audit_log.record_id')
    for (const gone of [alone, inShared]) expect(await archiveLeft(gone)).toEqual({ conversation: null, authors: [], chunks: [], indexed: 0 })
    expect(await archiveLeft(other)).toEqual(otherBefore)
    expect(must(await svc.from('archive_imports').select('id, failures').in('id', [own, shared]))).toEqual([{ id: shared, failures: ['Someone Else'] }])

    const audit = must(await svc.from('audit_log').select('*').eq('record_id', id))
    expect(audit).toMatchObject([{
      table_name: 'inquiries', operation: 'DELETE', old_data: null, changed_by: OWNER,
      new_data: { reviews: [review], messages: 1, imported_conversations: 2, imported_kept_for: null, reindex: false },
    }])
  }, 60_000)

  it('a client with another inquiry: the imported conversation moves there, and goes with the last one', async () => {
    const email = `${randomUUID()}@two.test`
    const [first, second] = [await make({ angler_email: email }), await make({ angler_email: email.toUpperCase() })]
    const conversation = await archived(await importOf('two.zip'), first, 'Test Client', ['Test Client'])
    must(await del(first))
    expect(await archiveLeft(conversation)).toMatchObject({ conversation: { inquiry_id: second }, authors: ['Test Client'], indexed: 1 })
    must(await del(second))
    expect((await archiveLeft(conversation)).conversation).toBeNull()
  })

  it('a group: only the messages signed with the client\'s name go, with their search entries; the rest stays, nobody\'s', async () => {
    const id = await make({ angler_name: 'Test Client' })
    const importId = await importOf('group.zip')
    const group = await archived(importId, id, 'Trip group', ['Jon', 'test  client', 'Jon', 'Test C.'], true)
    const alone = await archived(importId, id, 'Only me', ['Test Client'], true)
    removeConversations(group)
    expect(must(await svc.rpc('inquiry_delete_check', { p_inquiry_id: id }))).toEqual([
      { has_deposit: false, other_inquiry: null, groups: [{ title: 'Only me', messages: 1 }, { title: 'Trip group', messages: 1 }] },
    ])
    expect(must(await del(id))).toMatchObject({ reindex: true })
    expect(await archiveLeft(group)).toEqual({
      conversation: { title: 'Trip group', inquiry_id: null, matched_by: null, message_count: 3, participants: ['Jon', 'Test C.'] },
      authors: ['Jon', 'Jon', 'Test C.'], chunks: ['Jon: Written by Jon', 'Jon: Written by Jon', 'Test C.: Written by Test C.'], indexed: 0,
    })
    expect((await archiveLeft(alone)).conversation).toBeNull()
  })

  it('RED: staff, nobody, or a wrong name deletes nothing', async () => {
    const id = await make()
    expect((await del(id, { p_actor: STAFF })).error?.code).toBe('42501')
    expect((await del(id, { p_actor: randomUUID() })).error?.code).toBe('42501')
    expect((await del(id, { p_actor: null as unknown as string })).error?.code).toBe('42501')
    for (const name of ['Test', '', 'Test Client Jr', '%']) expect((await del(id, { p_name: name })).error?.code).toBe('22023')
    expect(await exists(id)).toBe(true)
  })

  it('RED: a paid one stays, however the deposit shows', async () => {
    const ids = [
      await make(PAID), await make({ ...PAID, status: 'completed' }), await make({ status: 'paid' }), await make({ status: 'completed' }),
      await make({ ...PAID, status: 'cancelled' }), await make({ ...PAID, status: 'lost' }), await make(),
    ]
    must(await svc.from('inquiry_events').insert({ inquiry_id: ids[6], type: 'payment.received', actor_kind: 'system', source: 'webhook' }).select('id'))
    for (const id of ids) {
      expect((await del(id)).error?.code).toBe('55000')
      expect(must(await svc.rpc('inquiry_delete_check', { p_inquiry_id: id }))[0].has_deposit).toBe(true)
      expect(await exists(id)).toBe(true)
    }
  })

  it('RED: a deposit link nobody switched off, or a newer one, stops it', async () => {
    const id = await make({ deposit_payment_link_id: 'plink_new' })
    expect((await del(id)).error?.code).toBe('FA409')
    expect((await del(id, { p_link_off: 'plink_old' })).error?.code).toBe('FA409')
    expect(await exists(id)).toBe(true)
    expect((await del(id, { p_link_off: 'plink_new' })).error).toBeNull()
    expect(await exists(id)).toBe(false)
  })

  it('RED: a payment that lands while deleting wins', async () => {
    const id = await make({ status: 'awaiting_payment' })
    const payment = spawn('psql', [PG_URL, '-X', '-q', '-v', 'ON_ERROR_STOP=1'])
    const done = new Promise(resolve => payment.on('close', resolve))
    const paid = new Promise<void>(resolve => payment.stdout.on('data', d => { if (String(d).includes('PAID')) resolve() }))
    payment.stdin.write(`begin; update public.inquiries set status = 'paid', deposit_paid_at = now() where id = '${id}';\n\\echo PAID\n`)
    await paid
    const deleting = del(id).then(r => r)
    await new Promise(resolve => setTimeout(resolve, 500))
    payment.stdin.end('commit;\n')
    expect(await done).toBe(0)
    expect((await deleting).error?.code).toBe('55000')
    expect(await statusOf(id)).toBe('paid')
  })
})
