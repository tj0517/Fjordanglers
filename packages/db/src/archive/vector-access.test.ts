/** Nobody but the server reads the vector store or calls its functions (FA-A.14, RED). */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '../server'
import { createAnonTestClient } from '../testing/anon-client'
import { createArchiveFixtures, uploadForTest } from '../testing/archive'
import { createRoleTestUser } from '../testing/role-user'
import type { Json } from '../database.types'
import { saveConversation } from './store'

vi.mock('./store', async (original) => {
  const { storeForTests } = await import('../testing/archive-storage')
  return storeForTests(await original<typeof import('./store')>())
})

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const MODEL = 'fake-access-test'
const TABLES = ['archive_chunks', 'archive_index_state', 'archive_index_status'] as const
const VECTOR = JSON.stringify(Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : 0)))
/** The save function as the server calls it; the data layer's wrapper is not needed to prove access. */
async function saveChunk(hash: string, messageIds: string[]) {
  const { error } = await createServiceClient().rpc('archive_index_save', {
    p_conversation_id: conversationId, p_model: MODEL, p_messages: 1, p_documents: 0, p_keep: [hash],
    p_chunks: [{ document_id: null, message_ids: messageIds, body: 'text', content_hash: hash, embedding: JSON.parse(VECTOR) as Json, first_at: null, last_at: null }],
  })
  return error
}
const fx = createArchiveFixtures()
const sessions: Record<string, ReturnType<typeof createAnonTestClient>> = {}
const cleanups: (() => Promise<unknown>)[] = []
let conversationId = ''
let refused: { code?: string } | null = null

beforeAll(async () => {
  const upload = await uploadForTest('x.zip', new Blob(['PK'], { type: 'application/zip' }), STAFF)
  fx.imports.push(upload.importId)
  const saved = await saveConversation({
    importId: upload.importId, conversationId: null, channel: 'whatsapp', matchKey: `vector-access-${upload.importId}`, title: 'Access test',
    isGroup: false, participants: [], guideId: null, inquiryId: null, matchedBy: null, inFile: 1, known: [], document: null,
    messages: [{ author: 'A', direction: null, occurred_at: '2026-09-07T10:00:00Z', position: 0, subject: null, body: 'text', media: [], external_id: null, dedup_key: 'x' }],
  })
  conversationId = saved.conversationId ?? ''
  // A chunk always covers messages or a document: with neither, the save is refused (checked below).
  refused = await saveChunk('a'.repeat(64), [])
  const { data: message } = await createServiceClient().from('archive_messages').select('id').eq('conversation_id', conversationId).single()
  const failed = await saveChunk('b'.repeat(64), [message?.id ?? ''])
  if (failed != null) throw new Error(failed.message)
  await createServiceClient().from('archive_index_status').upsert({ model: MODEL, succeeded_at: new Date().toISOString() })
  sessions['publishable key'] = createAnonTestClient()
  for (const role of ['guide', 'angler', 'staff'] as const) {
    const user = await createRoleTestUser(role)
    cleanups.push(user.remove)
    sessions[role] = createAnonTestClient()
    const { error } = await sessions[role].auth.signInWithPassword(user)
    if (error != null) throw new Error(error.message)
  }
})
afterAll(async () => {
  await createServiceClient().from('archive_index_status').delete().eq('model', MODEL)
  for (const cleanup of cleanups) await cleanup()
  fx.remove()
})

it('the server sees the rows and calls every function', async () => {
  const db = createServiceClient()
  const counts = await Promise.all(TABLES.map(async t => (await db.from(t).select('*', { count: 'exact', head: true }).eq('model', MODEL)).count))
  expect(counts).toEqual([1, 1, 1])
  const answers = await Promise.all([
    db.rpc('archive_index_counts', { p_model: MODEL, p_guide_id: STAFF }),
    db.rpc('archive_index_pending', { p_model: MODEL, p_limit: 1 }),
    db.rpc('archive_search', { p_embedding: VECTOR, p_model: MODEL, p_limit: 5, p_guide_id: null as unknown as string, p_inquiry_id: null as unknown as string, p_channel: null as unknown as string }),
  ])
  expect(answers.map(a => a.error)).toEqual([null, null, null])
  expect(answers[2].data?.map(h => h.conversation_id)).toEqual([conversationId])
})

it('RED: a chunk that covers neither messages nor a document is refused', async () => {
  expect(refused?.code).toBe('23514')
  expect(Number((await createServiceClient().from('archive_chunks').select('*', { count: 'exact', head: true }).eq('content_hash', 'a'.repeat(64))).count)).toBe(0)
})

describe.each(['publishable key', 'guide', 'angler', 'staff'])('RED: %s', (who) => {
  it('reads 0 rows of every table', async () => {
    for (const table of TABLES) {
      const { data, error } = await sessions[who].from(table).select('*')
      expect([table, data ?? [], error?.code]).toEqual([table, [], '42501'])
    }
  })

  it('cannot call any of the four functions', async () => {
    const db = sessions[who]
    const answers = await Promise.all([
      db.rpc('archive_index_counts', { p_model: MODEL, p_guide_id: STAFF }),
      db.rpc('archive_index_pending', { p_model: MODEL, p_limit: 10 }),
      db.rpc('archive_search', { p_embedding: VECTOR, p_model: MODEL, p_limit: 5, p_guide_id: STAFF, p_inquiry_id: STAFF, p_channel: 'whatsapp' }),
      db.rpc('archive_index_save', { p_conversation_id: conversationId, p_model: MODEL, p_messages: 0, p_documents: 0, p_keep: [], p_chunks: [] }),
    ])
    expect(answers.map(a => a.error?.code)).toEqual(Array(4).fill('42501'))
    expect(answers.map(a => a.data)).toEqual([null, null, null, null])
  })
})
