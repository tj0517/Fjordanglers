/**
 * FA-A.36 — the fields of a client's offer, their reading and the guide's version
 * (20261224200000_fa_a36_offer_fields.sql).
 *
 * No session reads or writes any of it. The service key does, through functions: each writes its change
 * and one event together, refuses a change based on a file or a field that changed since, and publishes
 * ticked fields only. AI's answer proposes; it never ticks and never publishes.
 */
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, Json } from './database.types'
import { createServiceClient } from './server'
import { createAnonTestClient } from './testing/anon-client'
import { localPsql } from './testing/guide-facts'
import { createTestInquiries } from './testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'
import { seedSessionClient } from './testing/seed-session'

const DENIED = '42501'
const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'
const FIELDS = ['dates', 'fishing_days', 'anglers', 'guides', 'area', 'plan', 'fish_method', 'lodging', 'getting_there', 'included', 'not_included']

const svc = createServiceClient()
const actor = randomUUID()
const guideId = randomUUID()
function must<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error != null) throw new Error(error.message)
  return data as NonNullable<T>
}

let guide: RoleTestUser
let angler: RoleTestUser
/** A client of that angler and guide, with a published offer. */
let shared: { id: string; file: string }
const cleanUp: (() => Promise<void>)[] = []

/** What AI read for one field: each value with the passage it stands in. */
const read = (...values: string[]) => values.map(value => ({ value, passages: [{ quote: `The offer says ${value}`, page: 1 }] }))
const HOUSES = read('Farm house', 'River lodge')

async function marked(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row }])
  cleanUp.push(remove)
  must(await svc.rpc('client_offer_mark', { p_inquiry_id: ids[0], p_actor: actor, p_on: true }))
  return ids[0]
}
const add = async (id: string, expected?: string) => must(await svc.rpc('client_offer_file_add', {
  p_inquiry_id: id, p_actor: actor, p_path: `${id}/${randomUUID()}/offer.pdf`, p_name: 'offer.pdf',
  p_mime_type: 'application/pdf', p_size_bytes: 20, p_expected_file_id: expected,
}))
const start = (id: string, file: string) => svc.rpc('client_offer_read_start', { p_inquiry_id: id, p_actor: actor, p_file_id: file })
const finish = (id: string, file: string, attempt: string, state: string, fields: Json = {}) =>
  svc.rpc('client_offer_read_finish', { p_inquiry_id: id, p_file_id: file, p_attempt: attempt, p_state: state, p_fields: fields, p_model: 'test', p_input_tokens: 10, p_output_tokens: 5 })
const type = (id: string, file: string, field: string, rev: number, value: string) =>
  svc.rpc('client_offer_field_type', { p_inquiry_id: id, p_actor: actor, p_file_id: file, p_field: field, p_rev: rev, p_value: value })
const pick = (id: string, file: string, field: string, rev: number, option: number) =>
  svc.rpc('client_offer_field_pick', { p_inquiry_id: id, p_actor: actor, p_file_id: file, p_field: field, p_rev: rev, p_option: option })
const tick = (id: string, file: string, field: string, rev: number, on = true) =>
  svc.rpc('client_offer_field_tick', { p_inquiry_id: id, p_actor: actor, p_file_id: file, p_field: field, p_rev: rev, p_on: on })
const publish = (id: string, file: string, rev: number) =>
  svc.rpc('client_offer_publish', { p_inquiry_id: id, p_actor: actor, p_file_id: file, p_rev: rev })
const withdraw = (id: string, file: string) => svc.rpc('client_offer_file_withdraw', { p_inquiry_id: id, p_actor: actor, p_file_id: file })

async function readFile(id: string, file: string, fields: Json, state = 'done') {
  must(await finish(id, file, must(await start(id, file)), state, fields))
}
const field = async (file: string, name: string) =>
  must(await svc.from('client_offer_fields').select('*').eq('file_id', file).eq('field', name).single())
const revOf = async (file: string) => must(await svc.from('client_offer_readings').select('rev').eq('file_id', file).single()).rev
/** Ticks a field and publishes, each on what stands now. */
const tickNow = async (id: string, file: string, name: string, on = true) => must(await tick(id, file, name, (await field(file, name)).rev, on))
const publishNow = async (id: string, file: string) => must(await publish(id, file, await revOf(file)))
async function guideSees(id: string): Promise<Json> {
  const { data, error } = await svc.from('client_offer_publications').select('fields').eq('inquiry_id', id).is('ended_at', null).maybeSingle()
  if (error != null) throw new Error(error.message)
  return data?.fields ?? null
}

