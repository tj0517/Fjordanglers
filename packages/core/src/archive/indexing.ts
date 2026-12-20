/**
 * Indexing the conversation archive for search by meaning (FA-A.14). SERVER-ONLY.
 *
 * Incremental: only conversations whose messages changed are read, and of their chunks only those whose
 * text is new go to the provider. A run with nothing new makes no provider call. Runs after every import
 * and from "Index now"; the caller has checked who is asking.
 *
 * A provider failure never escapes: it is stored (a short reason, no archive text) and shown under the
 * counter until a run succeeds. What was saved before the failure stays saved.
 */
import {
  indexCounts, noteIndexRun, pendingConversations, readConversationSources, readIndexStatus, saveChunks, storedChunkHashes,
  type IndexStatus, type NewChunk,
} from '@fa/db/archive/vector'
import { chunkConversation, chunkHash } from './chunk'
import { EmbedderError, type Embedder } from './embedder'

export interface ArchiveIndexDeps {
  embedder: Embedder
}

/** Conversations read and embedded together: one provider round for their new chunks. */
const GROUP = 50
/** Under the 300 s of the page that runs it; what is left goes in the next run. */
const BUDGET_MS = 240_000

export type IndexRun =
  | { ok: true; conversations: number; chunks: number; complete: boolean }
  | { ok: false; reason: string; conversations: number; chunks: number }

/**
 * `only`: these conversations and nothing else, and the shared status is left alone — for a caller that
 * indexes one conversation (tests, FA-A.15). Without it: everything pending, and the status is written.
 */
export async function indexArchive(deps: ArchiveIndexDeps, options: { only?: string[]; budgetMs?: number } = {}): Promise<IndexRun> {
  const { embedder } = deps
  const started = Date.now()
  const budget = options.budgetMs ?? BUDGET_MS
  let conversations = 0
  let chunks = 0
  try {
    const pending = await pendingConversations(embedder.model)
    const todo = options.only == null ? pending : pending.filter(id => options.only?.includes(id))
    for (let at = 0; at < todo.length; at += GROUP) {
      if (Date.now() - started > budget) {
        if (options.only == null) await noteIndexRun(embedder.model, null)
        return { ok: true, conversations, chunks, complete: false }
      }
      const done = await indexGroup(embedder, todo.slice(at, at + GROUP))
      conversations += done.conversations
      chunks += done.chunks
    }
    if (options.only == null) await noteIndexRun(embedder.model, null)
    return { ok: true, conversations, chunks, complete: true }
  } catch (error) {
    const reason = error instanceof EmbedderError ? error.reason : 'Indexing stopped: the database did not answer'
    // Only a kind: the error of a database call may quote a row.
    console.error('[archive] indexing failed:', error instanceof Error ? error.name : 'error', error instanceof EmbedderError ? error.reason : '')
    if (options.only == null) await noteIndexRun(embedder.model, reason).catch(() => undefined)
    return { ok: false, reason, conversations, chunks }
  }
}

async function indexGroup(embedder: Embedder, ids: string[]): Promise<{ conversations: number; chunks: number }> {
  const [sources, stored] = await Promise.all([readConversationSources(ids), storedChunkHashes(ids)])
  const plans = sources.map((source) => {
    const cut = chunkConversation(source).map(chunk => ({ chunk, hash: chunkHash(chunk, embedder.model) }))
    const have = stored.get(source.id) ?? new Set<string>()
    // One chunk per hash, even if a window repeats itself word for word.
    const fresh = [...new Map(cut.filter(c => !have.has(c.hash)).map(c => [c.hash, c])).values()]
    return { source, keep: cut.map(c => c.hash), fresh }
  })

  const texts = plans.flatMap(p => p.fresh.map(c => c.chunk.body))
  const vectors = texts.length === 0 ? [] : await embedder.embed(texts, 'document')
  let next = 0
  let added = 0
  for (const plan of plans) {
    const chunks: NewChunk[] = plan.fresh.map(({ chunk, hash }) => ({
      document_id: chunk.documentId, message_ids: chunk.messageIds, body: chunk.body, content_hash: hash,
      embedding: vectors[next++], first_at: chunk.firstAt, last_at: chunk.lastAt,
    }))
    added += await saveChunks({
      conversationId: plan.source.id, model: embedder.model, keep: plan.keep, chunks,
      messages: plan.source.messages.length, documents: plan.source.documents.length,
    })
  }
  return { conversations: plans.length, chunks: added }
}

export interface IndexView extends IndexStatus { indexed: number; total: number }

/** The counter and the last failure, for the Import page (all) or a guide card (`guideId`). */
export async function readIndexView(model: string, guideId: string | null = null): Promise<IndexView> {
  const [counts, status] = await Promise.all([indexCounts(model, guideId), readIndexStatus(model)])
  return { ...counts, ...status }
}
