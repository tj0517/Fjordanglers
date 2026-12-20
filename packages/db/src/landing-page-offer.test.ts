/**
 * FA-A.31 — a page at /<hub>/<slug> linked to an offer: what the database itself holds, whoever calls.
 * Straight to the local Postgres with psql (the setup file refuses any other database); every case is
 * one transaction that is rolled back.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { localPsql } from './testing/guide-facts'

const MIGRATION = readFileSync(
  resolve(__dirname, '../../../supabase/migrations/20261219180000_fa_a31_hub_page_offer.sql'), 'utf8',
)
const ACTOR = '00000000-0000-4000-8000-0000000000a1'
const OFFER = `(select id from public.experience_pages where status = 'active' order by slug limit 1)`

/** Asks for a visible hub page on purpose: the function must make a hidden page of kind `page` anyway. */
const create = (slug: string, offer = 'null', sections = `'[]'`, waters = `'[]'`) => `
  select public.landing_page_create(
    jsonb_build_object('hub_slug', 'patagonia', 'slug', '${slug}', 'h1', 'Test ${slug}', 'meta_title', 'Test', 'meta_description', 'Test', 'visible', true, 'kind', 'hub', 'experience_id', ${offer}),
    ${sections}::jsonb, ${waters}::jsonb, '${ACTOR}') is not null;`
const idOf = (slug: string) => `(select id from public.landing_pages where hub_slug = 'patagonia' and slug = '${slug}')`
const publish = (slug: string) => `update public.landing_pages set visible = true where id = ${idOf(slug)};`
const hide = (slug: string) => `update public.landing_pages set visible = false where id = ${idOf(slug)};`
const remove = (slug: string) => `select public.landing_page_delete(${idOf(slug)}, '${ACTOR}');`
const run = (sql: string) => localPsql(`begin; ${sql} rollback;`)
const last = (out: string) => out.split('\n').at(-1)

