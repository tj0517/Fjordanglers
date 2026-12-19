/**
 * FA-A.10 — guide field values and the price list against the real local database: the rules, the
 * audit row in the same transaction, the seed, and who can reach the tables.
 *
 * Local stack only (safety fuse in apps/web/src/tests/setup.ts). Own guides and users with fixed
 * ids / a unique e-mail prefix, removed before and after. DDL for the forced audit failure goes
 * through psql; its trigger fires only for this file's own actor.
 */
import { spawnSync } from 'node:child_process'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createServiceClient } from '../server'
import { createAnonTestClient, type AnonTestClient } from '../testing/anon-client'
import { confirmGuideField, correctGuideField, proposeGuideField, readGuideFields, rejectGuideField } from './fields'
import {
  confirmPriceEntry, correctPriceEntry, proposePriceEntry, readPriceList, rejectPriceEntry, type PriceEntryContent,
} from './price-list'
import { seedGuideFieldsFromOldColumns } from './seed-from-old-columns'
import { seedRefusal } from './seed-guard'

const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'
const GUIDE = 'a1000000-0000-4000-8000-000000000001'
const SEED_GUIDE = 'a1000000-0000-4000-8000-000000000002'
const GUIDES = [GUIDE, SEED_GUIDE]
const EMAIL_PREFIX = 'fa-a10-'
const PASSWORD = 'fa-a10-test-password'
const WHATSAPP = { kind: 'conversation', ref: 'whatsapp:msg-1', quote: 'we start early Nov' } as const
const TABLES = ['guide_field_values', 'guide_price_entries', 'guide_price_entry_prices'] as const

const svc = createServiceClient()
let staff = ''
let guideUser = ''