async function stateOf(id: string) {
  const files = must(await svc.from('client_offer_files').select('id, retired_at').eq('inquiry_id', id).order('created_at'))
  const ids = files.map(f => f.id)
  const [readings, fields, publications, events] = await Promise.all([
    svc.from('client_offer_readings').select('*').in('file_id', ids).order('file_id'),
    svc.from('client_offer_fields').select('*').in('file_id', ids).order('file_id').order('field'),
    svc.from('client_offer_publications').select('*').eq('inquiry_id', id).order('published_at'),
    svc.from('inquiry_events').select('type, actor_kind, actor_id, payload').eq('inquiry_id', id).order('created_at'),
  ])
  return { files, readings: must(readings), fields: must(fields), publications: must(publications), events: must(events) }
}

/** A marked client with a read file: dates and area read, two houses, the rest not in the file. */
async function withReadFile(row?: Record<string, unknown>) {
  const id = await marked(row)
  const file = await add(id)
  await readFile(id, file, { dates: read('2027-05-06/2027-05-09'), area: read('South coast'), lodging: HOUSES })
  return { id, file }
}

beforeAll(async () => {
  [guide, angler] = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('angler')])
  must(await svc.from('guides').insert({ id: guideId, user_id: guide.id, full_name: 'FA-A.36 Guide', country: 'Iceland', slug: `fa36-${guideId}` }))
  shared = await withReadFile({ angler_email: angler.email, assigned_guide_id: guideId })
  await tickNow(shared.id, shared.file, 'area')
  await publishNow(shared.id, shared.file)
})
afterAll(async () => {
  for (const remove of cleanUp) await remove()
  must(await svc.from('guides').delete().eq('id', guideId))
  await Promise.all([guide.remove(), angler.remove()])
})

const signIn = async (user: RoleTestUser): Promise<SupabaseClient<Database>> => {
  const client = createAnonTestClient()
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password })
  if (error != null) throw error
  return client
}

