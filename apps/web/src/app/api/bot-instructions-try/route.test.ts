/**
 * POST /api/bot-instructions-try (FA-A.18): only the panel, only for a team member;
 * the unsaved body goes into the override and nothing is stored.
 * Real local database; buildDraftContent runs for real — only the Anthropic call is
 * replaced by the provider-fake stand-in (areProvidersFaked: true → fakeDraftComplete).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { saveKnowledgeBody } from '@fa/db/agent-knowledge'
import { localPsql } from '@fa/db/testing/guide-facts'
import { env as dbEnv } from '@fa/db/env'
import { buildDraftContent } from '@fa/core/ai/draft-reply'

// ─── Fake out the Anthropic call — keep buildDraftContent real ───────────────

vi.mock('@/lib/provider-fake', async () => {
  const actual = await vi.importActual<typeof import('@/lib/provider-fake')>('@/lib/provider-fake')
  return {
    ...actual,
    areProvidersFaked: () => true,
    fakeDraftComplete: vi.fn(async (_prompt: string): Promise<string> =>
      '<email>FAKE_DRAFT_FOR_ROUTE_TEST</email>',
    ),
  }
})

const { POST } = await import('./route')
import { fakeDraftComplete } from '@/lib/provider-fake'

const SECRET = 'test-secret-bot-instructions-try-00001'
const STAFF  = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const db = createServiceClient()

type SeedEntry = { id: string; body: string; updated_at: string; updated_by: string | null }
let instrEntry: SeedEntry
let made: Awaited<ReturnType<typeof createTestInquiries>>
let startedAt = ''

function restoreEntry(e: SeedEntry) {
  const updatedByLiteral = e.updated_by != null ? `'${e.updated_by}'` : 'null'
  const r = localPsql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge
      set body = $$${e.body}$$,
          updated_at = '${e.updated_at}',
          updated_by = ${updatedByLiteral}
      where id = '${e.id}';
    alter table public.agent_knowledge enable trigger user;
    delete from public.audit_log where table_name = 'agent_knowledge' and changed_at >= '${startedAt}';
    commit;`)
  if (!r.ok) throw new Error(r.err)
}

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

  made = await createTestInquiries([
    {
      row:      {},
      messages: [{ who: 'client', body: 'Hello, I want to book a fishing trip.', at: new Date().toISOString() }],
    },
  ])
})

afterAll(async () => { await made.remove() })

afterEach(() => {
  restoreEntry(instrEntry)
  vi.mocked(fakeDraftComplete).mockClear()
})

beforeEach(() => {
  dbEnv.PANEL_SITE_SECRET = SECRET
  startedAt = new Date().toISOString()
  vi.mocked(fakeDraftComplete).mockClear()
})

const call = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) =>
  POST(new Request('http://localhost/api/bot-instructions-try', {
    method:  'POST',
    headers: authorization == null ? {} : { authorization },
    body:    JSON.stringify(body),
  }))

// ─── RED: refused before the model is ever called ────────────────────────────

describe('RED: refused before anything is read or written', () => {
  it.each<[string, string | null]>([
    ['no secret', null],
    ['a wrong one', `Bearer ${SECRET}x`],
    ['without Bearer', SECRET],
  ])('%s → 401', async (_w, auth) => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions', body: 'text' }, auth)
    expect(res.status).toBe(401)
    expect(vi.mocked(fakeDraftComplete)).not.toHaveBeenCalled()
  })

  it('a person outside the team → 403', async () => {
    const res = await call({ actorId: ANGLER, inquiryId: made.ids[0], kind: 'instructions', body: 'text' })
    expect(res.status).toBe(403)
    expect(vi.mocked(fakeDraftComplete)).not.toHaveBeenCalled()
  })

  it('missing body field → 400', async () => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions' })
    expect(res.status).toBe(400)
  })

  it('kind=guide (not instructions/tone) → 400', async () => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'guide', body: 'text' })
    expect(res.status).toBe(400)
    expect(vi.mocked(fakeDraftComplete)).not.toHaveBeenCalled()
  })

  it('empty body → 400', async () => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions', body: '' })
    expect(res.status).toBe(400)
  })
})

// ─── Try stores nothing and passes the unsaved body ──────────────────────────

describe('try stores nothing and passes the unsaved body', () => {
  it('instructions try: unsaved body in prompt; stored instructions NOT; tone from DB IS; nothing written', async () => {
    const unsavedInstructions = 'UNSAVED-INSTRUX-ROUTE-TEST-XKG7'

    // Snapshot before
    const { count: knowledgeBefore } = await db
      .from('agent_knowledge').select('*', { count: 'exact', head: true })
    const { count: msgBefore } = await db
      .from('messages').select('*', { count: 'exact', head: true }).eq('inquiry_id', made.ids[0])
    const { count: evtBefore } = await db
      .from('inquiry_events').select('*', { count: 'exact', head: true }).eq('inquiry_id', made.ids[0])

    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions', body: unsavedInstructions })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ text: expect.any(String) })

    // fakeDraftComplete captured the full assembled prompt
    const fakeComplete = vi.mocked(fakeDraftComplete)
    expect(fakeComplete).toHaveBeenCalledOnce()
    const [prompt] = fakeComplete.mock.calls[0]!

    // Unsaved body appears in the prompt
    expect(prompt).toContain(unsavedInstructions)

    // Stored instructions body is NOT in the prompt (replaced by the override)
    expect(prompt).not.toContain(instrEntry.body.slice(0, 40))

    // Tone body (the other kind, unaffected) IS still in the prompt
    const { data: tone } = await db
      .from('agent_knowledge').select('body')
      .eq('kind', 'tone').eq('active', true).limit(1).single()
    expect(tone?.body).toBeTruthy()
    expect(prompt).toContain(tone!.body.slice(0, 30))

    // Snapshot after: nothing written
    const { count: knowledgeAfter } = await db
      .from('agent_knowledge').select('*', { count: 'exact', head: true })
    const { count: msgAfter } = await db
      .from('messages').select('*', { count: 'exact', head: true }).eq('inquiry_id', made.ids[0])
    const { count: evtAfter } = await db
      .from('inquiry_events').select('*', { count: 'exact', head: true }).eq('inquiry_id', made.ids[0])

    expect(knowledgeAfter).toBe(knowledgeBefore)
    expect(msgAfter).toBe(msgBefore)
    expect(evtAfter).toBe(evtBefore)

    const { count: auditCount } = await db
      .from('audit_log').select('*', { count: 'exact', head: true })
      .eq('table_name', 'agent_knowledge').gte('changed_at', startedAt)
    expect(auditCount).toBe(0)
  })

  it('tone try: unsaved tone in prompt; stored tone NOT; instructions from DB IS', async () => {
    const unsavedTone = 'UNSAVED-TONE-ROUTE-TEST-ZWP3'

    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'tone', body: unsavedTone })
    expect(res.status).toBe(200)

    const fakeComplete = vi.mocked(fakeDraftComplete)
    expect(fakeComplete).toHaveBeenCalledOnce()
    const [prompt] = fakeComplete.mock.calls[0]!

    // Unsaved tone appears in the prompt
    expect(prompt).toContain(unsavedTone)

    // Stored instructions body IS still in the prompt (not overridden)
    expect(prompt).toContain(instrEntry.body.slice(0, 40))
  })
})

// ─── After a real save, a normal draft has the saved text ────────────────────

describe('normal draft picks up saved text', () => {
  it('after staff saves a body, buildDraftContent (no overrides) puts it in the prompt', async () => {
    const savedText = 'SAVED-INSTRUX-ROUTE-TEST-Q8R2'

    const result = await saveKnowledgeBody(instrEntry.id, savedText, STAFF, instrEntry.updated_at)
    expect(result).toMatchObject({ saved: true })

    // Build a normal draft (no overrides — simulates draftReply, not try-out)
    vi.mocked(fakeDraftComplete).mockClear()
    await buildDraftContent({
      inquiryId: made.ids[0], counterpart: 'angler', channel: 'email',
      apiKey: undefined, complete: vi.mocked(fakeDraftComplete), allowFormOnly: true,
    })

    expect(vi.mocked(fakeDraftComplete)).toHaveBeenCalledOnce()
    const [prompt] = vi.mocked(fakeDraftComplete).mock.calls[0]!

    // The saved text is now in the prompt
    expect(prompt).toContain(savedText)
    // The old seed instructions are gone
    expect(prompt).not.toContain(instrEntry.body.slice(0, 40))
  })
})

// ─── RED proof: secret check blocks before the model is called ───────────────

describe('RED proof: secret check', () => {
  it('when the secret check is in place, 401 stops before fakeDraftComplete is called', async () => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions', body: 'text' }, null)
    expect(res.status).toBe(401)
    expect(vi.mocked(fakeDraftComplete)).not.toHaveBeenCalled()
  })
})
