/**
 * Indexing and search of the archive against the real local database (FA-A.14), with a provider that
 * counts its calls. Invented people and texts only. The model name is this file's own, so runs of other
 * test files (each under its own model) never touch what is asserted here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assignConversation, saveConversation, skipConversation, type ArchiveMessageInput } from '@fa/db/archive/store'
import { readIndexStatus, searchChunks } from '@fa/db/archive/vector'
import { createArchiveFixtures, uploadForTest } from '@fa/db/testing/archive'
import { sql } from '@fa/db/testing/guide-facts'
import { indexArchive, readIndexView } from './indexing'
import { searchArchive } from './search'
import { bagOfWords, fakeEmbedder, type FakeEmbedder } from './testing-embedder'

vi.mock('@fa/db/archive/store', async (original) => {
  const { storeForTests } = await import('@fa/db/testing/archive-storage')
  return storeForTests(await original<typeof import('@fa/db/archive/store')>())
})

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const MODEL = 'fake-vector-test'
let fx: ReturnType<typeof createArchiveFixtures>
let embedder: FakeEmbedder
let word = ''
beforeEach(() => {
  fx = createArchiveFixtures()
  embedder = fakeEmbedder(MODEL)
  word = Array.from({ length: 10 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')
})
afterEach(() => { fx.remove() })

type Line = [minute: number, author: string, body: string]
const rows = (lines: Line[], from = 0): ArchiveMessageInput[] => lines.map(([minute, author, body], i) => ({
  author, direction: null, occurred_at: new Date(Date.UTC(2026, 8, 13, 10, minute)).toISOString(), position: from + i,
  subject: null, body, media: [], external_id: null, dedup_key: `${word}-${from + i}`,
}))

/** One conversation of a WhatsApp file (or another channel), saved the way an import saves it. */
async function conversation(lines: Line[], extra: { channel?: string; guideId?: string } = {}) {
  const { importId } = await uploadForTest('vector.zip', new Blob(['PK'], { type: 'application/zip' }), STAFF)
  fx.imports.push(importId)
  const saved = await saveConversation({
    importId, conversationId: null, channel: extra.channel ?? 'whatsapp', matchKey: `vector-${importId}`, title: `Chat ${word}`,
    isGroup: false, participants: [], guideId: extra.guideId ?? null, inquiryId: null, matchedBy: extra.guideId == null ? null : 'name',
    inFile: lines.length, messages: rows(lines), document: null, known: [],
  })
  if (saved.conversationId == null) throw new Error('not saved')
  return { importId, id: saved.conversationId }
}
async function addMessage(c: { importId: string; id: string }, line: Line, position: number) {
  await saveConversation({
    importId: c.importId, conversationId: c.id, channel: 'whatsapp', matchKey: `vector-${c.importId}`, title: `Chat ${word}`,
    isGroup: false, participants: [], guideId: null, inquiryId: null, matchedBy: null, inFile: 1, messages: rows([line], position), document: null, known: [],
  })
}
const chunksOf = (id: string) => Number(sql(`select count(*) from public.archive_chunks where conversation_id = '${id}' and model = '${MODEL}'`))
const longChat = (n: number): Line[] => Array.from({ length: n }, (_, i) => [i, i % 2 ? 'Tymon' : 'Torvald', `${word} message ${i} `.repeat(25)])

describe('incremental indexing', () => {
  it('RED: a second run with nothing new makes 0 provider calls; one new message re-embeds only the last chunk', async () => {
    const chat = await conversation(longChat(30))
    const first = await indexArchive({ embedder }, { only: [chat.id] })
    const stored = chunksOf(chat.id)
    expect([first.ok, embedder.calls, embedder.texts.length, stored]).toEqual([true, 1, stored, stored])
    expect(stored).toBeGreaterThan(2)

    const again = await indexArchive({ embedder }, { only: [chat.id] })
    expect([again, embedder.calls, chunksOf(chat.id)]).toEqual([{ ok: true, conversations: 0, chunks: 0, complete: true }, 1, stored])

    await addMessage(chat, [59, 'Torvald', 'one new message about the boat'], 30)
    const before = embedder.texts.length
    await indexArchive({ embedder }, { only: [chat.id] })
    const sent = embedder.texts.slice(before)
    expect([embedder.calls, sent.length]).toEqual([2, 1])
    expect(sent[0]).toContain('one new message about the boat')
    expect(chunksOf(chat.id)).toBeGreaterThanOrEqual(stored)
    expect(Number(sql(`select count(*) from public.archive_chunks where conversation_id = '${chat.id}' and model = '${MODEL}' and body like '%one new message about the boat%'`))).toBe(1)
  })

  it('the counter counts a conversation as indexed only once its chunks are saved', async () => {
    const guide = await fx.guide(`Guide ${word}`)
    const chat = await conversation([[0, 'Torvald', `${word} hello`]], { guideId: guide })
    expect(await readIndexView(MODEL, guide)).toMatchObject({ indexed: 0, total: 1 })
    await indexArchive({ embedder }, { only: [chat.id] })
    expect(await readIndexView(MODEL, guide)).toMatchObject({ indexed: 1, total: 1 })
    await addMessage(chat, [5, 'Tymon', 'new'], 1)
    expect(await readIndexView(MODEL, guide)).toMatchObject({ indexed: 0, total: 1 })
  })
})

