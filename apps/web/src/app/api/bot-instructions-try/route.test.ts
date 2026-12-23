/**
 * POST /api/bot-instructions-try (FA-A.18): only the panel, only for a team member;
 * the unsaved body goes into the override and nothing is stored.
 * Real local database; buildDraftContent is mocked to avoid an Anthropic call.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { env as dbEnv } from '@fa/db/env'

// ─── Mock buildDraftContent so no Anthropic call is made ────────────────────

vi.mock('@fa/core/ai/draft-reply', async () => {
  const actual = await vi.importActual<typeof import('@fa/core/ai/draft-reply')>('@fa/core/ai/draft-reply')
  return {
    ...actual,
    buildDraftContent: vi.fn().mockResolvedValue({
      text: 'Fake draft for route test.', subject: null,
      usedIds: [], usedEntries: [], conversation: '', formatIssue: null,
    }),
  }
})

const { POST } = await import('./route')
import { buildDraftContent } from '@fa/core/ai/draft-reply'

const SECRET = 'test-secret-bot-instructions-try-00001'
const STAFF  = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const db = createServiceClient()

let made: Awaited<ReturnType<typeof createTestInquiries>>
let startedAt = ''

beforeAll(async () => {
  made = await createTestInquiries([
    {
      row:      {},
      messages: [{ who: 'client', body: 'Hello, I want to book a trip.', at: new Date().toISOString() }],
    },
  ])
})
afterAll(async () => { await made.remove() })

beforeEach(() => {
  dbEnv.PANEL_SITE_SECRET = SECRET
  startedAt = new Date().toISOString()
  vi.mocked(buildDraftContent).mockClear()
})

const call = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) =>
  POST(new Request('http://localhost/api/bot-instructions-try', {
    method:  'POST',
    headers: authorization == null ? {} : { authorization },
    body:    JSON.stringify(body),
  }))

// ─── RED: refused before anything is read or written ─────────────────────────

describe('RED: refused before anything is read or written', () => {
  it.each<[string, string | null]>([
    ['no secret', null],
    ['a wrong one', `Bearer ${SECRET}x`],
    ['without Bearer', SECRET],
  ])('%s → 401', async (_w, auth) => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions', body: 'text' }, auth)
    expect(res.status).toBe(401)
    expect(vi.mocked(buildDraftContent)).not.toHaveBeenCalled()
  })

  it('a person outside the team → 403', async () => {
    const res = await call({ actorId: ANGLER, inquiryId: made.ids[0], kind: 'instructions', body: 'text' })
    expect(res.status).toBe(403)
    expect(vi.mocked(buildDraftContent)).not.toHaveBeenCalled()
  })

  it('missing body field → 400', async () => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions' })
    expect(res.status).toBe(400)
  })

  it('kind=guide (not instructions/tone) → 400', async () => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'guide', body: 'text' })
    expect(res.status).toBe(400)
    expect(vi.mocked(buildDraftContent)).not.toHaveBeenCalled()
  })

  it('empty body → 400', async () => {
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions', body: '' })
    expect(res.status).toBe(400)
  })
})

// ─── Try stores nothing ───────────────────────────────────────────────────────

describe('try stores nothing and passes the unsaved body', () => {
  it('instructions try: unsaved body in override, no audit row, no message, no event', async () => {
    const unsavedBody = 'Unsaved instructions — route test.'

    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'instructions', body: unsavedBody })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ text: expect.any(String) })

    // Unsaved body went into the override
    const mockBuild = vi.mocked(buildDraftContent)
    expect(mockBuild).toHaveBeenCalledOnce()
    const [, overrides] = mockBuild.mock.calls[0]!
    expect(overrides?.instructionsBody).toBe(unsavedBody)
    expect(overrides?.toneBody).toBeUndefined()

    // Nothing was written to the database
    const { count: auditCount } = await db.from('audit_log')
      .select('*', { count: 'exact', head: true })
      .eq('table_name', 'agent_knowledge').gte('changed_at', startedAt)
    expect(auditCount).toBe(0)

    const { count: msgCount } = await db.from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('inquiry_id', made.ids[0]).gte('created_at', startedAt)
    expect(msgCount).toBe(0)

    const { count: evtCount } = await db.from('inquiry_events')
      .select('*', { count: 'exact', head: true })
      .eq('inquiry_id', made.ids[0]).gte('occurred_at', startedAt)
    expect(evtCount).toBe(0)
  })

  it('tone try: toneBody in override, instructionsBody absent', async () => {
    const unsavedTone = 'Unsaved tone — route test.'
    const res = await call({ actorId: STAFF, inquiryId: made.ids[0], kind: 'tone', body: unsavedTone })
    expect(res.status).toBe(200)

    const [, overrides] = vi.mocked(buildDraftContent).mock.calls[0]!
    expect(overrides?.toneBody).toBe(unsavedTone)
    expect(overrides?.instructionsBody).toBeUndefined()
  })
})
