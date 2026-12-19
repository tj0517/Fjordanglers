/**
 * FA-A.30 — `landing_pages.location` and its backfill. Migrations run before the seed, so a reset
 * database has no offer page for the backfill to fill: the migration file itself is run here on rows
 * that exist first, in a schema of its own, inside a transaction that is rolled back. Straight to the
 * local Postgres with psql (the setup file refuses any other database).
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { localPsql } from './testing/guide-facts'

const MIGRATION = readFileSync(
  resolve(__dirname, '../../../supabase/migrations/20261219160000_fa_a30_landing_page_location.sql'), 'utf8',
)
const LONG = 'Stockholm - Lake Mälaren, Archipelago, Vänern, Vättern, Kalmarsund, Lapland'

describe('the backfill, on rows that were there before it', () => {
  it('fills an offer page from its region, leaves the rest null, and does not touch updated_at', () => {
    const r = localPsql(`
      begin;
      create schema fa_a30;
      create table fa_a30.experience_pages (id int primary key, region text);
      create table fa_a30.landing_pages (slug text, experience_id int, updated_at timestamptz not null);
      create trigger landing_pages_set_updated_at before update on fa_a30.landing_pages
        for each row execute function public.set_updated_at();
      insert into fa_a30.experience_pages values (1, 'Torres del Paine'), (2, '  ${LONG} '), (3, '   '), (4, null);
      insert into fa_a30.landing_pages values
        ('plain', 1, '2026-12-01'), ('long', 2, '2026-12-01'), ('blank', 3, '2026-12-01'), ('none', 4, '2026-12-01'), ('no-offer', null, '2026-12-01');
      ${MIGRATION.replaceAll('public.', 'fa_a30.')}
      select slug || '=' || coalesce('[' || location || ']', 'null') || ' ' || updated_at::date from fa_a30.landing_pages order by slug;
      -- The trigger is back on: an ordinary edit moves the date.
      update fa_a30.landing_pages set location = 'Elsewhere' where slug = 'plain';
      select 'edited ' || (updated_at::date > '2026-12-01') from fa_a30.landing_pages where slug = 'plain';
      rollback;`)
    expect(r.err).toBe('')
    expect(r.out.split('\n')).toEqual([
      'blank=null 2026-12-01',
      `long=[${LONG}] 2026-12-01`,
      'no-offer=null 2026-12-01',
      'none=null 2026-12-01',
      'plain=[Torres del Paine] 2026-12-01',
      'edited true',
    ])
  })
})

describe('the column', () => {
  const setFirst = (value: string) =>
    localPsql(`begin; update public.landing_pages set location = ${value} where id = (select min(id::text)::uuid from public.landing_pages); rollback;`)

  it.each(["''", "'   '", "E'\\t\\n'"])('RED: refuses a blank location (%s)', (value) => {
    const r = setFirst(value)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('landing_pages_location_not_blank')
  })

  it.each(['null', "'Torres del Paine'"])('takes %s', (value) => {
    expect(setFirst(value)).toMatchObject({ ok: true, err: '' })
  })
})
