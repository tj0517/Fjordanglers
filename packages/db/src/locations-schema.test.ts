/**
 * FA-A.17 — the tables and functions of locations: what the database itself refuses, the audit row of
 * every write, and that no session (anonymous, an angler, a guide, staff, an admin) reaches any of it.
 * Local stack only. A visible country name exists once, so other tests may hold it: this file's country is
 * created hidden, which also shows that nothing is written about a hidden location.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServiceClient } from './server'
import { COUNTRIES } from './shared/countries'
import { createAnonTestClient, type AnonTestClient } from './testing/anon-client'
import { localPsql } from './testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'

const svc = createServiceClient()
const DENIED = '42501'
const NOBODY = '00000000-0000-4000-8000-000000000000'

let staff: RoleTestUser
let accounts: Record<'angler' | 'guide' | 'staff' | 'admin', RoleTestUser>
let country = ''
let place = ''
const guides: string[] = []

const sql = (query: string) => {
  const r = localPsql(query)
  if (!r.ok) throw new Error(r.err)
  return r.out
}
/** What Postgres answers to a statement it must refuse: the code and the constraint. */
const refusal = (query: string) => {
  const r = localPsql(query)
  expect(r.ok, query).toBe(false)
  return r.err
}
const must = <T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (error != null) throw new Error(error.message)
  return data as NonNullable<T>
}
const auditOf = async (id: string) =>
  must(await svc.from('audit_log').select('table_name, operation, changed_by').eq('record_id', id).order('changed_at'))

beforeAll(async () => {
  const [angler, guide, staffUser, admin] = await Promise.all((['angler', 'guide', 'staff', 'admin'] as const).map(createRoleTestUser))
  accounts = { angler, guide, staff: staffUser, admin }
  staff = staffUser
  country = sql(`insert into public.locations (kind, name, hidden_at) values ('country', 'Denmark', now()) returning id`)
  place = sql(`insert into public.locations (kind, parent_id, name) values ('place', '${country}', 'Test fjord') returning id`)
  for (const name of ['One', 'Two']) {
    guides.push(must(await svc.from('guides').insert({ full_name: `FA-A.17 ${name}`, country: 'Norway', languages: [], fish_expertise: [] }).select('id').single()).id)
  }
})
afterAll(async () => {
  const mine = `(select id from public.locations where id = '${country}' or parent_id = '${country}')`
  sql(`delete from public.audit_log where record_id in ${mine}
         or (table_name in ('location_field_values', 'location_fact_runs') and new_data->>'location_id' in (select id::text from public.locations where id = '${country}' or parent_id = '${country}'));
       delete from public.location_fact_runs where location_id in ${mine};
       delete from public.location_field_values where location_id in ${mine};
       delete from public.location_guides where location_id in ${mine};
       delete from public.locations where parent_id = '${country}';
       delete from public.locations where id = '${country}';
       delete from public.guides where id in ('${guides.join("','")}')`)
  await Promise.all(Object.values(accounts).map(a => a.remove()))
})

