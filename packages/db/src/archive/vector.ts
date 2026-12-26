/**
 * The vector store of the conversation archive in the database (FA-A.14).
 *
 * SERVER-ONLY and guarded by the caller: requireStaff() first, or a server process of our own (FA-A.15,
 * FA-A.19). The tables and functions are closed to every browser role.
 */
import { COUNTED, PAGE, readAll } from '../read-all'
import { createServiceClient } from '../server'
import type { Json } from '../database.types'

class VectorStoreError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VectorStoreError'
  }
}

/** Only the code: an error of the database may quote a row. */
const storeError = (error: { code?: string; message: string }) => new VectorStoreError(`database error ${error.code ?? ''}`.trim())

/** Conversations whose chunks are missing or were cut from fewer messages, or under another model. */
export async function pendingConversations(model: string): Promise<string[]> {
  const { data, error } = await createServiceClient().rpc('archive_index_pending', { p_model: model, p_limit: 10_000 })
  if (error != null) throw storeError(error)
  return data.map(r => r.conversation_id)
}

export interface ConversationSource {
  id: string
  title: string
  channel: string
  messages: { id: string; author: string; occurredAt: string; position: number; subject: string | null; body: string; media: string[] }[]
  documents: { id: string; body: string; createdAt: string }[]
}

/** What the chunks of these conversations are cut from, messages in their order. A skipped one is absent. */
export async function readConversationSources(ids: string[]): Promise<ConversationSource[]> {
  if (ids.length === 0) return []
  const db = createServiceClient()
  const [conversations, messages, documents] = await Promise.all([
    db.from('archive_conversations').select('id, title, channel').in('id', ids),
    readAll(after => db.from('archive_messages').select('id, conversation_id, author, occurred_at, position, subject, body, media', COUNTED)
      .in('conversation_id', ids).gt('id', after).order('id').limit(PAGE), storeError),
    readAll(after => db.from('archive_documents').select('id, conversation_id, body, created_at', COUNTED)
      .in('conversation_id', ids).gt('id', after).order('id').limit(PAGE), storeError),
  ])
  if (conversations.error != null) throw storeError(conversations.error)
  return conversations.data.map(c => ({
    id: c.id, title: c.title, channel: c.channel,
    messages: messages.filter(m => m.conversation_id === c.id)
      .map(m => ({
        id: m.id, author: m.author, occurredAt: new Date(m.occurred_at).toISOString(), position: m.position,
        subject: m.subject, body: m.body, media: Array.isArray(m.media) ? m.media.filter((k): k is string => typeof k === 'string') : [],
      }))
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.position - b.position || a.id.localeCompare(b.id)),
    documents: documents.filter(d => d.conversation_id === c.id)
      .map(d => ({ id: d.id, body: d.body, createdAt: new Date(d.created_at).toISOString() }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
  }))
}

/** The hashes of the chunks stored for each conversation. */
export async function storedChunkHashes(ids: string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>(ids.map(id => [id, new Set()]))
  if (ids.length === 0) return out
  const db = createServiceClient()
  const rows = await readAll(after => db.from('archive_chunks').select('id, conversation_id, content_hash', COUNTED)
    .in('conversation_id', ids).gt('id', after).order('id').limit(PAGE), storeError)
  for (const r of rows) out.get(r.conversation_id)?.add(r.content_hash)
  return out
}

export interface NewChunk {
  document_id: string | null
  message_ids: string[]
  body: string
  content_hash: string
  embedding: number[]
  first_at: string | null
  last_at: string | null
}

/**
 * One transaction: chunks not in `keep` go, `chunks` come in, and the conversation counts as indexed
 * from `messages` and `documents`. Returns how many chunks were added; 0 when it was skipped meanwhile.
 */
export async function saveChunks(input: {
  conversationId: string; model: string; messages: number; documents: number; keep: string[]; chunks: NewChunk[]
}): Promise<number> {
  const { data, error } = await createServiceClient().rpc('archive_index_save', {
    p_conversation_id: input.conversationId, p_model: input.model, p_messages: input.messages, p_documents: input.documents,
    p_keep: input.keep, p_chunks: input.chunks as unknown as Json,
  })
  if (error != null) throw storeError(error)
  return data
}

/** "Conversations indexed: X/Y" — all of them, or one guide's. */
export async function indexCounts(model: string, guideId: string | null): Promise<{ indexed: number; total: number }> {
  const { data, error } = await createServiceClient()
    .rpc('archive_index_counts', { p_model: model, ...nullable({ p_guide_id: guideId }) }).single()
  if (error != null) throw storeError(error)
  return { indexed: data.indexed, total: data.total }
}

export interface IndexStatus { lastError: string | null; failedAt: string | null; succeededAt: string | null }

export async function readIndexStatus(model: string): Promise<IndexStatus> {
  const { data, error } = await createServiceClient().from('archive_index_status')
    .select('last_error, failed_at, succeeded_at').eq('model', model).maybeSingle()
  if (error != null) throw storeError(error)
  return { lastError: data?.last_error ?? null, failedAt: data?.failed_at ?? null, succeededAt: data?.succeeded_at ?? null }
}

/** A failure stays until a run succeeds. `reason` is a short text with no archive content in it. */
export async function noteIndexRun(model: string, failure: string | null): Promise<void> {
  const now = new Date().toISOString()
  const { error } = await createServiceClient().from('archive_index_status')
    .upsert(failure == null
      ? { model, last_error: null, failed_at: null, succeeded_at: now }
      : { model, last_error: failure.slice(0, 300), failed_at: now }, { onConflict: 'model' })
  if (error != null) throw storeError(error)
}

export interface ChunkHit {
  chunkId: string
  conversationId: string
  channel: string
  title: string
  guideId: string | null
  inquiryId: string | null
  documentId: string | null
  messageIds: string[]
  firstAt: string | null
  lastAt: string | null
  body: string
  similarity: number
}

/** The chunks nearest to a vector, filtered by the conversation's person and channel at this moment. */
export async function searchChunks(input: {
  embedding: number[]; model: string; limit: number; guideId: string | null; inquiryId: string | null; channel: string | null
}): Promise<ChunkHit[]> {
  const { data, error } = await createServiceClient().rpc('archive_search', {
    p_embedding: JSON.stringify(input.embedding), p_model: input.model, p_limit: input.limit,
    ...nullable({ p_guide_id: input.guideId, p_inquiry_id: input.inquiryId, p_channel: input.channel }),
  })
  if (error != null) throw storeError(error)
  return data.map(r => ({
    chunkId: r.chunk_id, conversationId: r.conversation_id, channel: r.channel, title: r.title, guideId: r.guide_id,
    inquiryId: r.inquiry_id, documentId: r.document_id, messageIds: r.message_ids, firstAt: r.first_at, lastAt: r.last_at,
    body: r.body, similarity: r.similarity,
  }))
}

/** The generated types do not know that these arguments may be NULL; left out, the function would not be found. */
const nullable = <K extends string>(args: Record<K, string | null>) => args as Record<K, string>