function psql(sql: string) {
  const r = spawnSync('psql', [PG_URL, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', sql], { encoding: 'utf8' })
  if (r.error != null) throw new Error(`psql could not be started (${r.error.message})`)
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr }
}

function mustRun(sql: string): string {
  const r = psql(sql)
  if (!r.ok) throw new Error(r.err)
  return r.out
}

// The trigger goes with its function: a DROP TRIGGER here locks every auth table too (Supabase's
// supautils), which deadlocks with another test file creating an account.
const DROP_FAILING_AUDIT = 'drop function if exists public.fa_a10_audit_fails() cascade;'

async function cleanup() {
  mustRun(DROP_FAILING_AUDIT)
  const ids = GUIDES.map(id => `'${id}'`).join(',')
  mustRun(`delete from public.audit_log where (table_name in ('guide_field_values', 'guide_price_entries') and new_data->>'guide_id' in (${ids}))
             or (table_name = 'guides' and record_id in (${ids}))`)
  mustRun(`delete from public.guides where id in (${ids})`)
  mustRun(`delete from public.audit_log where table_name = 'guides' and record_id in (${ids})`)
  mustRun(`delete from auth.users where email like '${EMAIL_PREFIX}%'`)
}

async function createUser(name: string): Promise<string> {
  const { data, error } = await svc.auth.admin.createUser({ email: `${EMAIL_PREFIX}${name}@example.test`, password: PASSWORD, email_confirm: true })
  if (error != null) throw error
  return data.user.id
}

async function audit(recordId: string) {
  const { data, error } = await svc.from('audit_log')
    .select('table_name, operation, old_data, new_data, changed_by').eq('record_id', recordId).order('changed_at')
  if (error != null) throw error
  return data
}

async function propose(value: unknown, source: Parameters<typeof proposeGuideField>[0]['source'] = WHATSAPP, key: 'base' | 'max_anglers' = 'base') {
  const id = await proposeGuideField({ guideId: GUIDE, key, value, source, actorId: null })
  if (id == null) throw new Error('expected a new proposal')
  return id
}

const base = async () => (await readGuideFields(GUIDE)).base

beforeAll(async () => {
  await cleanup()
  staff = await createUser('staff')
  guideUser = await createUser('guide')
  const { error } = await svc.from('guides').insert([
    { id: GUIDE, full_name: 'FA-A.10 test guide', country: 'New Zealand', user_id: guideUser, languages: [], fish_expertise: [] },
    {
      id: SEED_GUIDE, full_name: 'FA-A.10 seed guide', country: 'Atlantis', city: 'Taupō', languages: ['English'],
      fish_expertise: ['Brown Trout', 'Rainbow Trout'], boat_type: 'drift_boat', boat_length_m: 5.5,
    },
  ])
  if (error != null) throw error
})
afterAll(cleanup)

beforeEach(() => {
  mustRun(`delete from public.guide_field_values where guide_id in ('${GUIDE}', '${SEED_GUIDE}');
           delete from public.guide_price_entries where guide_id = '${GUIDE}'`)
})

describe('field values', () => {
  it('RED: the database rejects a second confirmed value for the same guide and field', async () => {
    await confirmGuideField(await propose('Taupō'), staff)
    const r = psql(`insert into public.guide_field_values (guide_id, field_key, value, state, source_kind, decided_at)
                    values ('${GUIDE}', 'base', '"Tūrangi"', 'confirmed', 'person', now())`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('23505')
    expect(r.err).toContain('guide_field_values_one_confirmed')
    expect((await base()).confirmed?.value).toBe('Taupō')
  })

  it('confirm writes the value and an audit row with the person', async () => {
    const id = await propose('Taupō')
    await confirmGuideField(id, staff)

    const { confirmed, proposed } = await base()
    expect(confirmed).toMatchObject({ id, value: 'Taupō', decidedBy: staff, sourceKind: 'conversation', sourceRef: WHATSAPP.ref, sourceQuote: WHATSAPP.quote })
    expect(proposed).toEqual([])
    expect(await audit(id)).toMatchObject([
      { operation: 'INSERT', changed_by: null, new_data: { state: 'proposed' } },
      { operation: 'UPDATE', changed_by: staff, old_data: { state: 'proposed' }, new_data: { state: 'confirmed', value: 'Taupō' } },
    ])
  })

  it('a newer confirmation keeps the previous value, with who confirmed it, as history; other proposals wait', async () => {
    const first = await propose('Taupō')
    const second = await propose('Tūrangi', { ...WHATSAPP, ref: 'whatsapp:msg-2' })
    const third = await propose('Rotorua', { ...WHATSAPP, ref: 'whatsapp:msg-3' })
    await confirmGuideField(first, staff)
    await confirmGuideField(second, staff)

    const field = await base()
    expect(field.confirmed?.id).toBe(second)
    expect(field.history).toMatchObject([{ id: first, state: 'superseded', decidedBy: staff }])
    expect(field.history[0].supersededAt).not.toBeNull()
    expect(field.proposed.map(p => p.id)).toEqual([third])
    expect((await audit(first)).at(-1)).toMatchObject({ changed_by: staff, new_data: { state: 'superseded' } })
  })

  it('correct confirms a new value typed by the person, from a proposal and from a confirmed value', async () => {
    const proposal = await propose('Taupo')
    const corrected = await correctGuideField(proposal, ' Taupō ', staff)
    expect((await base()).confirmed).toMatchObject({ id: corrected, value: 'Taupō', sourceKind: 'person', correctsId: proposal, decidedBy: staff })

    const again = await correctGuideField(corrected, 'Tūrangi', staff)
    const field = await base()
    expect(field.confirmed?.id).toBe(again)
    expect(field.history.map(h => [h.id, h.state])).toEqual([[proposal, 'rejected'], [corrected, 'superseded']])
    expect(await audit(again)).toMatchObject([{ operation: 'INSERT', changed_by: staff, new_data: { value: 'Tūrangi', state: 'confirmed' } }])
  })

  it('correct with the same value is a plain confirmation', async () => {
    const id = await propose('Taupō')
    expect(await correctGuideField(id, 'Taupō', staff)).toBe(id)
    expect((await base()).confirmed?.id).toBe(id)
  })

  it('a decision is made once, by a person, about a row that exists', async () => {
    const id = await propose('Taupō')
    await rejectGuideField(id, staff)
    await expect(confirmGuideField(id, staff)).rejects.toMatchObject({ code: 'already_decided' })
    await expect(rejectGuideField(id, staff)).rejects.toMatchObject({ code: 'already_decided' })
    await expect(confirmGuideField('a1000000-0000-4000-8000-0000000000ff', staff)).rejects.toMatchObject({ code: 'not_found' })
    const { error } = await svc.rpc('guide_field_confirm', { p_id: id, p_actor: null as unknown as string })
    expect(error?.code).toBe('22023')
  })

  it('a value the field cannot hold is refused before the database', async () => {
    await expect(propose(0, WHATSAPP, 'max_anglers')).rejects.toMatchObject({ code: 'invalid' })
    const id = await propose('Taupō')
    await expect(correctGuideField(id, '', staff)).rejects.toMatchObject({ code: 'invalid' })
    expect((await base()).proposed.map(p => p.id)).toEqual([id])
  })

  it('a known value is not proposed twice; a rejected one returns only from another message', async () => {
    const id = await propose('Taupō')
    const again = (ref: string) => proposeGuideField({ guideId: GUIDE, key: 'base', value: 'Taupō', source: { ...WHATSAPP, ref }, actorId: null })
    expect(await again('whatsapp:msg-2')).toBeNull()
    await rejectGuideField(id, staff)
    expect(await again(WHATSAPP.ref)).toBeNull()
    expect(await again('whatsapp:msg-2')).not.toBeNull()
  })
})

describe('RED: a failing audit write leaves nothing changed', () => {
  beforeEach(() => {
    mustRun(`create or replace function public.fa_a10_audit_fails() returns trigger language plpgsql as
               $$ begin raise exception 'audit_log is down (FA-A.10 test)'; end $$;
             create trigger fa_a10_audit_fails before insert on public.audit_log
               for each row when (new.changed_by = '${staff}') execute function public.fa_a10_audit_fails()`)
  })
  afterEach(() => { mustRun(DROP_FAILING_AUDIT) })

  it('confirm, correct and reject of a field value', async () => {
    const id = await propose('Taupō')
    const before = await base()
    for (const attempt of [() => confirmGuideField(id, staff), () => correctGuideField(id, 'Tūrangi', staff), () => rejectGuideField(id, staff)]) {
      await expect(attempt()).rejects.toThrow('audit_log is down')
      expect(await base()).toEqual(before)
    }
  })

  it('confirm, correct and reject of a price-list entry', async () => {
    const id = await proposePriceEntry({ guideId: GUIDE, entry: FULL_DAY, source: WHATSAPP, actorId: null }) ?? ''
    const before = await readPriceList(GUIDE)
    const other = { ...FULL_DAY, name: 'Half day' }
    for (const attempt of [() => confirmPriceEntry({ guideId: GUIDE, entryId: id, actorId: staff }), () => correctPriceEntry({ guideId: GUIDE, entryId: id, entry: other, actorId: staff }), () => rejectPriceEntry(id, staff)]) {
      await expect(attempt()).rejects.toThrow('audit_log is down')
      expect(await readPriceList(GUIDE)).toEqual(before)
    }
  })
})

const FULL_DAY: PriceEntryContent = {
  name: 'Full day', areaId: null, currency: 'NZD', validFrom: '2026-09-01', validTo: null,
  prices: [{ anglers: 2, priceCents: 110_000 }, { anglers: 3, priceCents: 120_000 }],
}

describe('price list', () => {
  const proposeEntry = async (entry = FULL_DAY, ref = 'whatsapp:msg-1') =>
    proposePriceEntry({ guideId: GUIDE, entry, source: { ...WHATSAPP, ref }, actorId: null })

  it('an entry keeps its prices per number of anglers and is confirmed as a whole', async () => {
    const id = await proposeEntry() ?? ''
    await confirmPriceEntry({ guideId: GUIDE, entryId: id, actorId: staff })
    expect(await readPriceList(GUIDE)).toMatchObject([{ ...FULL_DAY, id, state: 'confirmed', decidedBy: staff, sourceRef: 'whatsapp:msg-1' }])
    expect(await audit(id)).toMatchObject([
      { operation: 'INSERT', new_data: { prices: { 2: 110_000, 3: 120_000 } } },
      { operation: 'UPDATE', changed_by: staff, new_data: { state: 'confirmed' } },
    ])
  })

  it('adding a number of anglers is a correction: the old entry stays as history', async () => {
    const id = await proposeEntry() ?? ''
    await confirmPriceEntry({ guideId: GUIDE, entryId: id, actorId: staff })
    const prices = [...FULL_DAY.prices, { anglers: 4, priceCents: 130_000 }]
    const next = await correctPriceEntry({ guideId: GUIDE, entryId: id, entry: { ...FULL_DAY, prices }, actorId: staff })
    expect(await readPriceList(GUIDE)).toMatchObject([
      { id, state: 'superseded', prices: FULL_DAY.prices },
      { id: next, state: 'confirmed', correctsId: id, sourceKind: 'person', prices },
    ])
    expect(await audit(next)).toMatchObject([{ changed_by: staff, new_data: { state: 'confirmed', prices: { 4: 130_000 } } }])
  })

  it('the same entry is not proposed twice, nor again after a rejection from the same source', async () => {
    const id = await proposeEntry() ?? ''
    expect(await proposeEntry(FULL_DAY, 'whatsapp:msg-2')).toBeNull()
    await rejectPriceEntry(id, staff)
    expect(await proposeEntry()).toBeNull()
    expect(await proposeEntry({ ...FULL_DAY, prices: [{ anglers: 2, priceCents: 115_000 }] })).not.toBeNull()
  })

  it.each([
    ['no prices', { prices: [] }],
    ['a fraction of a cent', { prices: [{ anglers: 2, priceCents: 1100.5 }] }],
    ['two prices for 2 anglers', { prices: [{ anglers: 2, priceCents: 1 }, { anglers: 2, priceCents: 2 }] }],
    ['a currency that is not ISO', { currency: 'nz$' }],
    ['an end before the start', { validTo: '2026-08-01' }],
  ])('refuses %s', async (_name, wrong) => {
    await expect(proposeEntry({ ...FULL_DAY, ...wrong })).rejects.toMatchObject({ code: 'invalid' })
  })

  it('RED: the database itself refuses an entry without prices and a price that is not a whole positive number', () => {
    const call = (prices: string) => psql(`select public.guide_price_entry_propose('${GUIDE}', 'Full day', 'NZD', '${prices}', 'person')`)
    for (const prices of ['{}', '[]', '{"2": 0}', '{"2": 1100.5}', '{"0": 1100}']) expect(call(prices).ok, prices).toBe(false)
  })
})

describe('seed from the old columns', () => {
  it('proposes what the columns say; a second run proposes nothing, also after a rejection and a correction', async () => {
    const first = await seedGuideFieldsFromOldColumns([SEED_GUIDE])
    expect(first).toEqual({ guides: 1, proposed: 5, skipped: 0, unusable: { 'guides.country': 1 } })

    const fields = await readGuideFields(SEED_GUIDE)
    expect(fields.wading_or_boat.proposed).toMatchObject([{ value: 'Boat: drift boat, 5.5 m', sourceKind: 'old_column', sourceRef: 'guides.boat_*', decidedBy: null }])
    expect(fields.species.proposed[0].value).toBe('Brown Trout, Rainbow Trout')

    await rejectGuideField(fields.base.proposed[0].id, staff)
    await correctGuideField(fields.species.proposed[0].id, 'Brown trout', staff)
    await confirmGuideField(fields.languages.proposed[0].id, staff)

    expect(await seedGuideFieldsFromOldColumns([SEED_GUIDE])).toEqual({ guides: 1, proposed: 0, skipped: 5, unusable: { 'guides.country': 1 } })
    expect((await readGuideFields(SEED_GUIDE)).base.proposed).toEqual([])
  })

  it.each([
    ['a remote URL without the flag', 'https://example.supabase.co', [], 'not local'],
    ['a local name inside a remote host', 'https://localhost.example.com', [], 'not local'],
    ['something that is not a URL', '127.0.0.1', [], 'not local'],
    ['no URL at all', undefined, ['--allow-remote'], 'must be set'],
  ])('RED: the script refuses %s', (_name, url, args, reason) => {
    expect(seedRefusal({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: 'x' }, args)).toContain(reason)
  })

  it('the script runs locally, and remotely only with the flag', () => {
    const env = (url: string) => ({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: 'x' })
    expect(seedRefusal(env('http://127.0.0.1:58421'), [])).toBeNull()
    expect(seedRefusal(env('https://example.supabase.co'), ['--allow-remote'])).toBeNull()
  })
})

describe('RED: no session and no public key reaches the tables or the functions', () => {
  async function signedIn(email: string, password: string): Promise<AnonTestClient> {
    const client = createAnonTestClient()
    const { error } = await client.auth.signInWithPassword({ email, password })
    if (error != null) throw error
    return client
  }

  it.each([
    ['anonymous', async () => createAnonTestClient()],
    ['admin@seed.test', () => signedIn('admin@seed.test', 'seed-admin-password-2026')],
    ['a guide, about their own data', () => signedIn(`${EMAIL_PREFIX}guide@example.test`, PASSWORD)],
  ])('%s', async (_who, connect) => {
    const valueId = await propose('Taupō')
    await proposePriceEntry({ guideId: GUIDE, entry: FULL_DAY, source: WHATSAPP, actorId: null })
    const entryId = (await readPriceList(GUIDE))[0].id
    const client = await connect()

    for (const table of TABLES) {
      const read = await client.from(table).select('*')
      expect(read.data ?? [], table).toEqual([])
      expect(read.error?.code, table).toBe('42501')
    }
    const common = { guide_id: GUIDE, state: 'proposed', source_kind: 'person' }
    const writes = [
      await client.from('guide_field_values').insert({ ...common, field_key: 'base', value: 'X' }),
      await client.from('guide_price_entries').insert({ ...common, name: 'X', currency: 'NZD' }),
      await client.from('guide_price_entry_prices').insert({ entry_id: entryId, anglers: 9, price_cents: 1 }),
      await client.rpc('guide_field_confirm', { p_id: valueId, p_actor: staff }),
      await client.rpc('guide_price_entry_reject', { p_id: entryId, p_actor: staff }),
    ]
    expect(writes.map(w => w.error?.code)).toEqual(Array(5).fill('42501'))
    expect((await base()).confirmed).toBeNull()
  })

  it('RLS holds on its own: with the table privileges granted back, still 0 rows and a refused insert', async () => {
    await propose('Taupō')
    await proposePriceEntry({ guideId: GUIDE, entry: FULL_DAY, source: WHATSAPP, actorId: null })
    for (const role of ['anon', 'authenticated']) {
      const asRole = `begin; grant all on ${TABLES.map(t => `public.${t}`).join(', ')} to ${role}; set local role ${role};`
      const counts = mustRun(`${asRole} select ${TABLES.map(t => `(select count(*) from public.${t})`).join(', ')}; rollback`)
      expect(counts, role).toBe('0|0|0')
      const insert = psql(`${asRole} insert into public.guide_field_values (guide_id, field_key, value, state, source_kind) values ('${GUIDE}', 'base', '"X"', 'proposed', 'person'); rollback`)
      expect(insert.err, role).toContain('violates row-level security policy')
    }
  })
})