describe('RED: the database refuses', () => {
  it('a second confirmed value of one field', () => {
    const value = `insert into public.location_field_values (location_id, field_key, value, state, source_kind, decided_at)
                   values ('${place}', 'waters', '"Lake"', 'confirmed', 'person', now())`
    sql(value)
    expect(refusal(value)).toMatch(/23505.*location_field_values_one_confirmed/)
  })

  it('a second first choice in one location, and the same guide twice', () => {
    sql(`insert into public.location_guides (location_id, guide_id, rank) values ('${place}', '${guides[0]}', 1)`)
    expect(refusal(`insert into public.location_guides (location_id, guide_id, rank) values ('${place}', '${guides[1]}', 1)`))
      .toMatch(/23505.*location_guides_one_per_rank/)
    expect(refusal(`insert into public.location_guides (location_id, guide_id, rank) values ('${place}', '${guides[0]}', 2)`))
      .toMatch(/23505.*location_guides_pkey/)
    sql(`delete from public.location_guides where location_id = '${place}'`)
  })

  it('a place under a place, a place without a country, a country under a country', () => {
    expect(refusal(`insert into public.locations (kind, parent_id, name) values ('place', '${place}', 'Bay of the fjord')`))
      .toMatch(/23503.*locations_parent_is_country/)
    expect(refusal(`insert into public.locations (kind, name) values ('place', 'Nowhere')`)).toMatch(/23514.*locations_place_has_country/)
    expect(refusal(`insert into public.locations (kind, parent_id, name) values ('country', '${country}', 'Norway')`))
      .toMatch(/23514.*locations_place_has_country/)
  })

  it('a duplicate visible name under one country, ignoring case; a hidden name is free again', () => {
    expect(refusal(`insert into public.locations (kind, parent_id, name) values ('place', '${country}', 'TEST Fjord')`))
      .toMatch(/23505.*locations_one_place/)
    sql(`insert into public.locations (kind, parent_id, name, hidden_at) values ('place', '${country}', 'Test fjord', now())`)
  })

  it('the same country twice', () => {
    const add = `insert into public.locations (kind, name) values ('country', 'Finland')`
    expect(refusal(`begin; ${add} on conflict do nothing; ${add}; rollback`))
      .toMatch(/23505.*locations_one_country/)
  })

  it('a country that is not one of COUNTRIES, a blank name, spaces around it, two lines', () => {
    expect(refusal(`insert into public.locations (kind, name) values ('country', 'Atlantis')`)).toMatch(/23514.*locations_country_check/)
    for (const name of [`''`, `' Lake'`, `E'a\\nb'`, `repeat('x', 101)`]) {
      expect(refusal(`insert into public.locations (kind, parent_id, name) values ('place', '${country}', ${name})`)).toMatch(/23514.*locations_name_shape/)
    }
  })

  it('a value read from a conversation without its message or its quote', () => {
    for (const [ref, quote] of [['null', `'words'`], [`'m1'`, 'null'], [`'m1'`, `' '`]]) {
      expect(refusal(`insert into public.location_field_values (location_id, field_key, value, state, source_kind, source_ref, source_quote)
                      values ('${place}', 'pitfalls', '"x"', 'proposed', 'conversation', ${ref}, ${quote})`))
        .toMatch(/23514.*location_field_values_source_named/)
    }
  })

  it('the list of countries in the constraint equals COUNTRIES', () => {
    const definition = sql(`select pg_get_constraintdef(oid) from pg_constraint where conname = 'locations_country_check'`)
    const names = [...definition.matchAll(/'([^']+)'::text/g)].map(m => m[1]).filter(name => name !== 'country')
    expect(names.sort()).toEqual([...COUNTRIES].sort())
  })
})

