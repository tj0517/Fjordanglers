/**
 * Search of the conversation archive by meaning (FA-A.14): a question → the nearest chunks, each with
 * the archive messages it covers. SERVER-ONLY, with no screen of its own: FA-A.15 and the bot (FA-A.19)
 * call it. The caller has checked who is asking; the input is checked here.
 */
import { z } from 'zod'
import { searchChunks, type ChunkHit } from '@fa/db/archive/vector'
import type { ArchiveIndexDeps } from './indexing'

const CHANNELS = ['whatsapp', 'instagram', 'messenger', 'email', 'imessage', 'profile'] as const

const ArchiveSearchInput = z.object({
  text: z.string().trim().min(1).max(2000),
  /** One person at most: a guide, or a client named by their inquiry. */
  guideId: z.uuid().optional(),
  inquiryId: z.uuid().optional(),
  channel: z.enum(CHANNELS).optional(),
  limit: z.number().int().min(1).max(50).default(10),
}).strict().refine(i => i.guideId == null || i.inquiryId == null, { message: 'a guide or a client, not both' })

/** Throws a ZodError on bad input and an EmbedderError when the provider fails. */
export async function searchArchive(input: unknown, deps: ArchiveIndexDeps): Promise<ChunkHit[]> {
  const query = ArchiveSearchInput.parse(input)
  const [vector] = await deps.embedder.embed([query.text], 'query')
  return searchChunks({
    embedding: vector, model: deps.embedder.model, limit: query.limit,
    guideId: query.guideId ?? null, inquiryId: query.inquiryId ?? null, channel: query.channel ?? null,
  })
}
