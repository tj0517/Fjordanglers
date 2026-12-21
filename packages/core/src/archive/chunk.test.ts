/** Cutting conversations into chunks (FA-A.14). No database. */
import { describe, expect, it } from 'vitest'
import { CHUNK_CHARS, chunkConversation, chunkHash, splitText, type ChunkSource } from './chunk'

const message = (i: number, body: string, author = i % 2 === 0 ? 'Torvald' : 'Tymon') => ({
  id: `m${i}`, author, occurredAt: new Date(Date.UTC(2026, 8, 7, 8, i)).toISOString(), subject: null, body, media: [],
})
const source = (messages: ChunkSource['messages'], documents: ChunkSource['documents'] = []): ChunkSource =>
  ({ title: 'Torvald Quillfeather', channel: 'whatsapp', messages, documents })

describe('windows of messages', () => {
  it('a short conversation is one chunk with the channel, the name, and every author and date', () => {
    const [chunk, ...rest] = chunkConversation(source([message(0, 'Price for two: 1100 NZD'), { ...message(1, 'ok'), media: ['photo'] }]))
    expect(rest).toEqual([])
    expect(chunk.body).toBe([
      'WhatsApp conversation: Torvald Quillfeather',
      '[2026-09-07 08:00 UTC] Torvald:\nPrice for two: 1100 NZD',
      '[2026-09-07 08:01 UTC] Tymon:\nok\n[photo]',
    ].join('\n\n'))
    expect([chunk.messageIds, chunk.firstAt, chunk.lastAt, chunk.documentId])
      .toEqual([['m0', 'm1'], '2026-09-07T08:00:00.000Z', '2026-09-07T08:01:00.000Z', null])
  })

  it('a long conversation becomes windows under the size, each repeating the short last message of the one before', () => {
    const messages = Array.from({ length: 40 }, (_, i) => message(i, `message ${i} `.repeat(30)))
    const chunks = chunkConversation(source(messages))
    expect(chunks.length).toBeGreaterThan(3)
    for (const c of chunks) expect(c.body.length).toBeLessThanOrEqual(CHUNK_CHARS)
    for (let i = 1; i < chunks.length; i++) expect(chunks[i].messageIds[0]).toBe(chunks[i - 1].messageIds.at(-1))
    expect(new Set(chunks.flatMap(c => c.messageIds)).size).toBe(40)
  })

  it('a message added at the end changes only the last window', () => {
    const messages = Array.from({ length: 40 }, (_, i) => message(i, `message ${i} `.repeat(30)))
    const before = chunkConversation(source(messages)).map(c => chunkHash(c, 'm'))
    const after = chunkConversation(source([...messages, message(40, 'one more')])).map(c => chunkHash(c, 'm'))
    expect(after.slice(0, -1)).toEqual(before.slice(0, -1))
    expect(after.at(-1)).not.toBe(before.at(-1))
  })

  it('a message longer than a window is cut into numbered parts at paragraphs or spaces', () => {
    const long = Array.from({ length: 30 }, (_, i) => `Paragraph ${i}: ${'word '.repeat(40)}`).join('\n\n')
    const chunks = chunkConversation(source([message(0, long)]))
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks[0].body).toContain('Torvald (part 1/')
    expect(chunks.every(c => c.messageIds.join() === 'm0')).toBe(true)
    expect(splitText('a b c d e f', 4)).toEqual(['a b', 'c d', 'e f'])
  })

  it('a profile document is chunked too, with its id and no messages', () => {
    const chunks = chunkConversation({ ...source([]), channel: 'profile', documents: [{ id: 'd1', body: '# Torvald\nSeason: May–Sept', createdAt: '2026-09-07T08:00:00.000Z' }] })
    expect(chunks).toEqual([{
      documentId: 'd1', messageIds: [], body: 'Guide profile: Torvald Quillfeather\n\n# Torvald\nSeason: May–Sept',
      firstAt: '2026-09-07T08:00:00.000Z', lastAt: '2026-09-07T08:00:00.000Z',
    }])
  })
})

describe('hash', () => {
  it('names the model, so another model re-indexes; the same text of the same messages is the same chunk', () => {
    const [chunk] = chunkConversation(source([message(0, 'hello')]))
    expect(chunkHash(chunk, 'voyage-4')).toBe(chunkHash({ ...chunk }, 'voyage-4'))
    expect(chunkHash(chunk, 'voyage-4')).not.toBe(chunkHash(chunk, 'voyage-4-lite'))
    expect(chunkHash(chunk, 'voyage-4')).toMatch(/^[0-9a-f]{64}$/)
  })
})
