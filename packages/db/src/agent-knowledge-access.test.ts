/**
 * FA-A.18 — who reads and writes `agent_knowledge`, and that the audit trigger fires.
 *
 * Against the local stack, through PostgREST with the publishable key: `anon` and a signed-in
 * angler see 0 rows; `staff` see 0 rows directly (rule 3 — data layer only); `admin` can read
 * the whole table. Only a service-role write (the data layer) can update body, and doing so
 * fires the audit trigger and creates one `audit_log` row.
 *
 * The trigger must NOT fire when only non-body columns change, and NOT for destination/guide kinds.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createAnonTestClient, type AnonTestClient } from './testing/anon-client'
import { localPsql } from './testing/guide-facts'

const DENIED = '42501'

const SEED_ACCOUNTS = {
  admin:  { email: 'admin@seed.test',  password: 'seed-admin-password-2026' },
  staff:  { email: 'staff@seed.test',  password: 'seed-staff-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const

const SEED_IDS = {
  admin: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01',
  staff: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',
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

/** Returns the instructions entry id from the seed. */
function instructionsId(): string {
  const r = sql(`select id from public.agent_knowledge where kind = 'instructions' and active limit 1`)
  return r.trim().replace(/\n.*/, '')
}

/** Audit rows for agent_knowledge. */
function auditRows(): string {
  return sql(`select coalesce(jsonb_agg(jsonb_build_object('op', operation, 'kind', (new_data->>'kind')) order by changed_at), '[]') from public.audit_log where table_name = 'agent_knowledge'`)
}

/** Original body for the instructions entry. */
let originalBody = ''
let entryId = ''

beforeAll(() => {
  entryId = instructionsId()
  originalBody = sql(`select body from public.agent_knowledge where id = '${entryId}'`).trim()
})

afterEach(() => {
  // Restore the original body, bypassing triggers so it does not create spurious audit rows.
  sql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge set body = $$${originalBody}$$ where id = '${entryId}';
    alter table public.agent_knowledge enable trigger user;
    delete from public.audit_log where table_name = 'agent_knowledge';
    commit;`)
})

describe('reading agent_knowledge', () => {
  it('anon reads 0 rows', async () => {
    const client = createAnonTestClient()
    const { data, error } = await client.from('agent_knowledge').select('id')
    expect(error).toBeTruthy()
    expect((data ?? []).length).toBe(0)
  })

  it('angler reads 0 rows', async () => {
    const { client } = await signedIn('angler')
    const { data } = await client.from('agent_knowledge').select('id')
    // RLS denies access: either an error or an empty set (PostgREST returns either depending on policy).
    expect((data ?? []).length).toBe(0)
  })

  it('staff reads 0 rows directly (must use the data layer)', async () => {
    const { client } = await signedIn('staff')
    const { data, error } = await client.from('agent_knowledge').select('id')
    // RLS denies staff the table: they get an error (not an empty set) or 0 rows.
    const count = (data ?? []).length
    const denied = error != null && error.code === DENIED
    expect(denied || count === 0).toBe(true)
  })

  it('admin reads all active kinds', async () => {
    const { client } = await signedIn('admin')
    const { data, error } = await client.from('agent_knowledge').select('kind').eq('active', true)
    expect(error).toBeNull()
    const kinds = (data ?? []).map(r => r.kind)
    expect(kinds).toContain('instructions')
    expect(kinds).toContain('tone')
  })
})

describe('audit trigger', () => {
  it('fires when body changes — via service role', async () => {
    const service = serviceClient()
    const before = auditRows()
    expect(JSON.parse(before)).toHaveLength(0)

    await service
      .from('agent_knowledge')
      .update({ body: 'CHANGED BODY FOR TEST', updated_by: null })
      .eq('id', entryId)

    const after = JSON.parse(auditRows())
    expect(after).toHaveLength(1)
    expect(after[0].op).toBe('UPDATE')
    expect(after[0].kind).toBe('instructions')
  })

  it('records exact old_data body, new_data body, and changed_by', async () => {
    const service = serviceClient()
    const newBody = 'EXACT BODY AUDIT TEST'

    await service
      .from('agent_knowledge')
      .update({ body: newBody, updated_by: SEED_IDS.admin })
      .eq('id', entryId)

    const rows = JSON.parse(sql(
      `select coalesce(jsonb_agg(jsonb_build_object(
         'old_body', (old_data->>'body'),
         'new_body', (new_data->>'body'),
         'changed_by', changed_by
       )), '[]') from public.audit_log where table_name = 'agent_knowledge'`,
    ))
    expect(rows).toHaveLength(1)
    expect(rows[0].old_body).toBe(originalBody)
    expect(rows[0].new_body).toBe(newBody)
    expect(rows[0].changed_by).toBe(SEED_IDS.admin)
  })

  it('records audit for tone kind with changed_by', async () => {
    const service = serviceClient()
    // Get the tone entry id.
    const toneId = sql(`select id from public.agent_knowledge where kind = 'tone' and active limit 1`).trim().replace(/\n.*/, '')
    if (!toneId) return // No tone entry in seed — skip

    const { data: toneRow } = await service.from('agent_knowledge').select('body').eq('id', toneId).maybeSingle()
    const toneOriginal = toneRow?.body ?? ''

    await service
      .from('agent_knowledge')
      .update({ body: 'TONE AUDIT TEST', updated_by: SEED_IDS.staff })
      .eq('id', toneId)

    const rows = JSON.parse(sql(
      `select coalesce(jsonb_agg(jsonb_build_object('kind', (new_data->>'kind'), 'changed_by', changed_by)), '[]')
       from public.audit_log where table_name = 'agent_knowledge'`,
    ))
    expect(rows).toHaveLength(1)
    expect(rows[0].kind).toBe('tone')
    expect(rows[0].changed_by).toBe(SEED_IDS.staff)

    // Restore tone body
    sql(`begin;
      alter table public.agent_knowledge disable trigger user;
      update public.agent_knowledge set body = $$${toneOriginal}$$ where id = '${toneId}';
      alter table public.agent_knowledge enable trigger user;
      delete from public.audit_log where table_name = 'agent_knowledge';
      commit;`)
  })

  it('does NOT fire when body is unchanged', async () => {
    const service = serviceClient()
    // Update updated_by but not body
    await service
      .from('agent_knowledge')
      .update({ updated_by: null })
      .eq('id', entryId)

    const rows = JSON.parse(auditRows())
    expect(rows).toHaveLength(0)
  })

  it('does NOT fire for destination kind', async () => {
    const service = serviceClient()
    // Get a destination entry
    const { data } = await service
      .from('agent_knowledge')
      .select('id, body')
      .eq('kind', 'destination')
      .eq('active', true)
      .limit(1)
      .maybeSingle()

    if (data == null) return // No destination entry in seed — skip

    await service
      .from('agent_knowledge')
      .update({ body: 'CHANGED DESTINATION BODY' })
      .eq('id', data.id)

    const rows = JSON.parse(auditRows())
    expect(rows).toHaveLength(0)

    // Restore destination body
    sql(`begin;
      alter table public.agent_knowledge disable trigger user;
      update public.agent_knowledge set body = $$${data.body}$$ where id = '${data.id}';
      alter table public.agent_knowledge enable trigger user;
      commit;`)
  })
})
