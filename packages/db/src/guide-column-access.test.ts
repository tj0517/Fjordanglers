/**
 * Column access on `guides` for the API roles (migration 20261219120000_restrict_guide_column_access.sql).
 *
 * `anon` and `authenticated` read only the listed columns; the private ones (PRIVATE_GUIDE_COLUMNS)
 * are read by the service role alone. Checked three ways against the local stack:
 *   - the catalog (`has_column_privilege`, `has_table_privilege`) through psql, for both roles;
 *   - PostgREST with the anon key and with a signed-in angler: asking for a private column is refused,
 *     `*` is refused, and the column list the public pages use returns the row;
 *   - the public query helpers (`getGuide`, `getGuides`) still return the guide.
 * And the column list in code matches the database: every column of `guides` is either public or
 * private, and the grants in the database are exactly the public list — so a new column needs a
 * decision, not an accident.
 *
 * Local stack only (the fuse in `apps/web/src/tests/setup.ts` refuses any other Supabase URL or
 * SUPABASE_DB_URL). One own guide row with a fixed id, removed before and after.
 */
import { spawnSync } from 'node:child_process'
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { PRIVATE_GUIDE_COLUMNS, PUBLIC_GUIDE_COLUMNS, getGuide, getGuides } from './queries'

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))

vi.mock('./env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
}))


const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'
const GUIDE_ID = '12191200-0000-4000-8000-000000000001'
const GUIDE_SLUG = 'column-access-test-guide'
/** A language no other guide has, so the listing filter returns this guide alone. */
const GUIDE_LANGUAGE = 'Column-Access-Test'
const INSUFFICIENT_PRIVILEGE = '42501'

function sql(query: string): string {
  const r = spawnSync('psql', [PG_URL, '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' })
  if (r.error != null) throw new Error(`psql could not be started (${r.error.message}) — this test needs the psql client`)
  if (r.status !== 0) throw new Error(`psql failed: ${r.stderr}`)
  return r.stdout.trim()
}

function lines(out: string): string[] {
  return out === '' ? [] : out.split('\n').sort()
}

function apiClient(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

async function anglerClient(): Promise<SupabaseClient<Database>> {
  const client = apiClient()
  const { error } = await client.auth.signInWithPassword({ email: 'angler@seed.test', password: 'seed-angler-password-2026' })
  if (error != null) throw new Error(`seed sign-in failed for angler: ${error.message}`)
  return client
}

function cleanup() {
  sql(`delete from public.guides where id = '${GUIDE_ID}'`)
  sql(`delete from public.audit_log where table_name = 'guides' and record_id = '${GUIDE_ID}'`)
}

beforeAll(() => {
  cleanup()
  // A public profile (active, not hidden) whose private columns are all filled.
  sql(`insert into public.guides (id, full_name, country, status, slug, is_hidden, languages,
         iban, iban_holder_name, iban_bic, iban_bank_name, invite_email, stripe_account_id, commission_rate)
       values ('${GUIDE_ID}', 'Column Access Test', 'Iceland', 'active', '${GUIDE_SLUG}', false, array['${GUIDE_LANGUAGE}'],
         'TEST-IBAN', 'Test Holder', 'TESTBIC', 'Test Bank', 'column-access@seed.test', 'acct_test', 0.2)`)
})
afterAll(cleanup)

const ROLES = ['anon', 'authenticated'] as const

describe('guides column access — catalog', () => {
  it('every column of guides is either public or private in code', () => {
    const columns = lines(sql(
      `select attname from pg_attribute where attrelid = 'public.guides'::regclass and attnum > 0 and not attisdropped`,
    ))
    expect(columns).toEqual([...PUBLIC_GUIDE_COLUMNS, ...PRIVATE_GUIDE_COLUMNS].sort())
  })

  for (const role of ROLES) {
    it(`RED: ${role} has no table-level SELECT on guides`, () => {
      expect(sql(`select has_table_privilege('${role}', 'public.guides', 'SELECT')`)).toBe('f')
    })

    it(`RED: ${role} cannot read any private column`, () => {
      const readable = lines(sql(
        `select attname from pg_attribute
          where attrelid = 'public.guides'::regclass and attnum > 0 and not attisdropped
            and has_column_privilege('${role}', 'public.guides'::regclass, attname, 'SELECT')`,
      ))
      for (const column of PRIVATE_GUIDE_COLUMNS) expect(readable, column).not.toContain(column)
      // The grants are exactly the public list.
      expect(readable).toEqual([...PUBLIC_GUIDE_COLUMNS].sort())
    })
  }

  it('the service role still reads the private columns', () => {
    for (const column of PRIVATE_GUIDE_COLUMNS) {
      expect(sql(`select has_column_privilege('service_role', 'public.guides'::regclass, '${column}', 'SELECT')`), column).toBe('t')
    }
  })
})

describe('guides column access — PostgREST', () => {
  const who = [
    ['anon', async () => apiClient()],
    ['a signed-in angler', anglerClient],
  ] as const

  for (const [label, client] of who) {
    it(`RED: ${label} asking for a private column is refused`, async () => {
      const db = await client()
      for (const column of PRIVATE_GUIDE_COLUMNS) {
        const { data, error } = await db.from('guides').select(`id, ${column}`).eq('id', GUIDE_ID)
        expect(error?.code, column).toBe(INSUFFICIENT_PRIVILEGE)
        expect(data).toBeNull()
      }
    })

    it(`RED: ${label} asking for * is refused`, async () => {
      const db = await client()
      const { data, error } = await db.from('guides').select('*').eq('id', GUIDE_ID)
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE)
      expect(data).toBeNull()
    })

    it(`GREEN: ${label} reads the public columns of the guide`, async () => {
      const db = await client()
      const { data, error } = await db.from('guides').select(PUBLIC_GUIDE_COLUMNS.join(', ')).eq('id', GUIDE_ID).single()
      expect(error).toBeNull()
      expect(data).toMatchObject({ id: GUIDE_ID, slug: GUIDE_SLUG, full_name: 'Column Access Test' })
    })
  }
})

describe('guides column access — public query helpers', () => {
  it('getGuide returns the profile without private columns', async () => {
    const guide = await getGuide(GUIDE_SLUG)
    expect(guide).not.toBeNull()
    expect(guide?.id).toBe(GUIDE_ID)
    for (const column of PRIVATE_GUIDE_COLUMNS) expect(guide, column).not.toHaveProperty(column)
  })

  it('getGuides lists the guide without private columns', async () => {
    const { guides } = await getGuides({ language: GUIDE_LANGUAGE })
    const mine = guides.find(g => g.id === GUIDE_ID)
    expect(mine).toBeDefined()
    for (const column of PRIVATE_GUIDE_COLUMNS) expect(mine, column).not.toHaveProperty(column)
  })
})
