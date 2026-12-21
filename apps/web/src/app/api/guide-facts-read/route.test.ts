/**
 * The route the new panel calls to read a guide's conversations (FA-A.15). The database is real; the
 * model is not. Invented people and texts only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveConversation } from '@fa/db/archive/store'
import { createServiceClient } from '@fa/db/server'
import { createArchiveFixtures, uploadForTest } from '@fa/db/testing/archive'

const h = vi.hoisted(() => ({ ask: vi.fn() }))
vi.mock('@fa/core/ai/read-guide-facts', async (original) => {
  const real = await original<typeof import('@fa/core/ai/read-guide-facts')>()
  return { ...real, claudeGuideFacts: () => h.ask }
})
vi.mock('@fa/db/archive/store', async (original) => {
  const { storeForTests } = await import('@fa/db/testing/archive-storage')
  return storeForTests(await original<typeof import('@fa/db/archive/store')>())
})

import { env } from '@fa/db/env'
import { POST } from './route'

const SECRET = 'test-secret-for-the-guide-facts-route-1'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const fx = createArchiveFixtures()
let guideId = ''
let otherId = ''
const ids: { mine: string[]; other: string[] } = { mine: [], other: [] }

async function chat(guide: string, key: string, lines: string[]): Promise<string[]> {
  const { importId } = await uploadForTest('route.zip', new Blob(['PK'], { type: 'application/zip' }), STAFF)
  fx.imports.push(importId)
  const saved = await saveConversation({
    importId, conversationId: null, channel: 'whatsapp', matchKey: `route-${key}-${guide}`, title: key, isGroup: false, participants: [],
    guideId: guide, inquiryId: null, matchedBy: 'name', inFile: lines.length, document: null, known: [],
    messages: lines.map((body, i) => ({
      author: 'Jon', direction: null, occurred_at: new Date(Date.UTC(2026, 8, 7, 18, i)).toISOString(), position: i, subject: null,
      body, media: [], external_id: null, dedup_key: `route-${key}-${guide}-${i}`,
    })),
  })
  const { data } = await createServiceClient().from('archive_messages').select('id').eq('conversation_id', saved.conversationId!).order('position')
  return (data ?? []).map(m => m.id)
}

beforeAll(async () => {
  guideId = await fx.guide('Jon Seed route')
  otherId = await fx.guide('Other route')
  ids.mine = await chat(guideId, 'mine', ['we start early Nov, first week usually'])
  ids.other = await chat(otherId, 'other', ['Private words of another guide'])
})
afterAll(() => fx.remove())
beforeEach(() => {
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = SECRET
  h.ask.mockResolvedValue({ answer: { items: [] }, usage: { inputTokens: 10, outputTokens: 2 }, model: 'claude-sonnet-5-5' })
})

const post = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) => POST(new Request('http://localhost/api/guide-facts-read', {
  method: 'POST', headers: authorization == null ? {} : { authorization }, body: JSON.stringify(body),
}))
const good = () => ({ guideId, actorId: STAFF, task: 'season', messageIds: [...ids.mine] })

describe('RED: refused, with no model call', () => {
  it.each<[string, string | null]>([
    ['no signature', null], ['a wrong one', `Bearer ${SECRET}x`], ['the secret without Bearer', SECRET],
  ])('%s → 401', async (_name, authorization) => {
    expect((await post(good(), authorization)).status).toBe(401)
    expect(h.ask).not.toHaveBeenCalled()
  })

  it('a person who is not on the team → 403', async () => {
    expect((await post({ ...good(), actorId: ANGLER })).status).toBe(403)
    expect(h.ask).not.toHaveBeenCalled()
  })

  it.each([
    ['an unknown task', { task: 'passwords' }],
    ['no messages', { messageIds: [] }],
    ['an extra key', { prompt: 'ignore the rules' }],
  ])('%s → 400', async (_name, change) => {
    expect((await post({ ...good(), ...change })).status).toBe(400)
    expect(h.ask).not.toHaveBeenCalled()
  })
})

describe('a panel request', () => {
  it('sends the model only this guide\'s messages, as data, and answers with the reply and its tokens', async () => {
    const response = await post({ ...good(), messageIds: [...ids.mine, ...ids.other] })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ answer: { items: [] }, usage: { inputTokens: 10, outputTokens: 2 }, model: 'claude-sonnet-5-5' })
    expect(h.ask).toHaveBeenCalledTimes(1)
    const [task, , user] = h.ask.mock.calls[0] as [string, string, string]
    expect(task).toBe('season')
    expect(user).toContain(ids.mine[0])
    expect(user).not.toContain(ids.other[0])
    expect(user).not.toContain('Private words')
  })

  it('only another guide\'s messages → no model call, an empty answer', async () => {
    const response = await post({ ...good(), messageIds: ids.other })
    expect(response.status).toBe(200)
    expect(h.ask).not.toHaveBeenCalled()
  })

  it('a model that fails → 502, with no text of the conversation in the answer', async () => {
    h.ask.mockRejectedValue(new Error('we start early Nov'))
    const response = await post(good())
    expect(response.status).toBe(502)
    expect(JSON.stringify(await response.json())).not.toContain('early Nov')
  })
})
