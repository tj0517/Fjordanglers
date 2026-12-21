/**
 * Text → vector, behind one interface, so the provider can be swapped (FA-A.14). SERVER-ONLY.
 *
 * The package reads no environment variable: the app passes the key (docs/01-architecture.md §2a).
 * A model is code, not a setting: changing it means indexing the whole archive again, which the
 * indexer does by itself, as every chunk's hash names the model.
 */

/** The size of `archive_chunks.embedding`; a provider must answer with exactly this many numbers. */
export const EMBEDDING_DIMENSIONS = 1024

export interface Embedder {
  /** Stored with every chunk and part of its hash. */
  readonly model: string
  /** One vector per text, in input order. `document` for stored chunks, `query` for a question. */
  embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]>
}

/**
 * A failure whose `reason` may be stored and shown in the panel: it never quotes the archive's text,
 * only what went wrong (a status, a missing key).
 */
export class EmbedderError extends Error {
  constructor(readonly reason: string) {
    super(reason)
    this.name = 'EmbedderError'
  }
}

export interface VoyageConfig {
  /** VOYAGE_API_KEY. Without one every call throws an EmbedderError. */
  apiKey: string | undefined
}

const VOYAGE_URL = 'https://api.voyageai.com/v1/embeddings'
/** Voyage's general-purpose model (tj, 2026-12-20): multilingual, 200 M free tokens per account. */
export const VOYAGE_MODEL = 'voyage-4'
/** Voyage takes up to 1000 texts and 320K tokens per request for voyage-4; we stay far below both. */
const MAX_TEXTS = 128
const MAX_CHARS = 300_000
const TIMEOUT_MS = 60_000
/**
 * A 429 is waited out and asked again (FA-A.15: a key on Voyage's lowest limit answers 429 after a few
 * calls a minute, and frees a slot about every 20 s). The answer's `Retry-After` if it gives one, else
 * 20 s; never more than 30 s at once, three waits at most (≤ 90 s, inside the 300 s of the page that
 * runs it). After the last wait the 429 is the error, as before.
 */
const RATE_LIMIT_WAITS_MS = [20_000, 20_000, 20_000]
const MAX_WAIT_MS = 30_000

function waitFor(response: Response, attempt: number): number {
  const seconds = Number(response.headers.get('retry-after'))
  const wait = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : RATE_LIMIT_WAITS_MS[attempt]
  return Math.min(wait, MAX_WAIT_MS)
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/** `data[].embedding` in input order, or null when the answer is not what the API documents. */
function readVectors(value: unknown): number[][] | null {
  const data = (value as { data?: unknown } | null)?.data
  if (!Array.isArray(data)) return null
  const rows = [...(data as { index?: unknown; embedding?: unknown }[])].sort((a, b) => Number(a.index) - Number(b.index))
  const vectors = rows.map(r => r.embedding)
  return vectors.every(v => Array.isArray(v) && v.length === EMBEDDING_DIMENSIONS && v.every(n => typeof n === 'number'))
    ? vectors as number[][]
    : null
}

function statusReason(status: number): string {
  if (status === 401 || status === 403) return `Voyage refused the API key (${status})`
  if (status === 429) return 'Voyage rate limit or quota reached (429)'
  if (status >= 500) return `Voyage is unavailable (${status})`
  return `Voyage rejected the request (${status})`
}

/** Packs texts into requests under both limits; a text never splits. */
function batches(texts: string[]): string[][] {
  const out: string[][] = []
  let current: string[] = []
  let chars = 0
  for (const text of texts) {
    if (current.length > 0 && (current.length === MAX_TEXTS || chars + text.length > MAX_CHARS)) {
      out.push(current)
      current = []
      chars = 0
    }
    current.push(text)
    chars += text.length
  }
  if (current.length > 0) out.push(current)
  return out
}

export function voyageEmbedder(config: VoyageConfig, fetcher: typeof fetch = fetch, wait: (ms: number) => Promise<void> = sleep): Embedder {
  async function request(input: string[], kind: 'document' | 'query'): Promise<number[][]> {
    const apiKey = config.apiKey?.trim()
    if (apiKey == null || apiKey === '') throw new EmbedderError('VOYAGE_API_KEY is not set')
    const call = async (): Promise<Response> => {
      try {
        return await fetcher(VOYAGE_URL, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          // truncation off: a chunk is far below the model's context; if one were not, an error beats a silent cut.
          body: JSON.stringify({ input, model: VOYAGE_MODEL, input_type: kind, output_dimension: EMBEDDING_DIMENSIONS, truncation: false }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
      } catch {
        throw new EmbedderError('Voyage could not be reached')
      }
    }
    let response = await call()
    for (let attempt = 0; response.status === 429 && attempt < RATE_LIMIT_WAITS_MS.length; attempt++) {
      await wait(waitFor(response, attempt))
      response = await call()
    }
    if (!response.ok) throw new EmbedderError(statusReason(response.status))
    const vectors = readVectors(await response.json().catch(() => null))
    if (vectors == null || vectors.length !== input.length) throw new EmbedderError('Voyage sent an answer the panel cannot read')
    return vectors
  }

  return {
    model: VOYAGE_MODEL,
    async embed(texts, kind) {
      const out: number[][] = []
      for (const part of batches(texts)) out.push(...await request(part, kind))
      return out
    },
  }
}
