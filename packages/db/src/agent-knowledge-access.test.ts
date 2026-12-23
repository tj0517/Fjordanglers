/**
 * FA-A.18 — who reads agent_knowledge, and that the audit trigger fires correctly.
 *
 * Against the local stack, through PostgREST with the publishable key:
 *   - anon reads 0 rows
 *   - angler reads 0 rows
 *   - staff reads 0 rows directly (must use the data layer, rule 3)
 *   - admin reads all active rows
 *
 * Via service role (the data layer):
 *   - updating body of an instructions entry creates one audit_log row with
 *     the exact old body, the exact new body, and the right changed_by
 *   - updating body of a tone entry also creates one audit_log row
 *   - updating without changing the body creates no audit_log row
 *   - updating a destination entry creates no audit_log row (not audited)
 *
 * afterEach always restores the seed bodies and removes audit rows.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createAnonTestClient, type AnonTestClient } from './testing/anon-client'
import { localPsql } from './testing/guide-facts'

const SEED_ACCOUNTS = {
  admin:  { email: 'admin@seed.test',  password: 'seed-admin-password-2026' },
  staff:  { email: 'staff@seed.test',  password: 'seed-staff-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const

// UUIDs from supabase/seed.sql
const SEED_IDS = {
  admin: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01',
  staff: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',
} as const

// Bodies from supabase/seed.sql — used by afterEach to restore
const SEED_BODIES = {
  instructions: `You are the FjordAnglers reply assistant.

Draft a warm, professional reply to the angler's most recent message.
Use the conversation history and knowledge files provided.
Return only the reply text — no subject line, no greeting scaffold, no commentary.`,
  tone: `Warm, direct, no marketing jargon. Short sentences. Never promise a date or a price
that is not in the thread. Fictional seed content.`,
} as const

async function signedIn(role: keyof typeof SEED_ACCOUNTS): Promise<{ client: AnonTestClient; id: string }> {
  const client = createAnonTestClient()
  const { data, error } = await client.auth.signInWithPassword(SEED_ACCOUNTS[role])
  if (error != null || data.user == null) throw new Error(`seed sign-in failed for ${role}: ${error?.message}`)
  return { client, id: data.user.id }
}

function service() {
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

/** All audit_log rows for agent_knowledge, as JSON. */
function auditRows(): Array<{ op: string; kind: string; old_body: string; new_body: string; by: string | null }> {
  const raw = sql(
    `select coalesce(jsonb_agg(
       jsonb_build_object(
         'op',       operation,
         'kind',     new_data->>'kind',
         'old_body', old_data->>'body',
         'new_body', new_data->>'body',
         'by',       changed_by
       ) order by changed_at
     ), '[]')
     from public.audit_log
     where table_name = 'agent_knowledge'`,
  ).trim()
  return JSON.parse(raw)
}

/** Restore seed bodies and clear audit rows. Runs after every test. */
afterEach(() => {
  sql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge set body = $$${SEED_BODIES.instructions}$$ where kind = 'instructions' and active;
    update public.agent_knowledge set body = $$${SEED_BODIES.tone}$$ where kind = 'tone' and active;
    alter table public.agent_knowledge enable trigger user;
    delete from public.audit_log where table_name = 'agent_knowledge';
    commit;`)
})

// ─── RLS tests ────────────────────────────────────────────────────────────────

describe('reading agent_knowledge — RLS', () => {
  it('anon reads 0 rows', async () => {
    const client = createAnonTestClient()
    const { data } = await client.from('agent_knowledge').select('id')
    expect((data ?? []).length).toBe(0)
  })

  it('angler reads 0 rows', async () => {
    const { client } = await signedIn('angler')
    const { data } = await client.from('agent_knowledge').select('id')
    expect((data ?? []).length).toBe(0)
  })

  it('staff reads 0 rows directly (must go through the data layer)', async () => {
    const { client } = await signedIn('staff')
    const { data } = await client.from('agent_knowledge').select('id')
    expect((data ?? []).length).toBe(0)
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

// ─── Audit trigger tests ──────────────────────────────────────────────────────

describe('audit trigger — agent_knowledge_audit', () => {
  it('instructions: records exact old body, new body, and changed_by when body changes', async () => {
    const NEW_BODY = 'CHANGED INSTRUCTIONS BODY — test only'
    expect(auditRows()).toHaveLength(0)

    await service()
      .from('agent_knowledge')
      .update({ body: NEW_BODY, updated_by: SEED_IDS.admin })
      .eq('kind', 'instructions')
      .eq('active', true)

    const rows = auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0].op).toBe('UPDATE')
    expect(rows[0].kind).toBe('instructions')
    expect(rows[0].old_body).toBe(SEED_BODIES.instructions)
    expect(rows[0].new_body).toBe(NEW_BODY)
    expect(rows[0].by).toBe(SEED_IDS.admin)
  })

  it('tone: records one audit row with exact bodies and changed_by', async () => {
    const NEW_BODY = 'CHANGED TONE BODY — test only'
    expect(auditRows()).toHaveLength(0)

    await service()
      .from('agent_knowledge')
      .update({ body: NEW_BODY, updated_by: SEED_IDS.staff })
      .eq('kind', 'tone')
      .eq('active', true)

    const rows = auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0].op).toBe('UPDATE')
    expect(rows[0].kind).toBe('tone')
    expect(rows[0].old_body).toBe(SEED_BODIES.tone)
    expect(rows[0].new_body).toBe(NEW_BODY)
    expect(rows[0].by).toBe(SEED_IDS.staff)
  })

  it('no-op body update: creates no audit row', async () => {
    // Update updated_by but keep the same body
    await service()
      .from('agent_knowledge')
      .update({ updated_by: SEED_IDS.admin, body: SEED_BODIES.instructions })
      .eq('kind', 'instructions')
      .eq('active', true)

    expect(auditRows()).toHaveLength(0)
  })

  it('destination kind: creates no audit row even when body changes', async () => {
    const { data } = await service()
      .from('agent_knowledge')
      .select('id, body')
      .eq('kind', 'destination')
      .eq('active', true)
      .limit(1)
      .maybeSingle()

    if (data == null) return // No destination entry in seed — skip

    const original = data.body as string
    await service()
      .from('agent_knowledge')
      .update({ body: 'CHANGED DESTINATION — test only' })
      .eq('id', data.id)

    expect(auditRows()).toHaveLength(0)

    // Restore destination body (outside the standard afterEach scope)
    sql(`begin;
      alter table public.agent_knowledge disable trigger user;
      update public.agent_knowledge set body = $$${original}$$ where id = '${data.id}';
      alter table public.agent_knowledge enable trigger user;
      commit;`)
  })
})
