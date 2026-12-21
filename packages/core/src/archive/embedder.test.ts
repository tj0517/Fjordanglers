/** The Voyage client's answer to 429 (FA-A.15): wait, ask again, and give up with the 429 after three waits. */
import { describe, expect, it } from 'vitest'
import { EMBEDDING_DIMENSIONS, voyageEmbedder } from './embedder'

const vectors = (n: number) => Response.json({ data: Array.from({ length: n }, (_, index) => ({ index, embedding: new Array(EMBEDDING_DIMENSIONS).fill(0.5) })) })

function client(answers: (() => Response)[]) {
  const seen = { calls: 0, waits: [] as number[] }
  const fetcher: typeof fetch = async () => answers[Math.min(seen.calls++, answers.length - 1)]()
  return { embedder: voyageEmbedder({ apiKey: 'test-key' }, fetcher, async ms => { seen.waits.push(ms) }), seen }
}
const limited = (headers?: HeadersInit) => () => new Response('{}', { status: 429, headers })

describe('voyageEmbedder and 429', () => {
  it('429 twice, then vectors → the vectors, after two waits of 20 s', async () => {
    const { embedder, seen } = client([limited(), limited(), () => vectors(2)])
    expect(await embedder.embed(['a', 'b'], 'query')).toHaveLength(2)
    expect(seen).toEqual({ calls: 3, waits: [20_000, 20_000] })
  })

  it('always 429 → the 429 reason, after three waits and four calls', async () => {
    const { embedder, seen } = client([limited()])
    await expect(embedder.embed(['a'], 'query')).rejects.toMatchObject({ name: 'EmbedderError', reason: 'Voyage rate limit or quota reached (429)' })
    expect(seen).toEqual({ calls: 4, waits: [20_000, 20_000, 20_000] })
  })

  it('Retry-After is used, never more than 30 s', async () => {
    const { embedder, seen } = client([limited({ 'retry-after': '7' }), limited({ 'retry-after': '600' }), () => vectors(1)])
    await embedder.embed(['a'], 'query')
    expect(seen.waits).toEqual([7_000, 30_000])
  })

  it('another error is not retried', async () => {
    const { embedder, seen } = client([() => new Response('{}', { status: 401 })])
    await expect(embedder.embed(['a'], 'query')).rejects.toMatchObject({ reason: 'Voyage refused the API key (401)' })
    expect(seen).toEqual({ calls: 1, waits: [] })
  })
})