describe('the offer of a page', () => {
  it('any number of hidden pages per offer, and one public one', () => {
    const r = run(`${create('a', OFFER)}${create('b', OFFER)}${publish('a')}
      select count(*) || ' ' || count(*) filter (where visible) from public.landing_pages where kind = 'page' and experience_id = ${OFFER};`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('2 1')
  })

  it('RED: a second public page of the same offer', () => {
    const r = run(`${create('a', OFFER)}${create('b', OFFER)}${publish('a')}${publish('b')}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('landing_pages_one_public_page_per_offer')
  })

  it('after the first is hidden, the second may be public', () => {
    expect(run(`${create('a', OFFER)}${create('b', OFFER)}${publish('a')}${hide('a')}${publish('b')}`)).toMatchObject({ ok: true, err: '' })
  })

  it('RED: a second experience page of one offer, and a hub page with an offer', () => {
    const insert = (kind: string) => `insert into public.landing_pages (kind, hub_slug, h1, meta_title, meta_description, experience_id) values ('${kind}', 'patagonia', 'x', 'x', 'x', ${OFFER});`
    expect(run(insert('experience') + insert('experience')).err).toContain('landing_pages_one_experience_page_per_offer')
    expect(run(`update public.landing_pages set experience_id = ${OFFER} where kind = 'hub' and hub_slug = 'patagonia';`).err).toContain('landing_pages_kind_shape')
  })
})

describe('what the public reads', () => {
  const seen = (slug: string) => `set local role anon;
    select (select count(*) from public.landing_pages where slug = '${slug}') || ' '
        || (select count(*) from public.landing_sections where type = 'fa_a31_test'); reset role;`
  const SECTION = `'[{"type":"fa_a31_test","position":0}]'`

  it('a public linked page with its sections while the offer is active; neither once it is archived', () => {
    const r = run(`${create('a', OFFER, SECTION)}${seen('a')}${publish('a')}${seen('a')}
      update public.experience_pages set status = 'archived' where id = (select experience_id from public.landing_pages where slug = 'a' and hub_slug = 'patagonia');${seen('a')}`)
    expect(r.err).toBe('')
    expect(r.out.split('\n')).toEqual(['t', '0 0', '1 1', '0 0'])
  })

  it('a public page without an offer', () => {
    expect(last(run(`${create('a', 'null', SECTION)}${publish('a')}${seen('a')}`).out)).toBe('1 1')
  })
})

describe('addresses of deleted pages', () => {
  const retired = `select count(*) from public.landing_retired_addresses where hub_slug = 'patagonia' and slug = 'a';`

  it('kept only for a page that had been public, and gone once a page is public there again', () => {
    const r = run(`${create('a')}${remove('a')}${retired}
      ${create('a')}${publish('a')}${hide('a')}${remove('a')}${retired}
      ${create('a')}${retired}${publish('a')}${retired}`)
    expect(r.err).toBe('')
    expect(r.out.split('\n')).toEqual(['t', 't', '0', 't', 't', '1', 't', '1', '0'])
  })

  it('the first publication keeps its date when the page is hidden and shown again', () => {
    const r = run(`${create('a')}select first_published_at is null from public.landing_pages where id = ${idOf('a')};${publish('a')}
      update public.landing_pages set first_published_at = '2026-01-01' where id = ${idOf('a')};${hide('a')}${publish('a')}
      select first_published_at::date from public.landing_pages where id = ${idOf('a')};`)
    expect(r.out.split('\n')).toEqual(['t', 't', '2026-01-01'])
  })

  it('the public reads the address', () => {
    const r = run(`insert into public.landing_retired_addresses (hub_slug, slug) values ('patagonia', 'a');
      set local role anon; select hub_slug || '/' || slug from public.landing_retired_addresses where slug = 'a';`)
    expect(last(r.out)).toBe('patagonia/a')
  })

  it.each(['anon', 'authenticated'])('RED: %s neither reads the date nor writes', (role) => {
    const as = (sql: string) => run(`insert into public.landing_retired_addresses (hub_slug, slug) values ('patagonia', 'a'); set local role ${role}; ${sql}`)
    for (const sql of [
      'select retired_at from public.landing_retired_addresses;',
      `insert into public.landing_retired_addresses (hub_slug, slug) values ('patagonia', 'b');`,
      `update public.landing_retired_addresses set slug = 'b';`,
      'delete from public.landing_retired_addresses;',
    ]) expect(as(sql).err).toContain('permission denied for table landing_retired_addresses')
  })
})

describe('landing_page_create', () => {
  it('makes a hidden page of kind page whatever the input says, with sections, waters and an audit row', () => {
    const r = run(`
      insert into public.map_waters (name, osm_name, kind, osm_ref, geometry, marker_lng, marker_lat)
        values ('Test water', 'Test water', 'river', 'way/999999999', '{"type":"GeometryCollection","geometries":[{}]}', 1, 1);
      ${create('a', OFFER, `'[{"type":"faq","position":0,"heading":"Q"},{"type":"offer_prices","position":1,"visible":false}]'`,
        `(select jsonb_agg(jsonb_build_object('water_id', id, 'position', 0)) from public.map_waters where name = 'Test water')`)}
      select kind || ' ' || visible || ' ' || (first_published_at is null) from public.landing_pages where id = ${idOf('a')};
      select string_agg(type || ':' || visible || ':' || background, ',' order by position) from public.landing_sections where page_id = ${idOf('a')};
      select count(*) from public.map_water_pages where page_id = ${idOf('a')};
      select operation || ' ' || (new_data->'sections') || ' ' || (changed_by = '${ACTOR}') from public.audit_log where record_id = ${idOf('a')};`)
    expect(r.err).toBe('')
    expect(r.out.split('\n').slice(1)).toEqual([
      'page false true', 'faq:true:cream,offer_prices:false:cream', '1', 'INSERT ["faq", "offer_prices"] true',
    ])
  })

  it('RED: a section the database refuses leaves no page and no audit row', () => {
    const r = run(`do $$ begin
        perform public.landing_page_create('{"hub_slug":"patagonia","slug":"a","h1":"x","meta_title":"x","meta_description":"x"}', '[{"type":"faq","position":0},{"type":"Bad Type","position":1}]', '[]', '${ACTOR}');
      exception when check_violation then raise notice 'refused'; end $$;
      select (select count(*) from public.landing_pages where slug = 'a' and hub_slug = 'patagonia')
          || ' ' || (select count(*) from public.audit_log where new_data->>'slug' = 'a');`)
    expect(r.err).toContain('refused')
    expect(last(r.out)).toBe('0 0')
  })

  it('RED: a taken address, and no person', () => {
    expect(run(create('a') + create('a')).err).toMatch(/duplicate key value/)
    expect(run(`select public.landing_page_create('{}', '[]', '[]', null);`).err).toContain('needs the person')
  })
})

describe('landing_page_delete', () => {
  it('puts the whole content in the audit row; false when the page is gone', () => {
    const r = run(`${create('a', 'null', `'[{"type":"faq","position":0,"heading":"Kept heading"}]'`)}${remove('a')}
      select (old_data->>'slug') || ' ' || (old_data->'sections'->0->>'heading') || ' ' || (changed_by = '${ACTOR}')
        from public.audit_log where operation = 'DELETE' and table_name = 'landing_pages' and changed_by = '${ACTOR}';
      select public.landing_page_delete('${ACTOR}', '${ACTOR}');`)
    expect(r.err).toBe('')
    expect(r.out.split('\n').slice(1)).toEqual(['t', 'a Kept heading true', 'f'])
  })

  it('RED: a public page, a hub page, no person', () => {
    expect(run(`${create('a')}${publish('a')}${remove('a')}`).err).toContain('a public page cannot be deleted')
    expect(run(`update public.landing_pages set visible = false where kind = 'hub' and hub_slug = 'patagonia';
      select public.landing_page_delete(id, '${ACTOR}') from public.landing_pages where kind = 'hub' and hub_slug = 'patagonia';`).err).toContain('a hub page cannot be deleted')
    expect(run(`select public.landing_page_delete('${ACTOR}', null);`).err).toContain('needs the person')
  })
})

it.each(['anon', 'authenticated'])('RED: %s may not call either function', (role) => {
  const as = (sql: string) => run(`set local role ${role}; ${sql}`).err
  expect(as(`select public.landing_page_create('{}', '[]', '[]', '${ACTOR}');`)).toContain('permission denied for function landing_page_create')
  expect(as(`select public.landing_page_delete('${ACTOR}', '${ACTOR}');`)).toContain('permission denied for function landing_page_delete')
})

it('the backfill: visible pages get their created_at, hidden ones stay null, updated_at does not move', () => {
  const backfill = /DO \$do\$[\s\S]*?\$do\$;/.exec(MIGRATION)?.[0]
  if (backfill == null) throw new Error('the backfill block is not in the migration')
  const r = run(`
    alter table public.landing_pages disable trigger user;
    update public.landing_pages set first_published_at = null, updated_at = '2026-01-01';
    alter table public.landing_pages enable trigger user;
    ${backfill}
    select bool_and(first_published_at is not distinct from case when visible then created_at end)
      || ' ' || bool_and(updated_at = '2026-01-01') || ' ' || count(*) filter (where visible) || '>0' from public.landing_pages;`)
  expect(r.err).toBe('')
  expect(r.out).toMatch(/^true true [1-9]\d*>0$/)
})
