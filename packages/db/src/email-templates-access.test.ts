/**
 * FA-7.19 — who reads and writes `email_templates` (migration 20261220120000_fa_7_19_email_templates.sql).
 *
 * Against the local stack, through PostgREST with the publishable key: `anon` and a signed-in account
 * without a panel role can neither read nor change a mail's texts; `admin` and `staff` read the four
 * mails and change their texts — and nothing else: not the key, not who changed it. Every change
 * leaves one audit_log row with the texts before and after, under the person who made it.
 *
 * What a role did is checked with psql, which sees past RLS. The seeded rows are put back after
 * every case, and the audit rows the cases wrote are removed.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createAnonTestClient, type AnonTestClient } from './testing/anon-client'
import { localPsql } from './testing/guide-facts'

const KEY = 'inquiry_received_angler'
const DENIED = '42501'
const TEXT_COLUMNS = ['subject', 'preheader', 'eyebrow', 'heading', 'body', 'steps', 'cta_label', 'signature']

const SEED_ACCOUNTS = {
  admin: { email: 'admin@seed.test', password: 'seed-admin-password-2026' },
  staff: { email: 'staff@seed.test', password: 'seed-staff-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const

async function signedIn(role: keyof typeof SEED_ACCOUNTS): Promise<{ client: AnonTestClient; id: string }> {
  const client = createAnonTestClient()
  const { data, error } = await client.auth.signInWithPassword(SEED_ACCOUNTS[role])
  if (error != null || data.user == null) throw new Error(`seed sign-in failed for ${role}: ${error?.message}`)
  return { client, id: data.user.id }
}

function serviceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

function sql(statement: string): string {
  const r = localPsql(statement)
  if (!r.ok) throw new Error(r.err)
  return r.out
}

const stored = (column: string) => sql(`select ${column} from public.email_templates where key = '${KEY}'`)
const auditRows = () => sql(
  `select coalesce(jsonb_agg(jsonb_build_object('record_id', record_id, 'operation', operation, 'old', old_data, 'new', new_data, 'by', changed_by) order by changed_at), '[]')
   from public.audit_log where table_name = 'email_templates'`)

let seeded = '[]'

/** The rows as the migration wrote them, without a stamp or an audit row for the restore itself. */
function restore() {
  sql(`begin;
    alter table public.email_templates disable trigger user;
    update public.email_templates t
       set ${[...TEXT_COLUMNS, 'updated_at', 'updated_by'].map(c => `${c} = s.${c}`).join(', ')}
      from jsonb_populate_recordset(null::public.email_templates, '${seeded.replace(/'/g, "''")}'::jsonb) s
     where s.key = t.key;
    alter table public.email_templates enable trigger user;
    delete from public.audit_log where table_name = 'email_templates';
    commit;`)
}

beforeAll(() => {
  seeded = sql(`select jsonb_agg(to_jsonb(t) order by t.key) from public.email_templates t`)
})
afterEach(restore)
afterAll(restore)

describe('email_templates — the seed', () => {
  it('holds the three client mails and the ready message after a trip, as the migrations wrote them', () => {
    expect(sql(`select string_agg(key, ',' order by key) || ' ' || count(*) filter (where updated_by is null) from public.email_templates`))
      .toBe('after_trip_message,deposit_confirmed_angler,deposit_link_angler,inquiry_received_angler 4')
  })
})

describe('email_templates — without a panel role', () => {
  it('RED: anon can neither read nor write', async () => {
    const anon = createAnonTestClient()
    const heading = stored('heading')

    expect((await anon.from('email_templates').select('key')).error?.code).toBe(DENIED)
    expect((await anon.from('email_templates').update({ heading: 'changed by anon' }).eq('key', KEY)).error?.code).toBe(DENIED)
    expect((await anon.from('email_templates').insert({ key: 'anon_mail', subject: 's', heading: 'h', body: 'b' })).error?.code).toBe(DENIED)
    expect((await anon.from('email_templates').delete().eq('key', KEY)).error?.code).toBe(DENIED)

    expect(stored('heading')).toBe(heading)
    expect(sql(`select count(*) from public.email_templates`)).toBe('4')
  })

  it('RED: a signed-in account without a panel role reads no row and changes none', async () => {
    const { client } = await signedIn('angler')
    const heading = stored('heading')

    const read = await client.from('email_templates').select('key')
    expect(read.error).toBeNull()
    expect(read.data).toEqual([])

    const write = await client.from('email_templates').update({ heading: 'changed by an angler' }).eq('key', KEY).select('key')
    expect(write.error).toBeNull()
    expect(write.data).toEqual([])

    expect((await client.from('email_templates').insert({ key: 'angler_mail', subject: 's', heading: 'h', body: 'b' })).error?.code).toBe(DENIED)
    expect((await client.from('email_templates').delete().eq('key', KEY)).error?.code).toBe(DENIED)

    expect(stored('heading')).toBe(heading)
    expect(sql(`select count(*) from public.email_templates`)).toBe('4')
    expect(auditRows()).toBe('[]')
  })
})

