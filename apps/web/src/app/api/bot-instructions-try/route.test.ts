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
// Row as it was before beforeAll modified it — restored in afterAll to leave the lane DB clean.
let originalInstrEntry: SeedEntry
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

/** Full snapshot of rows that the try path must not touch. */
async function snapState(inquiryId = made.ids[0]) {
  const [msgs, knowledge, events] = await Promise.all([
    db.from('messages')
      .select('*')
      .eq('inquiry_id', inquiryId)
      .order('id'),
    db.from('agent_knowledge')
      .select('*')
      .order('id'),
    db.from('inquiry_events')
      .select('*')
      .eq('inquiry_id', inquiryId)
      .order('id'),
  ])
  return { msgs: msgs.data, knowledge: knowledge.data, events: events.data }
}

// Known body written by beforeAll so that instrEntry.body is stable across runs.
// Without this, a previous run that called saveKnowledgeBody + afterEach restoreEntry
// would leave SAVED-INSTRUX-ROUTE-TEST-Q8R2 in the DB, breaking the "normal draft" check.
const INSTRUX_SEED_BODY = 'SEED-INSTRUX-FOR-ROUTE-TESTS-H5R2'

beforeAll(async () => {
  // Read the ORIGINAL row before beforeAll modifies it, so afterAll can restore it.
  const { data: orig } = await db
    .from('agent_knowledge')
    .select('id, body, updated_at, updated_by')
    .eq('kind', 'instructions')
    .eq('active', true)
    .limit(1)
    .single()
  if (orig == null) throw new Error('no active instructions entry in the local seed')
  originalInstrEntry = orig

  // Reset to a stable known body before capturing instrEntry, so afterEach restores
  // to this value and subsequent runs always start from the same state.
  const reset = localPsql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge set body = $$${INSTRUX_SEED_BODY}$$
      where kind = 'instructions' and active = true;
    alter table public.agent_knowledge enable trigger user;
    commit;`)
  if (!reset.ok) throw new Error(`failed to reset instrux seed: ${reset.err}`)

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
    // Second inquiry — no existing agent draft, used in the "no-draft case" test.
    {
      row:      {},
      messages: [{ who: 'client', body: 'Second inquiry — no agent draft yet.', at: new Date().toISOString() }],
    },
  ])

  // Add an existing agent draft to made.ids[0] so that an accidental draftReply() call
  // in the try path would OVERWRITE it (body changes without row count changing) —
  // a full-row comparison catches this; a count comparison would not.
  const { error: draftErr } = await db.from('messages').insert({
    inquiry_id:  made.ids[0],
    channel:     'email',
    direction:   'outbound',
    counterpart: 'angler',
    status:      'draft',
    body:        'EXISTING-DRAFT-FOR-ROUTE-TEST-YR9K',
    drafted_by:  'agent',
  })
  if (draftErr != null) throw new Error(`could not insert existing draft: ${draftErr.message}`)
})

afterAll(async () => {
  await made.remove()
  // Restore the original row so the lane DB is left as it was before this test run.
  restoreEntry(originalInstrEntry)
})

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
  it('instructions try: unsaved body in prompt; stored instructions NOT; tone from DB IS; nothing written (inquiry with existing draft)', async () => {
    const unsavedInstructions = 'UNSAVED-INSTRUX-ROUTE-TEST-XKG7'

    // Full-row snapshot before: an accidental draftReply() call would UPDATE the
    // existing draft body (count unchanged, but rows differ) — toEqual catches it.
    const before = await snapState(made.ids[0])

    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions', body: unsavedInstructions })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ text: expect.any(String) })

    const fakeComplete = vi.mocked(fakeDraftComplete)
    expect(fakeComplete).toHaveBeenCalledOnce()
    const [prompt] = fakeComplete.mock.calls[0]!

    // Unsaved body appears in the prompt (the override was applied)
    expect(prompt).toContain(unsavedInstructions)

    // Stored instructions body is NOT in the prompt (replaced by the override)
    expect(prompt).not.toContain(instrEntry.body.slice(0, 40))

    // Tone body (the other kind, unaffected) IS still in the prompt
    const { data: tone } = await db
      .from('agent_knowledge').select('body')
      .eq('kind', 'tone').eq('active', true).limit(1).single()
    expect(tone?.body).toBeTruthy()
    expect(prompt).toContain(tone!.body.slice(0, 30))

    // Full-row snapshot after: nothing written to messages, knowledge, or events
    const after = await snapState(made.ids[0])
    expect(after.msgs).toEqual(before.msgs)
    expect(after.knowledge).toEqual(before.knowledge)
    expect(after.events).toEqual(before.events)

    // Trigger check: the AFTER UPDATE trigger on agent_knowledge did not fire
    const { count: auditCount } = await db
      .from('audit_log').select('*', { count: 'exact', head: true })
      .eq('table_name', 'agent_knowledge').gte('changed_at', startedAt)
    expect(auditCount).toBe(0)
  })

  it('instructions try: nothing written (inquiry without an existing draft — no row added)', async () => {
    const unsavedInstructions = 'UNSAVED-INSTRUX-NODRAFT-ROUTE-TEST-M4K9'

    // made.ids[1] has no agent draft; an accidental draftReply() would INSERT a new row
    // — the toEqual comparison catches that too.
    const before = await snapState(made.ids[1])

    const res = await call({ actorId: STAFF, inquiryId: made.ids[1], kind: 'instructions', body: unsavedInstructions })
    expect(res.status).toBe(200)

    const after = await snapState(made.ids[1])
    expect(after.msgs).toEqual(before.msgs)
    expect(after.knowledge).toEqual(before.knowledge)
    expect(after.events).toEqual(before.events)
  })

  it('tone try: unsaved tone in prompt; stored tone NOT; instructions from DB IS; nothing written', async () => {
    const unsavedTone = 'UNSAVED-TONE-ROUTE-TEST-ZWP3'

    // Fetch the stored tone body first so we can verify it is NOT in the prompt
    const { data: storedTone } = await db
      .from('agent_knowledge').select('body')
      .eq('kind', 'tone').eq('active', true).limit(1).single()
    expect(storedTone?.body).toBeTruthy()

    const before = await snapState(made.ids[0])

    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'tone', body: unsavedTone })
    expect(res.status).toBe(200)

    const fakeComplete = vi.mocked(fakeDraftComplete)
    expect(fakeComplete).toHaveBeenCalledOnce()
    const [prompt] = fakeComplete.mock.calls[0]!

    // Unsaved tone appears in the prompt
    expect(prompt).toContain(unsavedTone)

    // Stored tone body is NOT in the prompt (replaced by the override)
    expect(prompt).not.toContain(storedTone!.body.slice(0, 30))

    // Stored instructions body IS still in the prompt (not overridden)
    expect(prompt).toContain(instrEntry.body.slice(0, 40))

    // Full-row snapshot after: nothing written
    const after = await snapState(made.ids[0])
    expect(after.msgs).toEqual(before.msgs)
    expect(after.knowledge).toEqual(before.knowledge)
    expect(after.events).toEqual(before.events)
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
