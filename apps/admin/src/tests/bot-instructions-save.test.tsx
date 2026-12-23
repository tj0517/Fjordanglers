/**
 * FA-A.18 — bot-instructions actions: save / restore / try-out / history, against the local stack.
 *
 * Tests the full action layer with a real database and real auth (cookie jar + requireStaff()).
 * The only fakes are Next's request scope (cookies, revalidatePath) and askSite for the try-out.
 *
 * Red proofs for: inactive entry, destination kind, cross-kind restore, outdated version,
 * angler + signed-out refused.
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

async function signInAs(creds: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', creds.email)
  data.set('password', creds.password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

// ─── Seed state ──────────────────────────────────────────────────────────────────

type SeedEntry = { id: string; body: string; updated_at: string }
let instrEntry: SeedEntry
let toneEntry:  SeedEntry | null = null
let startedAt = ''

beforeAll(async () => {
  const { data: instr } = await db
    .from('agent_knowledge')
    .select('id, body, updated_at')
    .eq('kind', 'instructions')
    .eq('active', true)
    .limit(1)
    .single()
  if (instr == null) throw new Error('no active instructions entry in the local seed')
  instrEntry = instr

  const { data: tone } = await db
    .from('agent_knowledge')
    .select('id, body, updated_at')
    .eq('kind', 'tone')
    .eq('active', true)
    .limit(1)
    .maybeSingle()
  toneEntry = tone ?? null
})

beforeEach(() => {
  jar.clear()
  startedAt = new Date().toISOString()
})

afterEach(() => {
  // Restore original bodies and purge audit rows; bypass trigger to keep the log clean.
  sql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge set body = $$${instrEntry.body}$$, updated_at = '${instrEntry.updated_at}', updated_by = null
      where id = '${instrEntry.id}';
    alter table public.agent_knowledge enable trigger user;
    delete from public.audit_log where table_name = 'agent_knowledge' and changed_at >= '${startedAt}';
    commit;`)

  if (toneEntry != null) {
    sql(`begin;
      alter table public.agent_knowledge disable trigger user;
      update public.agent_knowledge set body = $$${toneEntry.body}$$, updated_at = '${toneEntry.updated_at}', updated_by = null
        where id = '${toneEntry.id}';
      alter table public.agent_knowledge enable trigger user;
      commit;`)
  }
})

// ─── Helper ──────────────────────────────────────────────────────────────────────

async function loadUpdatedAt(id: string): Promise<string> {
  const { data } = await db.from('agent_knowledge').select('updated_at').eq('id', id).single()
  return data?.updated_at ?? ''
}

// ─── Auth guard ───────────────────────────────────────────────────────────────────

describe('auth — save and restore refused without staff', () => {
  it('signed-out call throws (requireStaff rejects unauthenticated)', async () => {
    // jar is empty; requireStaff throws UnauthorizedError
    await expect(saveBotInstruction({
      id: instrEntry.id,
      body: 'some text',
      expectedUpdatedAt: instrEntry.updated_at,
    })).rejects.toThrow()
    // DB unchanged
    const freshAt = await loadUpdatedAt(instrEntry.id)
    expect(freshAt).toBe(instrEntry.updated_at)
  })

  it('angler call throws (requireStaff rejects non-staff role)', async () => {
    await signInAs(ANGLER)
    await expect(saveBotInstruction({
      id: instrEntry.id,
      body: 'angler body',
      expectedUpdatedAt: instrEntry.updated_at,
    })).rejects.toThrow()
    // DB unchanged
    const freshAt = await loadUpdatedAt(instrEntry.id)
    expect(freshAt).toBe(instrEntry.updated_at)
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
    // First save
    const r1 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Version B',
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(r1).toMatchObject({ ok: true })
    if (!r1.ok) return
    const at1 = r1.newUpdatedAt

    // Second save
    const r2 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Version C',
      expectedUpdatedAt: at1,
    })
    expect(r2).toMatchObject({ ok: true })
    if (!r2.ok) return
    const at2 = r2.newUpdatedAt

    // List history — should contain both changes plus original version
    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    expect(hist.entries.length).toBeGreaterThanOrEqual(3) // 2 changes + original

    // Find the audit entry for "Version B"
    const versionBEntry = hist.entries.find(e => e.body === 'Version B' && !e.isInitial)
    expect(versionBEntry).toBeTruthy()
    if (!versionBEntry) return

    // Restore to "Version B"
    const r3 = await restoreBotInstruction({
      id: instrEntry.id,
      auditId: versionBEntry.auditId,
      isInitial: false,
      expectedUpdatedAt: at2,
    })
    expect(r3).toMatchObject({ ok: true })
    if (!r3.ok) return
    const at3 = r3.newUpdatedAt

    // Verify restored body
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe('Version B')

    // Final save after restore
    const r4 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Version D',
      expectedUpdatedAt: at3,
    })
    expect(r4).toMatchObject({ ok: true })
  })

  it('stores exact text — no trimming', async () => {
    await signInAs(STAFF)
    const bodyWithWhitespace = '  Leading and trailing spaces.  '
    const result = await saveBotInstruction({
      id: instrEntry.id,
      body: bodyWithWhitespace,
      expectedUpdatedAt: instrEntry.updated_at,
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
      id: instrEntry.id,
      body: 'Staff changes this.',
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(result).toMatchObject({ ok: true })
  })
})

// ─── Conflict / guard ─────────────────────────────────────────────────────────────

describe('outdated version refused', () => {
  it('save with stale updated_at returns conflict', async () => {
    await signInAs(STAFF)

    // First save to advance updated_at
    const r1 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Version E',
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(r1).toMatchObject({ ok: true })

    // Second save using the ORIGINAL (now stale) updated_at
    const r2 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Version F',
      expectedUpdatedAt: instrEntry.updated_at,  // stale
    })
    expect(r2.ok).toBe(false)
    if (r2.ok) return
    expect(r2.conflict).toBe(true)
  })

  it('restore with stale updated_at returns conflict', async () => {
    await signInAs(STAFF)

    // Save to create a history entry
    const r1 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Version for restore test',
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(r1).toMatchObject({ ok: true })
    if (!r1.ok) return

    // Advance updated_at once more
    const r2 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Yet another version',
      expectedUpdatedAt: r1.newUpdatedAt,
    })
    expect(r2).toMatchObject({ ok: true })
    if (!r2.ok) return

    // Get history entry
    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    const entry = hist.entries.find(e => e.body === 'Version for restore test')
    expect(entry).toBeTruthy()
    if (!entry) return

    // Attempt restore with the FIRST updated_at (now stale by two saves)
    const r3 = await restoreBotInstruction({
      id: instrEntry.id,
      auditId: entry.auditId,
      isInitial: false,
      expectedUpdatedAt: instrEntry.updated_at,  // stale
    })
    expect(r3.ok).toBe(false)
    if (r3.ok) return
    expect(r3.conflict).toBe(true)
  })
})

describe('kind guard — inactive and destination refused', () => {
  it('inactive entry: save returns conflict (UPDATE matches 0 rows)', async () => {
    await signInAs(STAFF)

    // Insert a temporary inactive entry
    const { data: inactive } = await db
      .from('agent_knowledge')
      .insert({ kind: 'instructions', active: false, title: 'Inactive test', body: 'Inactive body', updated_at: new Date().toISOString() })
      .select('id, updated_at')
      .single()
    if (inactive == null) return

    try {
      const result = await saveBotInstruction({
        id: inactive.id,
        body: 'Trying to change inactive entry',
        expectedUpdatedAt: inactive.updated_at,
      })
      // B6: .eq('active', true) guard — 0 rows matched → conflict-like response
      expect(result.ok).toBe(false)
    } finally {
      await db.from('agent_knowledge').delete().eq('id', inactive.id)
    }
  })

  it('destination kind: save returns conflict (kind not in [instructions, tone])', async () => {
    await signInAs(STAFF)

    const { data: dest } = await db
      .from('agent_knowledge')
      .select('id, updated_at')
      .eq('kind', 'destination')
      .eq('active', true)
      .limit(1)
      .maybeSingle()

    if (dest == null) return // no destination entry in seed — skip

    const result = await saveBotInstruction({
      id: dest.id,
      body: 'Trying to change destination entry',
      expectedUpdatedAt: dest.updated_at,
    })
    // B6: .in('kind', ['instructions', 'tone']) guard — 0 rows matched
    expect(result.ok).toBe(false)
  })
})

// ─── Restore ──────────────────────────────────────────────────────────────────────

describe('restore', () => {
  it('restores exact text — no trimming', async () => {
    await signInAs(STAFF)

    // Save a body with significant whitespace
    const r1 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Version with  double  spaces.',
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(r1).toMatchObject({ ok: true })
    if (!r1.ok) return

    // Save again to displace
    const r2 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'Displacing version.',
      expectedUpdatedAt: r1.newUpdatedAt,
    })
    expect(r2).toMatchObject({ ok: true })
    if (!r2.ok) return

    // Find history entry for the whitespace body
    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return
    const entry = hist.entries.find(e => e.body === 'Version with  double  spaces.')
    expect(entry).toBeTruthy()
    if (!entry) return

    // Restore it
    const r3 = await restoreBotInstruction({
      id: instrEntry.id,
      auditId: entry.auditId,
      isInitial: false,
      expectedUpdatedAt: r2.newUpdatedAt,
    })
    expect(r3).toMatchObject({ ok: true })

    // Verify exact text
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe('Version with  double  spaces.')
  })

  it('cross-kind restore: restoreKnowledgeBody rejects mismatched kind in audit row', async () => {
    // This tests B2: if the auditId refers to a tone row but id is an instructions row,
    // the restore is refused (kind mismatch guard in restoreKnowledgeBody).
    if (toneEntry == null) return // no tone entry in seed — skip

    await signInAs(STAFF)

    // Save to create a tone audit row
    const tr1 = await saveBotInstruction({
      id: toneEntry.id,
      body: 'Tone body for cross-kind test',
      expectedUpdatedAt: toneEntry.updated_at,
    })
    expect(tr1).toMatchObject({ ok: true })
    if (!tr1.ok) return

    const toneHist = await listBotHistory({ kind: 'tone' })
    expect(toneHist.ok).toBe(true)
    if (!toneHist.ok) return
    const toneAuditEntry = toneHist.entries.find(e => !e.isInitial)
    if (!toneAuditEntry) return

    // Restore with the tone audit ID but against the instructions entry — should fail (kind mismatch)
    const result = await restoreBotInstruction({
      id: instrEntry.id,
      auditId: toneAuditEntry.auditId,
      isInitial: false,
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(result.ok).toBe(false)
  })
})

// ─── History ──────────────────────────────────────────────────────────────────────

describe('history', () => {
  it('shows the original version for each record when changes exist', async () => {
    await signInAs(STAFF)

    // Save to create history
    const r1 = await saveBotInstruction({
      id: instrEntry.id,
      body: 'History version 1',
      expectedUpdatedAt: instrEntry.updated_at,
    })
    expect(r1).toMatchObject({ ok: true })

    const hist = await listBotHistory({ kind: 'instructions' })
    expect(hist.ok).toBe(true)
    if (!hist.ok) return

    // Must contain at least one "initial" entry (the original version)
    const initialEntries = hist.entries.filter(e => e.isInitial)
    expect(initialEntries.length).toBeGreaterThanOrEqual(1)
    // Initial entry body is the seed/original body
    expect(initialEntries[0].body).toBe(instrEntry.body)
  })

  it('old-panel-style update (service role, no data-layer) still creates an audit row that appears in history', async () => {
    await signInAs(STAFF)

    // Before
    const histBefore = await listBotHistory({ kind: 'instructions' })
    expect(histBefore.ok).toBe(true)
    if (!histBefore.ok) return
    const countBefore = histBefore.entries.filter(e => !e.isInitial).length

    // Update via service role (simulates old panel / Supabase dashboard update)
    await db
      .from('agent_knowledge')
      .update({ body: 'Old-panel update from service role.', updated_by: null })
      .eq('id', instrEntry.id)

    // After
    const histAfter = await listBotHistory({ kind: 'instructions' })
    expect(histAfter.ok).toBe(true)
    if (!histAfter.ok) return
    const countAfter = histAfter.entries.filter(e => !e.isInitial).length

    expect(countAfter).toBe(countBefore + 1)
    const newEntry = histAfter.entries.find(e => !e.isInitial && e.body === 'Old-panel update from service role.')
    expect(newEntry).toBeTruthy()
  })
})

// ─── Try-out ──────────────────────────────────────────────────────────────────────

describe('try-out', () => {
  it('uses the passed body (not the stored one) and returns a draft', async () => {
    await signInAs(STAFF)

    // Get a recent inquiry to try on
    const { data: inquiries } = await db
      .from('inquiries')
      .select('id')
      .order('created_at', { ascending: false })
      .limit(1)
    if (!inquiries?.length) return // no inquiries in seed — skip

    const inquiryId = inquiries[0].id
    const unsavedBody = 'Unsaved instructions text — not in DB.'

    const result = await tryBotInstruction({ inquiryId, kind: 'instructions', body: unsavedBody })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.text).toBeTruthy()

    // The stored body is unchanged
    const loaded = await loadBotInstruction({ kind: 'instructions' })
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.entry.body).toBe(instrEntry.body) // original, unchanged
  })

  it('tone try-out also uses unsaved body', async () => {
    if (toneEntry == null) return // skip

    await signInAs(STAFF)

    const { data: inquiries } = await db
      .from('inquiries')
      .select('id')
      .order('created_at', { ascending: false })
      .limit(1)
    if (!inquiries?.length) return

    const result = await tryBotInstruction({
      inquiryId: inquiries[0].id,
      kind: 'tone',
      body: 'Unsaved tone text — not in DB.',
    })
    expect(result.ok).toBe(true)

    // DB unchanged
    const { data: toneRow } = await db
      .from('agent_knowledge')
      .select('body')
      .eq('id', toneEntry.id)
      .single()
    expect(toneRow?.body).toBe(toneEntry.body)
  })
})