describe('email_templates — the panel roles', () => {
  it.each(['admin', 'staff'] as const)('%s reads the four texts and changes a text; the change is stamped and audited', async (role) => {
    const { client, id } = await signedIn(role)
    const before = stored('heading')

    const read = await client.from('email_templates').select('key').order('key')
    expect(read.data?.map(r => r.key)).toEqual(['after_trip_message', 'deposit_confirmed_angler', 'deposit_link_angler', 'inquiry_received_angler'])

    const write = await client.from('email_templates').update({ heading: `Thanks from ${role}` }).eq('key', KEY).select('key, heading, updated_by')
    expect(write.error).toBeNull()
    expect(write.data).toEqual([{ key: KEY, heading: `Thanks from ${role}`, updated_by: id }])

    expect(JSON.parse(auditRows())).toEqual([{
      record_id: null,
      operation: 'UPDATE',
      old: { key: KEY, heading: before },
      new: { key: KEY, heading: `Thanks from ${role}` },
      by: id,
    }])
  })

  it('RED: a panel role cannot set the key, who changed the row, or when', async () => {
    const { client } = await signedIn('staff')
    const other = (await signedIn('admin')).id

    expect((await client.from('email_templates').update({ key: 'another_mail' }).eq('key', KEY)).error?.code).toBe(DENIED)
    expect((await client.from('email_templates').update({ heading: 'x', updated_by: other }).eq('key', KEY)).error?.code).toBe(DENIED)
    expect((await client.from('email_templates').update({ heading: 'x', updated_at: '2020-01-01T00:00:00Z' }).eq('key', KEY)).error?.code).toBe(DENIED)

    expect(stored(`key || ' ' || coalesce(updated_by::text, 'nobody')`)).toBe(`${KEY} nobody`)
    expect(auditRows()).toBe('[]')
  })

  it('RED: a panel role cannot add a mail or remove one', async () => {
    const { client } = await signedIn('admin')

    expect((await client.from('email_templates').insert({ key: 'new_mail', subject: 's', heading: 'h', body: 'b' })).error?.code).toBe(DENIED)
    expect((await client.from('email_templates').delete().eq('key', KEY)).error?.code).toBe(DENIED)
    expect(sql(`select count(*) from public.email_templates`)).toBe('4')
  })

  it('a save that changes nothing leaves no audit row and keeps the old stamp', async () => {
    const { client } = await signedIn('admin')
    const stamp = stored(`updated_at::text || ' ' || coalesce(updated_by::text, 'nobody')`)

    const write = await client.from('email_templates').update({ heading: stored('heading') }).eq('key', KEY).select('key')
    expect(write.error).toBeNull()
    expect(write.data).toEqual([{ key: KEY }])

    expect(stored(`updated_at::text || ' ' || coalesce(updated_by::text, 'nobody')`)).toBe(stamp)
    expect(auditRows()).toBe('[]')
  })
})

describe('email_templates — the server', () => {
  it('a change by the service role is recorded under the person it names', async () => {
    const { id } = await signedIn('staff')

    const write = await serviceClient().from('email_templates')
      .update({ cta_label: 'Pay now', updated_by: id }).eq('key', 'deposit_link_angler').select('cta_label, updated_by')
    expect(write.error).toBeNull()
    expect(write.data).toEqual([{ cta_label: 'Pay now', updated_by: id }])

    expect(JSON.parse(auditRows())).toEqual([{
      record_id: null,
      operation: 'UPDATE',
      old: { key: 'deposit_link_angler', cta_label: 'Pay the deposit' },
      new: { key: 'deposit_link_angler', cta_label: 'Pay now' },
      by: id,
    }])
  })

  it('RED: the key cannot change, and a subject is one line — whoever writes', () => {
    const asOwner = (statement: string) => localPsql(`begin; ${statement}; rollback;`).err

    expect(asOwner(`update public.email_templates set key = 'renamed_mail' where key = '${KEY}'`)).toContain('the key of a template cannot change')
    expect(asOwner(`update public.email_templates set subject = E'Hello\\nBcc: someone@example.test' where key = '${KEY}'`)).toContain('email_templates_subject_one_line')
    expect(asOwner(`update public.email_templates set steps = '[]'::jsonb where key = '${KEY}'`)).toContain('email_templates_steps_object')
  })
})
