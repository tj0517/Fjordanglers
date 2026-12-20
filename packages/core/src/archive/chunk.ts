/**
 * Cutting an archived conversation into chunks for the vector store (FA-A.14). Pure: no database.
 *
 * A chunk is a window of consecutive messages of one conversation, each with its author and date, so a
 * question finds the exchange and not a lone "ok". Windows are packed from the first message on and
 * never re-balanced, so a message added at the end changes only the last window (or opens a new one):
 * an import re-embeds the tail of a conversation, not all of it. The next window repeats the last
 * message of the one before when it is short, so a question and its answer are not torn apart.
 */
import { createHash } from 'node:crypto'

/** Part of every hash: a change in how chunks are cut re-indexes the archive by itself. */
const CHUNKER_VERSION = 1
/** About 600 tokens: long enough for an exchange, short enough for one subject per vector. */
export const CHUNK_CHARS = 3000
/** A message longer than this is cut into parts of its own. */
const PART_CHARS = 2400
/** Only a message this short is repeated at the start of the next window. */
const OVERLAP_CHARS = 1000

export interface ChunkSource {
  title: string
  channel: string
  messages: { id: string; author: string; occurredAt: string; subject: string | null; body: string; media: string[] }[]
  documents: { id: string; body: string; createdAt: string }[]
}

export interface Chunk {
  documentId: string | null
  messageIds: string[]
  body: string
  firstAt: string | null
  lastAt: string | null
}

const CHANNELS: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger', email: 'E-mail', imessage: 'iMessage', profile: 'Guide profile',
}

/** "2026-09-07 08:15 UTC": one form for every channel and language. */
const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`

/** Cuts at a paragraph, else a line, else a space, never past `size`. */
export function splitText(text: string, size: number): string[] {
  const parts: string[] = []
  let rest = text.trim()
  while (rest.length > size) {
    const window = rest.slice(0, size)
    const cut = [window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf(' ')].find(i => i > size / 2) ?? size
    parts.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest !== '' || parts.length === 0) parts.push(rest)
  return parts
}

interface Unit { messageId: string; at: string; text: string }

function units(message: ChunkSource['messages'][number]): Unit[] {
  const media = message.media.map(kind => `[${kind}]`).join(' ')
  const text = [message.subject == null || message.subject.trim() === '' ? '' : `Subject: ${message.subject.trim()}`, message.body.trim(), media]
    .filter(t => t !== '').join('\n') || '(no text)'
  const parts = splitText(text, PART_CHARS)
  return parts.map((part, i) => ({
    messageId: message.id,
    at: message.occurredAt,
    text: `[${when(message.occurredAt)}] ${message.author.trim() || 'Unknown'}${parts.length > 1 ? ` (part ${i + 1}/${parts.length})` : ''}:\n${part}`,
  }))
}

const header = (source: ChunkSource) => `${CHANNELS[source.channel] ?? source.channel} conversation: ${source.title.trim()}`

export function chunkConversation(source: ChunkSource): Chunk[] {
  const head = header(source)
  const all = source.messages.flatMap(units)
  const chunks: Chunk[] = []
  let start = 0
  while (start < all.length) {
    let end = start
    let size = head.length + all[start].text.length
    while (end + 1 < all.length && size + 2 + all[end + 1].text.length <= CHUNK_CHARS) {
      end += 1
      size += 2 + all[end].text.length
    }
    const window = all.slice(start, end + 1)
    chunks.push({
      documentId: null,
      messageIds: [...new Set(window.map(u => u.messageId))],
      body: [head, ...window.map(u => u.text)].join('\n\n'),
      firstAt: window[0].at,
      lastAt: window[window.length - 1].at,
    })
    if (end === all.length - 1) break
    // Repeat the last unit only when the window had more than one, so the loop always moves on.
    start = end > start && all[end].text.length <= OVERLAP_CHARS ? end : end + 1
  }

  for (const document of source.documents) {
    const parts = splitText(document.body, CHUNK_CHARS - 200)
    parts.forEach((part, i) => chunks.push({
      documentId: document.id,
      messageIds: [],
      body: `Guide profile: ${source.title.trim()}${parts.length > 1 ? ` (part ${i + 1}/${parts.length})` : ''}\n\n${part}`,
      firstAt: document.createdAt,
      lastAt: document.createdAt,
    }))
  }
  return chunks
}

/** The same text of the same messages under the same model is the same chunk, and is never sent twice. */
export function chunkHash(chunk: Chunk, model: string): string {
  return createHash('sha256')
    .update([model, CHUNKER_VERSION, chunk.documentId ?? '', chunk.messageIds.join(','), chunk.body].join('\n'))
    .digest('hex')
}