describe('the functions', () => {
  it('RED: without a person nothing is decided, and a hidden location takes no writes', async () => {
    const nobody = null as unknown as string
    const tries = await Promise.all([
      svc.rpc('location_create', { p_name: 'X', p_actor: nobody, p_parent_id: country }),
      svc.rpc('location_hide', { p_id: place, p_actor: nobody }),
      svc.rpc('location_guides_set', { p_location_id: place, p_guide_ids: [], p_expected: [], p_actor: nobody }),
      svc.rpc('location_field_add', { p_location_id: place, p_field_key: 'pitfalls', p_value: 'x', p_actor: nobody }),
      svc.rpc('location_fact_run_start', { p_location_id: place, p_actor: nobody }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(5).fill('22023'))

    const p_actor = staff.id
    const hidden = await Promise.all([
      svc.rpc('location_create', { p_name: 'X', p_actor, p_parent_id: country }),
      svc.rpc('location_guides_set', { p_location_id: country, p_guide_ids: [guides[0]], p_expected: [], p_actor }),
      svc.rpc('location_field_add', { p_location_id: country, p_field_key: 'pitfalls', p_value: 'x', p_actor }),
      svc.rpc('location_field_propose', { p_location_id: country, p_field_key: 'pitfalls', p_value: 'x', p_source_ref: 'm', p_source_quote: 'x y z' }),
      svc.rpc('location_fact_run_start', { p_location_id: country, p_actor }),
    ])
    expect(hidden.map(t => t.error?.code)).toEqual(Array(5).fill('P0002'))
  })

  it('guides: the order given is the rank; a list changed meanwhile is refused; each change is audited', async () => {
    const p_actor = staff.id
    const set = (p_guide_ids: string[], p_expected: string[]) => svc.rpc('location_guides_set', { p_location_id: place, p_guide_ids, p_expected, p_actor })
    const now = async () => must(await svc.from('location_guides').select('guide_id, rank').eq('location_id', place).order('rank')).map(g => g.guide_id)
    expect((await set([guides[1], guides[0]], [])).error).toBeNull()
    expect(await now()).toEqual([guides[1], guides[0]])
    expect((await set([guides[0]], [])).error?.code).toBe('55000')
    expect((await set([guides[0], guides[0]], [guides[1], guides[0]])).error?.code).toBe('23505')
    expect(await now()).toEqual([guides[1], guides[0]])
    expect((await set([], [guides[1], guides[0]])).error).toBeNull()
    expect((await auditOf(place)).filter(a => a.table_name === 'location_guides')).toEqual(Array(2).fill({ table_name: 'location_guides', operation: 'UPDATE', changed_by: p_actor }))
  })

  it('a run is recorded, ends once, and refuses a failure without a reason', async () => {
    const id = must(await svc.rpc('location_fact_run_start', { p_location_id: place, p_actor: staff.id }))
    const finish = (over: object = {}) => svc.rpc('location_fact_run_finish', {
      p_id: id, p_status: 'done', p_messages_found: 5, p_messages_read: 5, p_proposals_written: 1, p_proposals_dropped: 0,
      p_input_tokens: 1200, p_output_tokens: 300, p_cost_micros: 5400, p_model: 'claude-sonnet-5-5', ...over,
    })
    expect((await finish({ p_status: 'failed' })).error?.code).toBe('23514')
    expect((await finish({ p_messages_read: 6 })).error?.code).toBe('23514')
    expect((await finish()).error).toBeNull()
    expect((await finish()).error?.code).toBe('55000')
    expect(await auditOf(id)).toEqual(['INSERT', 'UPDATE'].map(operation => ({ table_name: 'location_fact_runs', operation, changed_by: staff.id })))
  })
})

describe('RED: no session reaches the tables or the functions', () => {
  const signedIn = async (login: RoleTestUser): Promise<AnonTestClient> => {
    const c = createAnonTestClient()
    const { error } = await c.auth.signInWithPassword({ email: login.email, password: login.password })
    if (error != null) throw new Error(`sign-in failed: ${error.message}`)
    return c
  }

  it.each(['nobody signed in', 'angler', 'guide', 'staff', 'admin'] as const)('%s', async (who) => {
    const c = who === 'nobody signed in' ? createAnonTestClient() : await signedIn(accounts[who])
    const run = { p_id: NOBODY, p_status: 'done', p_messages_found: 0, p_messages_read: 0, p_proposals_written: 0, p_proposals_dropped: 0, p_input_tokens: 0, p_output_tokens: 0, p_cost_micros: 0 }
    const p_actor = staff.id
    const tries = await Promise.all([
      ...(['locations', 'location_field_values', 'location_guides', 'location_fact_runs'] as const).flatMap(table => [
        c.from(table).select('*').limit(1),
        c.from(table).delete().eq(table === 'locations' ? 'id' : 'location_id', place),
      ]),
      c.from('locations').insert({ kind: 'country', name: 'Norway' }),
      c.from('locations').update({ name: 'Mine' }).eq('id', place),
      c.from('location_field_values').insert({ location_id: place, field_key: 'waters', value: 'x', state: 'proposed', source_kind: 'person' }),
      c.from('location_field_values').update({ value: 'x' }).eq('location_id', place),
      c.from('location_guides').insert({ location_id: place, guide_id: guides[0], rank: 1 }),
      c.from('location_guides').update({ rank: 2 }).eq('location_id', place),
      c.from('location_fact_runs').insert({ location_id: place }),
      c.from('location_fact_runs').update({ status: 'failed' }).eq('location_id', place),
      c.rpc('location_require_actor', { p_actor }),
      c.rpc('location_require_visible', { p_id: place }),
      c.rpc('location_create', { p_name: 'X', p_actor, p_parent_id: country }),
      c.rpc('location_hide', { p_id: place, p_actor }),
      c.rpc('location_guides_set', { p_location_id: place, p_guide_ids: [], p_expected: [], p_actor }),
      c.rpc('location_field_propose', { p_location_id: place, p_field_key: 'waters', p_value: 'x', p_source_ref: 'm', p_source_quote: 'x' }),
      c.rpc('location_field_set_state', { p_id: NOBODY, p_state: 'confirmed', p_actor }),
      c.rpc('location_field_lock', { p_id: NOBODY, p_actor, p_states: ['proposed'] }),
      c.rpc('location_field_confirm', { p_id: NOBODY, p_actor }),
      c.rpc('location_field_correct', { p_id: NOBODY, p_value: 'x', p_actor }),
      c.rpc('location_field_reject', { p_id: NOBODY, p_actor }),
      c.rpc('location_field_withdraw', { p_id: NOBODY, p_actor }),
      c.rpc('location_field_add', { p_location_id: place, p_field_key: 'waters', p_value: 'x', p_actor }),
      c.rpc('location_fact_run_start', { p_location_id: place, p_actor }),
      c.rpc('location_fact_run_finish', run),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(tries.length).fill(DENIED))
  })

  it('the list above names every location function there is, and each runs with an empty search_path as its caller', () => {
    const rows = sql(`select p.proname || ' ' || p.prosecdef || ' ' || coalesce(array_to_string(p.proconfig, ','), '') from pg_proc p
                      where p.pronamespace = 'public'::regnamespace and p.proname like 'location\\_%' order by 1`).split('\n')
    expect(rows).toHaveLength(15)
    for (const row of rows) expect(row).toMatch(/^\w+ false search_path=""$/)
  })
})
