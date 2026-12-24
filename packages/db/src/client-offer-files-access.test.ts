/**
 * FA-A.35 — the offer file of a client: the private bucket `client-offers`, the table
 * `client_offer_files` and the write functions (20261223200000_fa_a35_client_offer_file.sql).
 *
 * No session reads or writes any of it: anonymous, the angler whose inquiry it is, the guide assigned to
 * it, staff, an admin. The service key does; each function writes its change and one event together, and
 * a change based on a file that is no longer the current one is refused. What needs the storage API is
 * skipped where the stack runs without it, as in CI.
 */
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createServiceClient } from './server'
import { createAnonTestClient } from './testing/anon-client'
import { storageUp } from './testing/archive-storage'
import { localPsql } from './testing/guide-facts'
import { createTestInquiries } from './testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'
import { seedSessionClient } from './testing/seed-session'

const BUCKET = 'client-offers'
const DENIED = '42501'
const PDF = 'application/pdf'
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'

const svc = createServiceClient()
const actor = randomUUID()
const guideId = randomUUID()
const must = ({ error }: { error: { message: string } | null }) => { if (error != null) throw new Error(error.message) }

let guide: RoleTestUser
let angler: RoleTestUser
let shared: string
let sharedPath: string
const cleanUp: (() => Promise<void>)[] = []

async function make(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row }])
  cleanUp.push(remove)
  return ids[0]
}
const pathOf = (inquiry: string, name: string) => `${inquiry}/${randomUUID()}/${name}`
const mark = (id: string, on: boolean) => svc.rpc('client_offer_mark', { p_inquiry_id: id, p_actor: actor, p_on: on })
const add = (id: string, name: string, expected?: string, over: { path?: string; mime?: string; size?: number } = {}) =>
  svc.rpc('client_offer_file_add', {
    p_inquiry_id: id, p_actor: actor, p_path: over.path ?? pathOf(id, name), p_name: name,
    p_mime_type: over.mime ?? (name.endsWith('.docx') ? DOCX : PDF), p_size_bytes: over.size ?? 20, p_expected_file_id: expected,
  })
const withdraw = (id: string, file: string) => svc.rpc('client_offer_file_withdraw', { p_inquiry_id: id, p_actor: actor, p_file_id: file })

async function marked(row: Record<string, unknown> = {}): Promise<string> {
  const id = await make(row)
  must(await mark(id, true))
  return id
}
async function stateOf(id: string) {
  const [inquiry, files, events] = await Promise.all([
    svc.from('inquiries').select('has_custom_offer').eq('id', id).single(),
    svc.from('client_offer_files').select('id, name, uploaded_by, retired_at, retired_by').eq('inquiry_id', id).order('created_at'),
    svc.from('inquiry_events').select('type, actor_kind, actor_id, source, channel, payload').eq('inquiry_id', id).order('created_at'),
  ])
  for (const result of [inquiry, files, events]) must(result)
  return { on: inquiry.data!.has_custom_offer, files: files.data!, events: events.data! }
}

beforeAll(async () => {
  [guide, angler] = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('angler')])
  must(await svc.from('guides').insert({ id: guideId, user_id: guide.id, full_name: 'FA-A.35 Guide', country: 'Iceland', slug: `fa35-${guideId}` }))
  shared = await marked({ angler_email: angler.email, assigned_guide_id: guideId })
  sharedPath = pathOf(shared, 'offer.pdf')
  must(await add(shared, 'offer.pdf', undefined, { path: sharedPath }))
  if (storageUp) must(await svc.storage.from(BUCKET).upload(sharedPath, new Blob(['%PDF-1.4 fa-a35 test'], { type: PDF }), { contentType: PDF }))
})
afterAll(async () => {
  if (storageUp) await svc.storage.from(BUCKET).remove([sharedPath])
  for (const remove of cleanUp) await remove()
  must(await svc.from('guides').delete().eq('id', guideId))
  await Promise.all([guide.remove(), angler.remove()])
})