describe('failure', () => {
  it('RED: a provider that throws leaves the run failed with a reason that quotes no message; a later run catches up', async () => {
    const chat = await conversation([[0, 'Torvald', `${word} secret text of the conversation`]])
    embedder.failWith = 'Voyage is unavailable (503)'
    expect(await indexArchive({ embedder }, { only: [chat.id] }))
      .toEqual({ ok: false, reason: 'Voyage is unavailable (503)', conversations: 0, chunks: 0 })
    expect(chunksOf(chat.id)).toBe(0)
    embedder.failWith = null
    expect((await indexArchive({ embedder }, { only: [chat.id] })).ok).toBe(true)
    expect(chunksOf(chat.id)).toBe(1)
  })

  it('a scoped run leaves the shared status of its model alone', async () => {
    const before = await readIndexStatus(MODEL)
    const chat = await conversation([[0, 'Torvald', `${word} x`]])
    embedder.failWith = 'Voyage is unavailable (503)'
    await indexArchive({ embedder }, { only: [chat.id] })
    expect(await readIndexStatus(MODEL)).toEqual(before)
  })
})

describe('skip and reassignment', () => {
  it('RED: skipping a conversation removes its chunks', async () => {
    const chat = await conversation([[0, 'Torvald', `${word} hello`]])
    await indexArchive({ embedder }, { only: [chat.id] })
    expect(chunksOf(chat.id)).toBe(1)
    await skipConversation(chat.id, STAFF)
    expect(chunksOf(chat.id)).toBe(0)
  })

  it('reassigning a conversation moves its chunks to the other person in the search, with no provider call', async () => {
    const [anna, bjorn] = [await fx.guide(`Anna ${word}`), await fx.guide(`Bjorn ${word}`)]
    const chat = await conversation([[0, 'Torvald', `${word} the season starts in May`]], { guideId: anna })
    await indexArchive({ embedder }, { only: [chat.id] })
    const calls = embedder.calls
    const find = (guideId: string) => searchChunks({
      embedding: bagOfWords(`${word} season`), model: MODEL, limit: 5, guideId, inquiryId: null, channel: null,
    }).then(hits => hits.map(h => h.conversationId))

    expect([await find(anna), await find(bjorn)]).toEqual([[chat.id], []])
    await assignConversation(chat.id, { kind: 'guide', id: bjorn }, STAFF)
    expect([await find(anna), await find(bjorn)]).toEqual([[], [chat.id]])
    expect(embedder.calls).toBe(calls)
  })
})

describe('search', () => {
  it('a question finds the chunk with links to its messages; person and channel filter it', async () => {
    const guide = await fx.guide(`Guide ${word}`)
    const price = await conversation([[0, 'Torvald', `${word} price for two people is 1100 NZD`], [1, 'Tymon', 'ok']], { guideId: guide })
    const other = await conversation([[0, 'Torvald', `${word} the river is clear today`]], { channel: 'instagram' })
    await indexArchive({ embedder }, { only: [price.id, other.id] })

    const [hit] = await searchArchive({ text: `${word} price two people`, guideId: guide }, { embedder })
    const messages = sql(`select string_agg(id::text, ',' order by occurred_at) from public.archive_messages where conversation_id = '${price.id}'`)
    expect([hit.conversationId, hit.guideId, hit.channel, hit.messageIds.join(','), hit.body]).toEqual([
      price.id, guide, 'whatsapp', messages, expect.stringContaining('1100 NZD'),
    ])
    expect((await searchArchive({ text: `${word} river`, channel: 'instagram' }, { embedder })).map(h => h.conversationId)).toContain(other.id)
    expect((await searchArchive({ text: `${word} river`, channel: 'instagram', guideId: guide }, { embedder }))).toEqual([])
  })

  it('RED: bad input is refused before any provider call', async () => {
    for (const input of [{ text: '' }, { text: 'x', guideId: 'not-a-uuid' }, { text: 'x', channel: 'sms' }, { text: 'x', limit: 500 }, { text: 'x', extra: 1 },
      { text: 'x', guideId: STAFF, inquiryId: STAFF }]) {
      await expect(searchArchive(input, { embedder })).rejects.toThrow()
    }
    expect(embedder.calls).toBe(0)
  })
})