describe('no session reaches the fields or the published version', () => {
  it.each<[string, () => Promise<SupabaseClient<Database>>]>([
    ['an anonymous visitor', async () => createAnonTestClient()],
    ['the angler whose inquiry it is', () => signIn(angler)],
    ['the guide assigned to it', () => signIn(guide)],
    ['a staff session', () => seedSessionClient('staff')],
    ['an admin session', () => seedSessionClient('admin')],
  ])('RED: %s is refused every read, every write and every function', async (_who, login) => {
    const { id, file } = shared
    const [c, before] = await Promise.all([login(), stateOf(id)])
    const person = { p_inquiry_id: id, p_actor: actor, p_file_id: file }
    const one = { ...person, p_field: 'dates', p_rev: 1 }
    const tries = await Promise.all([
      c.from('client_offer_readings').select('state').eq('file_id', file),
      c.from('client_offer_readings').update({ state: 'failed' }).eq('file_id', file),
      c.from('client_offer_fields').select('value').eq('file_id', file),
      c.from('client_offer_fields').insert({ file_id: file, field: 'plan' }),
      c.from('client_offer_fields').update({ value: 'x' }).eq('file_id', file),
      c.from('client_offer_publications').select('fields').eq('inquiry_id', id),
      c.from('client_offer_publications').insert({ inquiry_id: id, file_id: file, fields: [], published_by: actor }),
      c.from('client_offer_publications').delete().eq('inquiry_id', id),
      c.rpc('client_offer_options_ok', { p_options: [] }),
      c.rpc('client_offer_read_values', { p_options: [] }),
      c.rpc('lock_client_offer_file', person),
      c.rpc('lock_client_offer_field', one),
      c.rpc('client_offer_read_start', person),
      c.rpc('client_offer_read_finish', { p_inquiry_id: id, p_file_id: file, p_attempt: randomUUID(), p_state: 'failed' }),
      c.rpc('client_offer_field_type', { ...one, p_value: 'x' }),
      c.rpc('client_offer_field_pick', { ...one, p_option: 0 }),
      c.rpc('client_offer_field_tick', { ...one, p_on: true }),
      c.rpc('client_offer_publish', { ...person, p_rev: 1 }),
      c.rpc('client_offer_file_withdraw', person),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(19).fill(DENIED))
    expect(await stateOf(id)).toEqual(before)
  })

  it('every new function has a fixed search_path and runs as the caller', () => {
    expect(localPsql(`select count(*), bool_and(proconfig = array['search_path=""']), bool_or(prosecdef) from pg_proc
      where pronamespace = 'public'::regnamespace and (proname like 'client\\_offer\\_%' or proname like 'lock\\_client\\_offer%')`).out).toBe('14|t|f')
  })
})

describe('each change is one event', () => {
  it('upload → read → pick → type → tick → untick → tick → confirm → remove', async () => {
    const { id, file } = await withReadFile()
    must(await pick(id, file, 'lodging', (await field(file, 'lodging')).rev, 1))
    must(await type(id, file, 'area', (await field(file, 'area')).rev, ' South coast rivers '))
    await tickNow(id, file, 'area')
    await tickNow(id, file, 'area', false)
    await tickNow(id, file, 'lodging')
    const publication = await publishNow(id, file)
    must(await withdraw(id, file))

    const { events, publications, fields, readings } = await stateOf(id)
    const by = { actor_kind: 'admin', actor_id: actor }
    expect(events.slice(2)).toEqual([
      { type: 'offer.read_started', ...by, payload: { file_id: file } },
      { type: 'offer.file_read', actor_kind: 'agent', actor_id: null, payload: { file_id: file, state: 'done', fields_read: 3 } },
      { type: 'offer.field_picked', ...by, payload: { file_id: file, field: 'lodging' } },
      { type: 'offer.field_typed', ...by, payload: { file_id: file, field: 'area' } },
      { type: 'offer.field_ticked', ...by, payload: { file_id: file, field: 'area', value: true } },
      { type: 'offer.field_ticked', ...by, payload: { file_id: file, field: 'area', value: false } },
      { type: 'offer.field_ticked', ...by, payload: { file_id: file, field: 'lodging', value: true } },
      { type: 'offer.published', ...by, payload: { file_id: file, publication_id: publication, fields: ['lodging'] } },
      { type: 'offer.file_removed', ...by, payload: { file_id: file, publication_id: publication } },
    ])
    expect(publications).toMatchObject([{ fields: [{ field: 'lodging', value: 'River lodge' }], ended_by: actor, ended_at: expect.any(String) }])
    expect(readings).toMatchObject([{ state: 'done', model: 'test', input_tokens: 10, output_tokens: 5 }])
    expect(fields.map(f => f.field).sort()).toEqual([...FIELDS].sort())
    expect(fields.find(f => f.field === 'area')).toMatchObject({ value: 'South coast rivers', typed_by: actor, ticked_at: null })
  })

  it.each([
    ['client_offer_read_start',    `select public.client_offer_read_start('$ID', '${actor}', '$NEW')`],
    ['client_offer_read_finish',   `select public.client_offer_read_finish('$ID', '$NEW', '$ATTEMPT', 'done', '{"area": [{"value": "North", "passages": [{"quote": "North", "page": 1}]}]}')`],
    ['client_offer_field_type',    `select public.client_offer_field_type('$ID', '${actor}', '$NEW', 'plan', 0, 'Day 1')`],
    ['client_offer_field_pick',    `select public.client_offer_field_pick('$ID', '${actor}', '$NEW', 'lodging', 1, 0)`],
    ['client_offer_field_tick',    `select public.client_offer_field_tick('$ID', '${actor}', '$NEW', 'area', 1, true)`],
    ['client_offer_publish',       `select public.client_offer_publish('$ID', '${actor}', '$NEW', $REV)`],
    ['client_offer_file_withdraw', `select public.client_offer_file_withdraw('$ID', '${actor}', '$NEW')`],
  ])('RED: when the event cannot be written, %s changes nothing', async (name, call) => {
    const { id, file } = await withReadFile()
    await tickNow(id, file, 'dates')
    await publishNow(id, file)
    let target = file
    let attempt: string = randomUUID()
    if (name === 'client_offer_read_start') target = await add(id, file)
    if (name === 'client_offer_read_finish' || name === 'client_offer_field_type') {
      target = await add(id, file)
      attempt = must(await start(id, target))
    }
    if (name === 'client_offer_publish') must(await tick(id, file, 'area', 1))
    const before = await stateOf(id)
    const rev = before.readings.find(r => r.file_id === target)?.rev ?? 0
    const all = `select md5(concat(
      (select jsonb_agg(f order by f.id) from public.client_offer_files f where f.inquiry_id = '${id}'),
      (select jsonb_agg(r order by r.file_id) from public.client_offer_readings r join public.client_offer_files f on f.id = r.file_id where f.inquiry_id = '${id}'),
      (select jsonb_agg(d order by d.file_id, d.field) from public.client_offer_fields d join public.client_offer_files f on f.id = d.file_id where f.inquiry_id = '${id}'),
      (select jsonb_agg(p order by p.id) from public.client_offer_publications p where p.inquiry_id = '${id}')));`
    // The broken event log lives only inside this transaction, which is rolled back.
    const run = spawnSync('psql', [PG_URL, '-X', '-q', '-At'], {
      encoding: 'utf8',
      input: `begin;
        create function pg_temp.broken() returns trigger language plpgsql as $f$ begin raise exception 'event log is broken'; end $f$;
        create trigger fa36_broken before insert on public.inquiry_events for each row
          when (new.inquiry_id = '${id}') execute function pg_temp.broken();
        ${all}
        savepoint before_call;
        ${call.replace('$ID', id).replace('$NEW', target).replace('$ATTEMPT', attempt).replace('$REV', String(rev))};
        rollback to before_call;
        ${all}
        rollback;`,
    })
    expect(run.stderr).toContain('event log is broken')
    const [one, two] = run.stdout.trim().split('\n')
    expect(two).toBe(one)
    expect(await stateOf(id)).toEqual(before)
  })
})

describe('AI proposes, a person confirms', () => {
  it('RED: a reading cannot tick, publish or name another field, whatever its answer holds', async () => {
    const id = await marked()
    const file = await add(id)
    const attempt = must(await start(id, file))
    const area = read('South coast')
    const refused: Json[] = [
      { area: [{ ...area[0], ticked_at: '2026-12-24', ticked_by: actor }] },
      { ticked: area },
      { area: { value: 'x' } },
      [],
    ]
    for (const fields of refused) expect((await finish(id, file, attempt, 'done', fields)).error?.code).toBe('22023')
    expect((await finish(id, file, attempt, 'published', {})).error?.code).toBe('22023')
    expect((await finish(id, file, attempt, 'failed', { area })).error?.code).toBe('22023')

    must(await finish(id, file, attempt, 'done', { area }))
    const { fields, publications } = await stateOf(id)
    expect(fields.filter(f => f.ticked_at != null || f.typed_at != null)).toEqual([])
    expect(publications).toEqual([])
  })

  it.each<[string, Json]>([
    ['without a passage',          [{ value: 'South coast', passages: [] }]],
    ['with an empty quote',        [{ value: 'South coast', passages: [{ quote: ' ', page: 1 }] }]],
    ['with page 0',                [{ value: 'South coast', passages: [{ quote: 'South coast', page: 0 }] }]],
    ['that names no page',         [{ value: 'South coast', passages: [{ quote: 'South coast' }] }]],
    ['that is empty',              [{ value: ' ', passages: [{ quote: 'South coast', page: 1 }] }]],
  ])('RED: a value %s is refused, by the function and by the table', async (_what, options) => {
    const id = await marked()
    const file = await add(id)
    const attempt = must(await start(id, file))
    expect((await finish(id, file, attempt, 'done', { area: options })).error?.code).toBe('22023')
    expect((await svc.from('client_offer_fields').update({ options }).eq('file_id', file).eq('field', 'area')).error?.code).toBe('23514')
  })

  it('RED: an unticked field and one with no picked option never reach the guide', async () => {
    const { id, file } = await withReadFile()
    expect((await publish(id, file, await revOf(file))).error).toMatchObject({ code: '55000', message: 'tick at least one field first' })
    expect((await tick(id, file, 'lodging', 1)).error).toMatchObject({ code: '55000', message: 'this field has no value to confirm' })
    expect((await tick(id, file, 'plan', 1)).error?.code).toBe('55000')
    expect((await type(id, file, 'lodging', 1, 'Farm house')).error).toMatchObject({ code: '55000', message: 'pick one of the options first' })
    expect((await pick(id, file, 'lodging', 1, 2)).error?.code).toBe('22023')
    expect((await pick(id, file, 'area', 1, 0)).error?.code).toBe('22023')
    // Past the functions, the table itself refuses a value or a tick with nothing picked.
    const lodging = (row: object) => svc.from('client_offer_fields').update(row).eq('file_id', file).eq('field', 'lodging')
    expect((await lodging({ value: 'Farm house' })).error?.code).toBe('23514')
    expect((await lodging({ ticked_at: new Date().toISOString(), ticked_by: actor })).error?.code).toBe('23514')

    await tickNow(id, file, 'dates')
    await publishNow(id, file)
    expect(await guideSees(id)).toEqual([{ field: 'dates', value: '2027-05-06/2027-05-09' }])
    // The same again changes nothing, so it is no new version.
    expect((await publish(id, file, await revOf(file))).error?.code).toBe('FA409')
  })

  it('a scan and a failed reading leave empty fields that can be typed, ticked and published', async () => {
    for (const state of ['no_text', 'failed']) {
      const id = await marked()
      const file = await add(id)
      await readFile(id, file, {}, state)
      must(await type(id, file, 'dates', 0, '--05-06/--05-09'))
      expect((await type(id, file, 'dates', 1, 'in May')).error?.code).toBe('23514')
      await tickNow(id, file, 'dates')
      await publishNow(id, file)
      expect(await guideSees(id)).toEqual([{ field: 'dates', value: '--05-06/--05-09' }])
    }
  })

  it('reading again after a failure never overwrites what a person entered; a file is read once', async () => {
    const id = await marked()
    const file = await add(id)
    await readFile(id, file, {}, 'failed')
    must(await type(id, file, 'area', 0, 'North rivers'))
    await tickNow(id, file, 'area')
    await readFile(id, file, { area: read('South coast'), plan: read('Day 1') })
    expect(await field(file, 'area')).toMatchObject({ value: 'North rivers', typed_by: actor, ticked_by: actor, options: read('South coast') })
    expect(await field(file, 'plan')).toMatchObject({ value: 'Day 1', ticked_at: null })
    expect((await start(id, file)).error?.code).toBe('FA409')
  })
})

describe('a change based on something older is refused', () => {
  it('RED: two people on the same field, and on "Confirm": the second one is refused, nothing is overwritten', async () => {
    const { id, file } = await withReadFile()
    const seen = await revOf(file)
    const both = await Promise.all([type(id, file, 'area', 1, 'North'), type(id, file, 'area', 1, 'West')])
    expect(both.map(r => r.error?.code ?? 'ok').sort()).toEqual(['FA409', 'ok'])
    expect((await tick(id, file, 'area', 1)).error?.code).toBe('FA409')
    await tickNow(id, file, 'dates')
    expect((await publish(id, file, seen)).error?.code).toBe('FA409')
    const at = await revOf(file)
    const confirms = await Promise.all([publish(id, file, at), publish(id, file, at)])
    expect(confirms.map(r => r.error?.code ?? 'ok').sort()).toEqual(['FA409', 'ok'])
    expect((await stateOf(id)).publications).toHaveLength(1)
  })

  it('RED: an older file, a file of another inquiry and a marker that is off are refused', async () => {
    const { id, file } = await withReadFile()
    const other = await withReadFile()
    const newer = await add(id, file)
    must(await svc.rpc('client_offer_mark', { p_inquiry_id: other.id, p_actor: actor, p_on: false }))
    const before = await stateOf(id)
    const tries = await Promise.all([
      type(id, file, 'area', 1, 'x'), pick(id, file, 'lodging', 1, 0), tick(id, file, 'area', 1), publish(id, file, 1), start(id, file),
      type(id, other.file, 'area', 1, 'x'), tick(id, other.file, 'area', 1), publish(id, other.file, 1), start(id, other.file),
      tick(other.id, other.file, 'area', 1), publish(other.id, other.file, 1),
      type(id, newer, 'area', 0, 'x'),   // not read yet: it has no fields
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(12).fill('FA409'))
    expect(await stateOf(id)).toEqual(before)
  })

  it('RED: one reading at a time; an answer of a run given up, or for a replaced file, is refused', async () => {
    const id = await marked()
    const file = await add(id)
    const both = await Promise.all([start(id, file), start(id, file)])
    expect(both.map(r => r.error?.code ?? 'ok').sort()).toEqual(['FA409', 'ok'])
    const first = both.find(r => r.data != null)!.data!
    must(await svc.from('client_offer_readings').update({ started_at: new Date(Date.now() - 4 * 60_000).toISOString() }).eq('file_id', file))
    const second = must(await start(id, file))
    expect((await finish(id, file, first, 'done', { area: read('Old run') })).error?.code).toBe('FA409')
    await add(id, file)
    expect((await finish(id, file, second, 'done', { area: read('Old file') })).error?.code).toBe('FA409')
    expect((await stateOf(id)).fields.filter(f => f.value != null)).toEqual([])
  })
})

describe('a replaced and a removed file', () => {
  it('what reads the same keeps the tick, the pick and the typed value; what changed has no tick', async () => {
    const { id, file } = await withReadFile()
    must(await pick(id, file, 'lodging', 1, 1))
    must(await type(id, file, 'area', 1, 'South coast rivers'))
    must(await type(id, file, 'getting_there', 1, 'We collect them'))
    for (const name of ['dates', 'area', 'lodging', 'getting_there']) await tickNow(id, file, name)
    await publishNow(id, file)
    const published = await guideSees(id)

    const next = await add(id, file)
    await readFile(id, next, { dates: read('2027-05-07/2027-05-10'), area: read('south  coast'), lodging: read('River lodge', 'Farm house') })
    expect(await field(next, 'dates')).toMatchObject({ value: '2027-05-07/2027-05-10', ticked_at: null })
    expect(await field(next, 'area')).toMatchObject({ value: 'South coast rivers', typed_by: actor, ticked_by: actor })
    expect(await field(next, 'lodging')).toMatchObject({ value: 'River lodge', picked: 0, ticked_by: actor })
    expect(await field(next, 'getting_there')).toMatchObject({ value: 'We collect them', typed_by: actor, ticked_by: actor })

    // The guide keeps the version they have, through the new file and a correction, until "Confirm".
    must(await type(id, next, 'area', 1, 'Whole south'))
    expect(await guideSees(id)).toEqual(published)
    await publishNow(id, next)
    expect(await guideSees(id)).toEqual([
      { field: 'area', value: 'Whole south' }, { field: 'lodging', value: 'River lodge' }, { field: 'getting_there', value: 'We collect them' },
    ])
  })

  it.each(['failed', 'no_text'])('nothing is carried into or out of a reading that ended as %s', async (state) => {
    const { id, file } = await withReadFile()
    await tickNow(id, file, 'area')
    const second = await add(id, file)
    await readFile(id, second, {}, state)
    expect((await stateOf(id)).fields.filter(f => f.file_id === second && f.value != null)).toEqual([])
    const third = await add(id, second)
    await readFile(id, third, { area: read('South coast') })
    expect(await field(third, 'area')).toMatchObject({ value: 'South coast', ticked_at: null })
  })

  it('"Remove" ends the guide\'s version, also one from an earlier file; a new file starts from nothing', async () => {
    const { id, file } = await withReadFile()
    await tickNow(id, file, 'area')
    await publishNow(id, file)
    const next = await add(id, file)
    must(await withdraw(id, next))
    expect(await guideSees(id)).toBeNull()
    const third = await add(id)
    await readFile(id, third, { area: read('South coast') })
    expect(await field(third, 'area')).toMatchObject({ value: 'South coast', ticked_at: null })
    expect(await guideSees(id)).toBeNull()
  })

  it('RED: a second current version for the guide is refused by the table itself', async () => {
    const { id, file } = await withReadFile()
    await tickNow(id, file, 'area')
    await publishNow(id, file)
    const { error } = await svc.from('client_offer_publications')
      .insert({ inquiry_id: id, file_id: file, fields: [{ field: 'area', value: 'x' }], published_by: actor })
    expect(error?.code).toBe('23505')
  })
})