const signIn = async (user: RoleTestUser): Promise<SupabaseClient<Database>> => {
  const client = createAnonTestClient()
  must(await client.auth.signInWithPassword({ email: user.email, password: user.password }))
  return client
}
const SESSIONS: [string, () => Promise<SupabaseClient<Database>>][] = [
  ['an anonymous visitor', async () => createAnonTestClient()],
  ['the angler whose inquiry it is', () => signIn(angler)],
  ['the guide assigned to it', () => signIn(guide)],
  ['a staff session', () => seedSessionClient('staff')],
  ['an admin session', () => seedSessionClient('admin')],
]

describe('no session reaches the offer file', () => {
  it.each(SESSIONS)('RED: %s is refused every read and write of the table, and every function', async (_who, login) => {
    const c = await login()
    const before = await stateOf(shared)
    const tries = await Promise.all([
      c.from('client_offer_files').select('id').eq('inquiry_id', shared),
      c.from('client_offer_files').insert({ inquiry_id: shared, path: 'x', name: 'x.pdf', mime_type: PDF, size_bytes: 1, uploaded_by: actor }),
      c.from('client_offer_files').update({ name: 'y.pdf' }).eq('inquiry_id', shared),
      c.from('client_offer_files').delete().eq('inquiry_id', shared),
      c.from('inquiries').select('has_custom_offer').eq('id', shared),
      c.rpc('lock_client_offer', { p_inquiry_id: shared, p_actor: actor }),
      c.rpc('client_offer_mark', { p_inquiry_id: shared, p_actor: actor, p_on: false }),
      c.rpc('client_offer_file_add', { p_inquiry_id: shared, p_actor: actor, p_path: pathOf(shared, 'x.pdf'), p_name: 'x.pdf', p_mime_type: PDF, p_size_bytes: 1, p_expected_file_id: before.files[0].id }),
      c.rpc('client_offer_file_withdraw', { p_inquiry_id: shared, p_actor: actor, p_file_id: before.files[0].id }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(9).fill(DENIED))
    expect(await stateOf(shared)).toEqual(before)
  })

  it.skipIf(!storageUp).each(SESSIONS)('RED: %s cannot list, download, link or upload through the storage API', async (_who, login) => {
    const bucket = (await login()).storage.from(BUCKET)
    expect((await bucket.list(sharedPath.split('/').slice(0, 2).join('/'))).data ?? []).toEqual([])
    expect((await bucket.download(sharedPath)).data).toBeNull()
    expect((await bucket.createSignedUrl(sharedPath, 60)).data).toBeNull()
    expect((await bucket.createSignedUploadUrl(pathOf(shared, 'x.pdf'))).data).toBeNull()
    expect((await bucket.upload(pathOf(shared, 'x.pdf'), new Blob(['%PDF-'], { type: PDF }), { contentType: PDF })).error?.message)
      .toContain('row-level security policy')
  })

  it.skipIf(!storageUp)('the control: the service key reads the file', async () => {
    expect(await (await svc.storage.from(BUCKET).download(sharedPath)).data?.text()).toBe('%PDF-1.4 fa-a35 test')
  })
})

describe('the bucket client-offers', () => {
  it('is private, takes 25 MiB a file and only PDF and DOCX', () => {
    expect(localPsql(`select public::text || ' ' || file_size_limit || ' ' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = '${BUCKET}'`).out)
      .toBe(`false 26214400 ${PDF},${DOCX}`)
  })

  // Read from the catalogue, not tried out with a policy of the test's own: `create policy` on
  // storage.objects deadlocks with other test files (docs/deferred-tasks.md, FA-A.27, FA-7.22).
  it('its policy is restrictive, for every browser role and every operation', () => {
    expect(localPsql(`select permissive, roles::text, cmd, qual, with_check from pg_policies where schemaname = 'storage' and policyname = 'client-offers: no browser access'`).out)
      .toBe(`RESTRICTIVE|{anon,authenticated}|ALL|(bucket_id IS DISTINCT FROM '${BUCKET}'::text)|(bucket_id IS DISTINCT FROM '${BUCKET}'::text)`)
  })

  it.skipIf(!storageUp)('RED: the bucket itself refuses another type and a file over 25 MiB', async () => {
    const put = (name: string, content: BlobPart, type: string) => svc.storage.from(BUCKET).upload(pathOf(shared, name), new Blob([content], { type }), { contentType: type })
    expect((await put('x.html', '<p>', 'text/html')).error?.message).toContain('mime type text/html is not supported')
    expect((await put('big.pdf', new Uint8Array(26_214_401), PDF)).error?.message).toContain('exceeded the maximum allowed size')
  })
})

describe('the writes: each change is one event, by the person who made it', () => {
  it('marker on → file → replaced → removed → another file → marker off and on: nothing is lost', async () => {
    const id = await make()
    expect((await stateOf(id)).on).toBe(false)
    must(await mark(id, true))
    const first = (await add(id, 'offer.pdf')).data!
    const second = (await add(id, 'offer.docx', first)).data!
    must(await withdraw(id, second))
    const third = (await add(id, 'offer v3.pdf')).data!
    must(await mark(id, false))
    must(await mark(id, true))

    const { on, files, events } = await stateOf(id)
    expect(on).toBe(true)
    const retired = { uploaded_by: actor, retired_at: expect.any(String), retired_by: actor }
    expect(files).toEqual([
      { id: first, name: 'offer.pdf', ...retired },
      { id: second, name: 'offer.docx', ...retired },
      { id: third, name: 'offer v3.pdf', uploaded_by: actor, retired_at: null, retired_by: null },
    ])
    const by = { actor_kind: 'admin', actor_id: actor, source: 'app', channel: 'app' }
    expect(events).toEqual([
      { type: 'offer.custom_set', ...by, payload: { value: true } },
      { type: 'offer.file_added', ...by, payload: { file_id: first } },
      { type: 'offer.file_replaced', ...by, payload: { file_id: second, previous_file_id: first } },
      { type: 'offer.file_removed', ...by, payload: { file_id: second } },
      { type: 'offer.file_added', ...by, payload: { file_id: third } },
      { type: 'offer.custom_set', ...by, payload: { value: false } },
      { type: 'offer.custom_set', ...by, payload: { value: true } },
    ])
  })

  it('RED: a change based on a file that is no longer the current one is refused and writes nothing', async () => {
    const id = await marked()
    const first = (await add(id, 'one.pdf')).data!
    const second = (await add(id, 'two.pdf', first)).data!
    const other = await marked()
    const before = await stateOf(id)
    const codes = (await Promise.all([
      add(id, 'three.pdf', first),        // replaced since
      add(id, 'three.pdf'),               // the person saw no file
      withdraw(id, first),
      withdraw(other, second),            // a file of another inquiry
      add(other, 'three.pdf', second),
      mark(id, true),                     // already on
    ])).map(r => r.error?.code)
    expect(codes).toEqual(Array(6).fill('FA409'))
    expect(await stateOf(id)).toEqual(before)
    expect((await stateOf(other)).files).toEqual([])
  })

  it('RED: with the marker off no file is added; no person and no inquiry are refused', async () => {
    const id = await make()
    expect((await add(id, 'one.pdf')).error?.code).toBe('FA409')
    expect((await mark(randomUUID(), true)).error?.code).toBe('P0002')
    expect(localPsql(`select public.client_offer_mark('${id}', null, true)`).err).toContain('a change needs the person who made it')
    expect(localPsql(`select public.client_offer_mark('${id}', '${actor}', null)`).err).toContain('the marker is either on or off')
    expect(await stateOf(id)).toEqual({ on: false, files: [], events: [] })
  })

  it('RED: two uploads at the same moment → one becomes the current file, the other is refused', async () => {
    const id = await marked()
    const results = await Promise.all([add(id, 'one.pdf'), add(id, 'two.pdf')])
    expect(results.map(r => r.error?.code ?? 'ok').sort()).toEqual(['FA409', 'ok'])
    const { files, events } = await stateOf(id)
    expect(files).toHaveLength(1)
    expect(events.map(e => e.type)).toEqual(['offer.custom_set', 'offer.file_added'])
  })

  it.each<[string, (id: string) => PromiseLike<{ error: { code: string } | null }>]>([
    ['a path of another inquiry',        id => add(id, 'x.pdf', undefined, { path: pathOf(shared, 'x.pdf') })],
    ['a path with one folder more',      id => add(id, 'x.pdf', undefined, { path: `${id}/${randomUUID()}/a/x.pdf` })],
    ['a path that climbs out',           id => add(id, 'x.pdf', undefined, { path: `${id}/../x.pdf` })],
    ['a path of another name',           id => add(id, 'x.pdf', undefined, { path: pathOf(id, 'y.pdf') })],
    ['a type that is not PDF or DOCX',   id => add(id, 'x.xlsx', undefined, { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })],
    ['a Word file under a PDF name',     id => add(id, 'x.pdf', undefined, { mime: DOCX })],
    ['an empty file',                    id => add(id, 'x.pdf', undefined, { size: 0 })],
    ['a file over 25 MiB',               id => add(id, 'x.pdf', undefined, { size: 26_214_401 })],
  ])('RED: the table refuses %s; nothing is written', async (_what, attempt) => {
    const id = await marked()
    expect((await attempt(id)).error?.code).toBe('23514')
    const { files, events } = await stateOf(id)
    expect(files).toEqual([])
    expect(events.map(e => e.type)).toEqual(['offer.custom_set'])
  })

  it('RED: a second current file is refused by the table itself', async () => {
    const id = await marked()
    must(await add(id, 'one.pdf'))
    const { error } = await svc.from('client_offer_files')
      .insert({ inquiry_id: id, path: pathOf(id, 'two.pdf'), name: 'two.pdf', mime_type: PDF, size_bytes: 1, uploaded_by: actor })
    expect(error?.code).toBe('23505')
  })
})

describe('the event and the change are one transaction', () => {
  it.each([
    ['client_offer_mark',          `select public.client_offer_mark('$ID', '${actor}', false)`],
    ['client_offer_file_add',      `select public.client_offer_file_add('$ID', '${actor}', '$PATH', 'new.pdf', '${PDF}', 5, '$FILE')`],
    ['client_offer_file_withdraw', `select public.client_offer_file_withdraw('$ID', '${actor}', '$FILE')`],
  ])('RED: when the event cannot be written, %s changes nothing', async (_name, call) => {
    const id = await marked()
    const file = (await add(id, 'one.pdf')).data!
    const before = await stateOf(id)
    // The broken event log lives only inside this transaction, which is rolled back. After the refused
    // call, the savepoint shows what would have been left behind by anything that caught the error.
    const run = spawnSync('psql', [PG_URL, '-X', '-q', '-At'], {
      encoding: 'utf8',
      input: `begin;
        create function pg_temp.broken() returns trigger language plpgsql as $f$ begin raise exception 'event log is broken'; end $f$;
        create trigger fa35_broken before insert on public.inquiry_events for each row
          when (new.inquiry_id = '${id}') execute function pg_temp.broken();
        savepoint before_call;
        ${call.replaceAll('$ID', id).replace('$PATH', pathOf(id, 'new.pdf')).replace('$FILE', file)};
        rollback to before_call;
        select (select has_custom_offer from public.inquiries where id = '${id}'),
               (select string_agg(name || coalesce(retired_at::text, ''), ',') from public.client_offer_files where inquiry_id = '${id}');
        rollback;`,
    })
    expect(run.stderr).toContain('event log is broken')
    expect(run.stdout.trim()).toBe('t|one.pdf')
    expect(await stateOf(id)).toEqual(before)
  })
})
