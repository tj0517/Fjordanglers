/**
 * FA-A.18 — old-panel update via updateKnowledgeEntry creates an audit row with the admin's id.
 *
 * Uses the same cookie-jar pattern as bot-instructions-save.test.tsx in apps/admin.
 * updateKnowledgeEntry calls requireAdmin(), writes to agent_knowledge (no version check),
 * and the AFTER UPDATE trigger fires, inserting a row in audit_log with changed_by = admin's id.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// ─── Next.js fakes ─────────────────────────────────────────────────────────

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { localPsql } from '@fa/db/testing/guide-facts'
import { signIn } from '@/actions/auth'
import { updateKnowledgeEntry } from '@/actions/knowledge'
import { listKnowledgeHistory } from '@fa/db/agent-knowledge'
import { createServiceClient } from '@fa/db/server'

const db = createServiceClient()

function sql(statement: string): void {
  const r = localPsql(statement)
  if (!r.ok) throw new Error(r.err)
}

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const ADMIN_UUID = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'

type SeedEntry = { id: string; body: string; kind: string; active: boolean; title: string; country: string | null; guide_id: string | null; updated_at: string; updated_by: string | null }
let instrEntry: SeedEntry
let startedAt = ''

beforeAll(async () => {
  const { data } = await db
    .from('agent_knowledge')
    .select('id, body, kind, active, title, country, guide_id, updated_at, updated_by')
    .eq('kind', 'instructions')
    .eq('active', true)
    .limit(1)
    .single()
  if (data == null) throw new Error('no active instructions entry in the local seed')
  instrEntry = data
})

beforeEach(() => {
  jar.clear()
  startedAt = new Date().toISOString()
})

afterEach(() => {
  const updatedByLiteral = instrEntry.updated_by != null ? `'${instrEntry.updated_by}'` : 'null'
  sql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge
      set body = $$${instrEntry.body}$$,
          updated_at = '${instrEntry.updated_at}',
          updated_by = ${updatedByLiteral}
      where id = '${instrEntry.id}';
    alter table public.agent_knowledge enable trigger user;
    delete from public.audit_log where table_name = 'agent_knowledge' and changed_at >= '${startedAt}';
    commit;`)
})

describe('old-panel update via updateKnowledgeEntry', () => {
  it('creates an audit row with the admin user id via the AFTER UPDATE trigger', async () => {
    await signIn(ADMIN.email, ADMIN.password)

    const histBefore = await listKnowledgeHistory('instructions')
    const countBefore = histBefore.filter(e => !e.isInitial).length

    const result = await updateKnowledgeEntry(instrEntry.id, {
      kind:    'instructions',
      title:   instrEntry.title,
      body:    'Old-panel update via updateKnowledgeEntry — audit row test.',
      active:  instrEntry.active,
      country: instrEntry.country as never,
      guide_id: instrEntry.guide_id,
    })
    expect(result).toMatchObject({ success: true })

    const histAfter = await listKnowledgeHistory('instructions')
    const changes = histAfter.filter(e => !e.isInitial)
    expect(changes.length).toBe(countBefore + 1)

    const newEntry = changes.find(e => e.body === 'Old-panel update via updateKnowledgeEntry — audit row test.')
    expect(newEntry).toBeTruthy()
    if (newEntry == null) return

    // The trigger captures the user from updated_by on the row — must be admin's id
    expect(newEntry.changedBy).toBe(ADMIN_UUID)
  })
})
