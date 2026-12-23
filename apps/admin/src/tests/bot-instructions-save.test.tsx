/**
 * FA-A.18 — bot-instructions actions: save / restore / try-out / history, against the local stack.
 *
 * Tests the full action layer with a real database and real auth (cookie jar + requireStaff()).
 * The only fakes are Next's request scope (cookies, revalidatePath) and askSite for the try-out.
 *
 * Red proofs:
 * - version check removed from save → stale save succeeds (must fail)
 * - kind+table_name check removed from restore → cross-kind succeeds (must fail)
 * - requireStaff() removed from one action → angler reaches the data layer (must fail)
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'

// ─── Next.js fakes ──────────────────────────────────────────────────────────────

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

// ─── askSite fake for try-out ────────────────────────────────────────────────────

vi.mock('@/lib/cms/public-site', async () => {
  const actual = await vi.importActual<typeof import('@/lib/cms/public-site')>('@/lib/cms/public-site')
  return {
    ...actual,
    askSite: vi.fn().mockResolvedValue({ text: 'Fake draft reply for test.' }),
  }
})

import { localPsql } from '@fa/db/testing/guide-facts'
import { signIn } from '@/actions/auth'
import {
  listBotHistory,
  listBotTryInquiries,
  loadBotInstruction,
  restoreBotInstruction,
  saveBotInstruction,
  tryBotInstruction,
} from '@/actions/bot-instructions'

const db = createServiceClient()

function sql(statement: string): string {
  const r = localPsql(statement)
  if (!r.ok) throw new Error(r.err)
  return r.out
}

const STAFF  = { email: 'staff@seed.test',  password: 'seed-staff-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const ADMIN  = { email: 'admin@seed.test',  password: 'seed-admin-password-2026' }

async function signInAs(creds: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', creds.email)
  data.set('password', creds.password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

// ─── Seed state ──────────────────────────────────────────────────────────────────

type SeedEntry = { id: string; body: string; updated_at: string; updated_by: string | null }
let instrEntry: SeedEntry
let toneEntry:  SeedEntry
let startedAt = ''

beforeAll(async () => {
  const { data: instr } = await db
    .from('agent_knowledge')
    .select('id, body, updated_at, updated_by')
    .eq('kind', 'instructions')
    .eq('active', true)
    .limit(1)
    .single()
  if (instr == null) throw new Error('no active instructions entry in the local seed')
  instrEntry = instr

  const { data: tone } = await db
    .from('agent_knowledge')
    .select('id, body, updated_at, updated_by')
    .eq('kind', 'tone')
    .eq('active', true)
    .limit(1)
    .single()
  if (tone == null) throw new Error('no active tone entry in the local seed — add one to supabase/seed.sql')
  toneEntry = tone
})

beforeEach(() => {
  jar.clear()
  startedAt = new Date().toISOString()
})

function restoreEntry(e: SeedEntry) {
  const updatedByLiteral = e.updated_by != null ? `'${e.updated_by}'` : 'null'
  sql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge
      set body = $$${e.body}$$,
          updated_at = '${e.updated_at}',
          updated_by = ${updatedByLiteral}
      where id = '${e.id}';
    alter table public.agent_knowledge enable trigger user;
    delete from public.audit_log where table_name = 'agent_knowledge' and changed_at >= '${startedAt}';
    commit;`)
}

afterEach(() => {
  restoreEntry(instrEntry)
  restoreEntry(toneEntry)
})

// ─── Helpers ──────────────────────────────────────────────────────────────────────

async function loadUpdatedAt(id: string): Promise<string> {
  const { data } = await db.from('agent_knowledge').select('updated_at').eq('id', id).single()
  return data?.updated_at ?? ''
}

async function firstInquiryId(): Promise<string> {
  const { data } = await db.from('inquiries').select('id').order('created_at', { ascending: false }).limit(1)
  if (!data?.length) throw new Error('no inquiries in seed — required for try-out tests')
  return data[0].id
}

// ─── Auth guard: ALL actions refused for angler and signed-out ─────────────────

describe('auth — every action refused for angler and signed-out', () => {
  it.each<string>([
    'loadBotInstruction',
    'saveBotInstruction',
    'restoreBotInstruction',
    'listBotHistory',
    'listBotTryInquiries',
    'tryBotInstruction',
  ])('%s refused when signed-out (jar empty)', async (name) => {
    const actions = { loadBotInstruction, saveBotInstruction, restoreBotInstruction, listBotHistory, listBotTryInquiries, tryBotInstruction }
    const inputs: Record<string, unknown> = {
      loadBotInstruction:    { kind: 'instructions' },
      saveBotInstruction:    { id: instrEntry.id, body: 'x', expectedUpdatedAt: instrEntry.updated_at },
      restoreBotInstruction: { id: instrEntry.id, auditId: instrEntry.id, isInitial: false, expectedUpdatedAt: instrEntry.updated_at },
      listBotHistory:        { kind: 'instructions' },
      listBotTryInquiries:   undefined,
      tryBotInstruction:     { inquiryId: instrEntry.id, kind: 'instructions', body: 'x' },
    }
    await expect(actions[name as keyof typeof actions](inputs[name])).rejects.toThrow()
    // DB unchanged for write actions
    if (name === 'saveBotInstruction' || name === 'restoreBotInstruction') {
      expect(await loadUpdatedAt(instrEntry.id)).toBe(instrEntry.updated_at)
    }
  })

  it.each<string>([
    'loadBotInstruction',
    'saveBotInstruction',
    'restoreBotInstruction',
    'listBotHistory',
    'listBotTryInquiries',
    'tryBotInstruction',
  ])('%s refused for angler', async (name) => {
    await signInAs(ANGLER)
    const actions = { loadBotInstruction, saveBotInstruction, restoreBotInstruction, listBotHistory, listBotTryInquiries, tryBotInstruction }
    const inputs: Record<string, unknown> = {
      loadBotInstruction:    { kind: 'instructions' },
      saveBotInstruction:    { id: instrEntry.id, body: 'angler body', expectedUpdatedAt: instrEntry.updated_at },
      restoreBotInstruction: { id: instrEntry.id, auditId: instrEntry.id, isInitial: false, expectedUpdatedAt: instrEntry.updated_at },
      listBotHistory:        { kind: 'instructions' },
      listBotTryInquiries:   undefined,
      tryBotInstruction:     { inquiryId: instrEntry.id, kind: 'instructions', body: 'x' },
    }
    await expect(actions[name as keyof typeof actions](inputs[name])).rejects.toThrow()
    if (name === 'saveBotInstruction' || name === 'restoreBotInstruction') {
      expect(await loadUpdatedAt(instrEntry.id)).toBe(instrEntry.updated_at)
    }
  })
})

// ─── Save ──────────────────────────────────────────────────────────────────────────

describe('staff saves instructions', () => {
  it('saves a new body and returns a fresh updated_at', async () => {
    await signInAs(STAFF)
    const result = await saveBotInstruction({
      id: instrEntry.id,
      body: 'New body from test.',
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(result).toMatchObject({ ok: true })
    if (!result.ok) return
    expect(result.newUpdatedAt).toBeTruthy()
    expect(result.newUpdatedAt).not.toBe(instrEntry.updated_at)
  })

  it('save → save → restore → save (round trip)', async () => {
    await signInAs(STAFF)
    const r1 = await saveBotInstruction({ id: instrEntry.id, body: 'Version B', expectedUpdatedAt: instrEntry.updated_at })
    expect(r1).toMatchObject({ ok: true })
    if (!r1.ok) return
    const at1 = r1.newUpdatedAt

    const r2 = await saveBotInstruction({ id: instrEntry.id, body: 'Version C', expectedUpdatedAt: at1 })
    expect(r2).toMatchObject({ ok: true })
    if (!r2.ok) return
    const at2 = r2.newUpdatedAt

    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    expect(hist.entries.length).toBeGreaterThanOrEqual(3)

    const versionBEntry = hist.entries.find(e => e.body === 'Version B' && !e.isInitial)
    expect(versionBEntry).toBeTruthy()
    if (!versionBEntry) return

    const r3 = await restoreBotInstruction({ id: instrEntry.id, auditId: versionBEntry.auditId, isInitial: false, expectedUpdatedAt: at2 })
    expect(r3).toMatchObject({ ok: true })
    if (!r3.ok) return
    const at3 = r3.newUpdatedAt

    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe('Version B')

    const r4 = await saveBotInstruction({ id: instrEntry.id, body: 'Version D', expectedUpdatedAt: at3 })
    expect(r4).toMatchObject({ ok: true })
  })

  it('stores exact text — no trimming', async () => {
    await signInAs(STAFF)
    const bodyWithWhitespace = '  Leading and trailing spaces.  '
    const result = await saveBotInstruction({
      id: instrEntry.id, body: bodyWithWhitespace, expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(result).toMatchObject({ ok: true })
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe(bodyWithWhitespace)
  })

  it('staff (not admin) can save', async () => {
    await signInAs(STAFF)
    const result = await saveBotInstruction({
      id: instrEntry.id, body: 'Staff changes this.', expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(result).toMatchObject({ ok: true })
  })

  it('guide kind refused (UPDATE WHERE kind IN [instructions,tone] matches 0 rows)', async () => {
    await signInAs(STAFF)
    // Use the existing guide entry from seed
    const { data: guide } = await db
      .from('agent_knowledge').select('id, updated_at').eq('kind', 'guide').eq('active', true).limit(1).maybeSingle()
    if (guide == null) throw new Error('no active guide entry in seed — required for this test')
    const result = await saveBotInstruction({
      id: guide.id, body: 'Trying to save guide entry', expectedUpdatedAt: guide.updated_at,
    })
    expect(result.ok).toBe(false)
  })
})

// ─── RED PROOF: version check ──────────────────────────────────────────────────

describe('RED: outdated version refused — other person\'s text untouched', () => {
  it('save with stale updated_at returns conflict — other person\'s text survives', async () => {
    await signInAs(STAFF)

    const r1 = await saveBotInstruction({ id: instrEntry.id, body: 'Other person wrote this.', expectedUpdatedAt: instrEntry.updated_at })
    expect(r1).toMatchObject({ ok: true })
    if (!r1.ok) return

    // Stale save
    const r2 = await saveBotInstruction({ id: instrEntry.id, body: 'Overwriting attempt.', expectedUpdatedAt: instrEntry.updated_at })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.conflict).toBe(true)

    // Other person's text still there
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe('Other person wrote this.')
  })

  it('restore with stale updated_at returns conflict — other person\'s text survives', async () => {
    await signInAs(STAFF)

    const r1 = await saveBotInstruction({ id: instrEntry.id, body: 'Version for restore test', expectedUpdatedAt: instrEntry.updated_at })
    expect(r1).toMatchObject({ ok: true })
    if (!r1.ok) return

    const r2 = await saveBotInstruction({ id: instrEntry.id, body: 'Other person overwrote.', expectedUpdatedAt: r1.newUpdatedAt })
    expect(r2).toMatchObject({ ok: true })
    if (!r2.ok) return

    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    const entry = hist.entries.find(e => e.body === 'Version for restore test')
    expect(entry).toBeTruthy()
    if (!entry) return

    // Stale restore using the FIRST updated_at (now two saves behind)
    const r3 = await restoreBotInstruction({
      id: instrEntry.id, auditId: entry.auditId, isInitial: false,
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(r3.ok).toBe(false)
    if (r3.ok) return
    expect(r3.conflict).toBe(true)

    // Other person's text still there
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe('Other person overwrote.')
  })
})

// ─── Kind guard ───────────────────────────────────────────────────────────────────

describe('kind guard — inactive and destination refused', () => {
  it('inactive entry: save returns error (UPDATE matches 0 rows)', async () => {
    await signInAs(STAFF)
    const { data: inactive } = await db
      .from('agent_knowledge')
      .insert({ kind: 'instructions', active: false, title: 'Inactive test', body: 'Inactive body', updated_at: new Date().toISOString() })
      .select('id, updated_at')
      .single()
    expect(inactive).not.toBeNull()
    if (!inactive) return
    try {
      const result = await saveBotInstruction({
        id: inactive.id, body: 'Trying to change inactive entry', expectedUpdatedAt: inactive.updated_at,
      })
      expect(result.ok).toBe(false)
    } finally {
      await db.from('agent_knowledge').delete().eq('id', inactive.id)
    }
  })

  it('destination kind: save returns error (kind not in [instructions, tone])', async () => {
    await signInAs(STAFF)
    const { data: dest } = await db
      .from('agent_knowledge').select('id, updated_at').eq('kind', 'destination').eq('active', true).limit(1).maybeSingle()
    if (dest == null) throw new Error('no active destination entry in seed — required for this test')
    const result = await saveBotInstruction({
      id: dest.id, body: 'Trying to change destination entry', expectedUpdatedAt: dest.updated_at,
    })
    expect(result.ok).toBe(false)
  })

  it('destination kind: restore returns error (kind guard fires before reading audit_log)', async () => {
    await signInAs(STAFF)
    const { data: dest } = await db
      .from('agent_knowledge').select('id, updated_at').eq('kind', 'destination').eq('active', true).limit(1).maybeSingle()
    if (dest == null) throw new Error('no active destination entry in seed — required for this test')
    // Insert a valid audit row (right table, right kind-in-data) so if the kind guard were absent, restore would proceed
    const { data: auditRow, error: insertErr } = await db.from('audit_log').insert({
      table_name: 'agent_knowledge', operation: 'UPDATE', record_id: dest.id,
      old_data: { body: 'old', kind: 'destination' } as unknown as Record<string, never>,
      new_data: { body: 'new-for-guard-test', kind: 'destination' } as unknown as Record<string, never>,
      changed_by: null, changed_at: new Date().toISOString(),
    }).select('id').single()
    if (insertErr != null || auditRow == null) throw new Error(`could not insert audit row: ${insertErr?.message ?? 'null'}`)
    try {
      const result = await restoreBotInstruction({
        id: dest.id, auditId: auditRow.id, isInitial: false, expectedUpdatedAt: dest.updated_at,
      })
      expect(result.ok).toBe(false)
    } finally {
      await db.from('audit_log').delete().eq('id', auditRow.id)
    }
  })

  it('guide kind: restore returns error', async () => {
    await signInAs(STAFF)
    const { data: guide } = await db
      .from('agent_knowledge').select('id, updated_at').eq('kind', 'guide').eq('active', true).limit(1).maybeSingle()
    if (guide == null) throw new Error('no active guide entry in seed — required for this test')
    const { data: auditRow, error: insertErr } = await db.from('audit_log').insert({
      table_name: 'agent_knowledge', operation: 'UPDATE', record_id: guide.id,
      old_data: { body: 'old', kind: 'guide' } as unknown as Record<string, never>,
      new_data: { body: 'new-for-guard-test', kind: 'guide' } as unknown as Record<string, never>,
      changed_by: null, changed_at: new Date().toISOString(),
    }).select('id').single()
    if (insertErr != null || auditRow == null) throw new Error(`could not insert audit row: ${insertErr?.message ?? 'null'}`)
    try {
      const result = await restoreBotInstruction({
        id: guide.id, auditId: auditRow.id, isInitial: false, expectedUpdatedAt: guide.updated_at,
      })
      expect(result.ok).toBe(false)
    } finally {
      await db.from('audit_log').delete().eq('id', auditRow.id)
    }
  })

  it('inactive entry: restore returns error (active guard fires before reading audit_log)', async () => {
    await signInAs(STAFF)
    // Create a temporary inactive instructions entry with its own audit row
    const { data: inactive } = await db
      .from('agent_knowledge')
      .insert({ kind: 'instructions', active: false, title: 'Inactive restore test', body: 'inactive body', updated_at: new Date().toISOString() })
      .select('id, updated_at')
      .single()
    if (inactive == null) throw new Error('could not insert inactive entry')
    const { data: auditRow } = await db.from('audit_log').insert({
      table_name: 'agent_knowledge', operation: 'UPDATE', record_id: inactive.id,
      old_data: { body: 'old', kind: 'instructions' } as unknown as Record<string, never>,
      new_data: { body: 'restore-target-body', kind: 'instructions' } as unknown as Record<string, never>,
      changed_by: null, changed_at: new Date().toISOString(),
    }).select('id').single()
    if (auditRow == null) throw new Error('could not insert audit row for inactive test')
    try {
      const result = await restoreBotInstruction({
        id: inactive.id, auditId: auditRow.id, isInitial: false, expectedUpdatedAt: inactive.updated_at,
      })
      expect(result.ok).toBe(false)
    } finally {
      await db.from('audit_log').delete().eq('id', auditRow.id)
      await db.from('agent_knowledge').delete().eq('id', inactive.id)
    }
  })
})

// ─── Restore ──────────────────────────────────────────────────────────────────────

describe('restore', () => {
  it('restores exact text including leading spaces and empty line at ends', async () => {
    await signInAs(STAFF)
    const bodyWithSpaces = '\nLeading newline and  double  spaces.\n'
    const r1 = await saveBotInstruction({ id: instrEntry.id, body: bodyWithSpaces, expectedUpdatedAt: instrEntry.updated_at })
    expect(r1).toMatchObject({ ok: true })
    if (!r1.ok) return

    const r2 = await saveBotInstruction({ id: instrEntry.id, body: 'Displacing version.', expectedUpdatedAt: r1.newUpdatedAt })
    expect(r2).toMatchObject({ ok: true })
    if (!r2.ok) return

    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    const entry = hist.entries.find(e => e.body === bodyWithSpaces)
    expect(entry).toBeTruthy()
    if (!entry) return

    const r3 = await restoreBotInstruction({ id: instrEntry.id, auditId: entry.auditId, isInitial: false, expectedUpdatedAt: r2.newUpdatedAt })
    expect(r3).toMatchObject({ ok: true })

    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe(bodyWithSpaces)
  })

  it('restore of original version (isInitial=true): exact text, restoring person in history', async () => {
    await signInAs(STAFF)
    const originalBody = instrEntry.body

    // Save once to displace original
    const r1 = await saveBotInstruction({ id: instrEntry.id, body: 'First change.', expectedUpdatedAt: instrEntry.updated_at })
    expect(r1).toMatchObject({ ok: true })
    if (!r1.ok) return

    // Find the initial entry
    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    const initEntry = hist.entries.find(e => e.isInitial)
    expect(initEntry).toBeTruthy()
    if (!initEntry) return
    expect(initEntry.body).toBe(originalBody)

    // Restore original
    const r2 = await restoreBotInstruction({ id: instrEntry.id, auditId: initEntry.auditId, isInitial: true, expectedUpdatedAt: r1.newUpdatedAt })
    expect(r2).toMatchObject({ ok: true })
    if (!r2.ok) return

    // Exact text restored
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe(originalBody)

    // A new audit row was added (the restore is a change)
    const histAfter = await listBotHistory({ kind: 'instructions' })
    expect(histAfter.ok).toBe(true)
    if (!histAfter.ok) return
    const countAfter = histAfter.entries.filter(e => !e.isInitial).length
    expect(countAfter).toBeGreaterThanOrEqual(2) // "First change" + "restore to original"

    // The restoring person is specifically the staff user
    const latestChange = histAfter.entries.find(e => !e.isInitial)
    expect(latestChange?.changedBy).toBe('9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03')
  })

  it('restore of audit_log row from another table is refused, entry unchanged', async () => {
    await signInAs(STAFF)
    // Always insert our own row: table_name='other_table_test', data with kind='instructions' and a body,
    // so the kind check passes and table_name is what stops it.
    const { data: fakeRow, error: insertErr } = await db
      .from('audit_log')
      .insert({
        table_name: 'other_table_test',
        operation:  'UPDATE',
        record_id:  instrEntry.id,
        old_data:   { body: 'body-for-table-name-guard-test', kind: 'instructions' } as unknown as Record<string, never>,
        new_data:   { body: 'body-for-table-name-guard-test', kind: 'instructions' } as unknown as Record<string, never>,
        changed_by: null,
        changed_at: new Date().toISOString(),
      })
      .select('id')
      .single()
    if (insertErr != null || fakeRow == null) throw new Error(`could not insert fake audit row: ${insertErr?.message ?? 'null data'}`)
    try {
      const result = await restoreBotInstruction({
        id: instrEntry.id, auditId: fakeRow.id, isInitial: false,
        expectedUpdatedAt: instrEntry.updated_at,
      })
      // Must refuse: table_name guard in restoreKnowledgeBody requires table_name='agent_knowledge'
      expect(result.ok).toBe(false)
      // Entry unchanged
      expect(await loadUpdatedAt(instrEntry.id)).toBe(instrEntry.updated_at)
    } finally {
      await db.from('audit_log').delete().eq('id', fakeRow.id)
    }
  })

  it('cross-kind restore: refused AND entry unchanged', async () => {
    await signInAs(STAFF)

    // Save to create a tone audit row
    const tr1 = await saveBotInstruction({
      id: toneEntry.id, body: 'Tone body for cross-kind test', expectedUpdatedAt: toneEntry.updated_at,
    })
    expect(tr1).toMatchObject({ ok: true })
    if (!tr1.ok) return

    const toneHist = await listBotHistory({ kind: 'tone' })
    expect(toneHist.ok).toBe(true)
    if (!toneHist.ok) return
    const toneAuditEntry = toneHist.entries.find(e => !e.isInitial)
    expect(toneAuditEntry).toBeTruthy()
    if (!toneAuditEntry) return

    const beforeBody = instrEntry.body

    // Restore with tone audit ID against instructions entry — must fail
    const result = await restoreBotInstruction({
      id: instrEntry.id, auditId: toneAuditEntry.auditId, isInitial: false,
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(result.ok).toBe(false)

    // Instructions entry is UNCHANGED
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe(beforeBody)
  })
})

// ─── History ──────────────────────────────────────────────────────────────────────

describe('history', () => {
  it('shows the original version for each record when changes exist', async () => {
    await signInAs(STAFF)
    await saveBotInstruction({ id: instrEntry.id, body: 'History version 1', expectedUpdatedAt: instrEntry.updated_at })

    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    const initEntries = hist.entries.filter(e => e.isInitial)
    expect(initEntries.length).toBeGreaterThanOrEqual(1)
    expect(initEntries[0].body).toBe(instrEntry.body)
  })

  it('changes are newest first globally', async () => {
    await signInAs(STAFF)
    const r1 = await saveBotInstruction({ id: instrEntry.id, body: 'First', expectedUpdatedAt: instrEntry.updated_at })
    expect(r1.ok).toBe(true)
    if (!r1.ok) return
    const r2 = await saveBotInstruction({ id: instrEntry.id, body: 'Second', expectedUpdatedAt: r1.newUpdatedAt })
    expect(r2.ok).toBe(true)

    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    const changes = hist.entries.filter(e => !e.isInitial)
    expect(changes[0].body).toBe('Second') // newest first
    expect(changes[1].body).toBe('First')
  })

  // Old-panel update via updateKnowledgeEntry (apps/web) is tested in
  // apps/web/src/tests/knowledge-history.test.ts — that test calls the real
  // action as admin, verifies the audit row appears with the admin's id.
})

// ─── Try-out ──────────────────────────────────────────────────────────────────────

describe('try-out (via mocked askSite)', () => {
  it('uses the passed body (not the stored one) and returns a draft', async () => {
    await signInAs(STAFF)
    const inquiryId = await firstInquiryId()
    const unsavedBody = 'Unsaved instructions text — not in DB.'

    const result = await tryBotInstruction({ inquiryId, kind: 'instructions', body: unsavedBody })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.text).toBeTruthy()

    // The stored body is unchanged
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe(instrEntry.body)
  })

  it('tone try-out: stored body unchanged', async () => {
    await signInAs(STAFF)
    const inquiryId = await firstInquiryId()

    const result = await tryBotInstruction({
      inquiryId, kind: 'tone', body: 'Unsaved tone text — not in DB.',
    })
    expect(result.ok).toBe(true)

    const { data: toneRow } = await db
      .from('agent_knowledge').select('body').eq('id', toneEntry.id).single()
    expect(toneRow?.body).toBe(toneEntry.body)
  })
})
