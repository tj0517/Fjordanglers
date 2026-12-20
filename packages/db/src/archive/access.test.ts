/** Nobody but the server reads the archive or an uploaded file (FA-A.13, RED). */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '../server'
import { createAnonTestClient } from '../testing/anon-client'
import { createArchiveFixtures, uploadForTest } from '../testing/archive'
import { storageUp } from '../testing/archive-storage'
import { createRoleTestUser } from '../testing/role-user'
import { saveConversation } from './store'

vi.mock('./store', async (original) => {
  const { storeForTests } = await import('../testing/archive-storage')
  return storeForTests(await original<typeof import('./store')>())
})

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const TABLES = ['archive_imports', 'archive_conversations', 'archive_messages', 'archive_documents', 'archive_import_conversations'] as const
const fx = createArchiveFixtures()
const sessions: Record<string, ReturnType<typeof createAnonTestClient>> = {}
const cleanups: (() => Promise<unknown>)[] = []
let path = ''
let conversationId = ''

beforeAll(async () => {
  const upload = await uploadForTest('x.zip', new Blob(['PK'], { type: 'application/zip' }), STAFF)
  path = upload.path
  fx.imports.push(upload.importId)
  const saved = await saveConversation({
    importId: upload.importId, conversationId: null, channel: 'profile', matchKey: `access-${upload.importId}`, title: 'Access test', isGroup: false, participants: [],
    guideId: null, inquiryId: null, matchedBy: null, inFile: 1, known: [], document: { body: 'text', content_hash: 'x' },
    messages: [{ author: 'A', direction: null, occurred_at: '2026-09-07T10:00:00Z', position: 0, subject: null, body: 'text', media: [], external_id: null, dedup_key: 'x' }],
  })
  conversationId = saved.conversationId ?? ''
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
  if (storageUp) await createServiceClient().storage.from('archive-uploads').remove([path])
  for (const cleanup of cleanups) await cleanup()
  fx.remove()
})

it('the server sees a row in every table', async () => {
  const db = createServiceClient()
  for (const table of TABLES) expect((await db.from(table).select('*', { count: 'exact', head: true })).count, table).toBeGreaterThan(0)
})

it.skipIf(!storageUp)('the server opens the file', async () => {
  expect((await createServiceClient().storage.from('archive-uploads').download(path)).error).toBeNull()
})

describe.each(['publishable key', 'guide', 'angler', 'staff'])('RED: %s', (who) => {
  it('reads 0 rows of every table', async () => {
    for (const table of TABLES) {
      const { data, error } = await sessions[who].from(table).select('*')
      expect([table, data ?? [], error?.code]).toEqual([table, [], '42501'])
    }
  })

  it.skipIf(!storageUp)('cannot open, sign, list, replace or add a file', async () => {
    const bucket = sessions[who].storage.from('archive-uploads')
    expect((await bucket.download(path)).data).toBeNull()
    expect((await bucket.createSignedUrl(path, 60)).data).toBeNull()
    expect((await bucket.list()).data ?? []).toEqual([])
    const file = new Blob(['PK'], { type: 'application/zip' })
    expect((await bucket.upload(path, file, { upsert: true, contentType: 'application/zip' })).error).not.toBeNull()
    expect((await bucket.upload(`other-${path}`, file, { contentType: 'application/zip' })).error).not.toBeNull()
  })

  it('cannot call any of the seven functions', async () => {
    const db = sessions[who]
    const answers = await Promise.all([
      db.rpc('archive_unassigned', { p_limit: 10, p_offset: 0 }), db.rpc('archive_import_list', { p_limit: 10 }),
      db.rpc('archive_skip_conversation', { p_conversation_id: conversationId, p_actor: STAFF }), db.rpc('archive_copy_inquiry_emails'),
      db.rpc('archive_shared_conversations', { p_channel: 'profile', p_dedup_keys: ['x'] }),
      db.rpc('archive_assign_conversation', { p_conversation_id: conversationId, p_guide_id: STAFF, p_inquiry_id: STAFF, p_actor: STAFF }),
      db.rpc('archive_save_conversation', {
        p_import_id: STAFF, p_conversation_id: conversationId, p_channel: 'profile', p_match_key: 'x', p_title: 'x', p_is_group: false, p_participants: [],
        p_guide_id: STAFF, p_inquiry_id: STAFF, p_matched_by: 'name', p_in_file: 0, p_messages: [], p_document: null, p_known: [],
      }),
    ])
    expect(answers.map(a => a.error?.code)).toEqual(Array(7).fill('42501'))
  })
})
