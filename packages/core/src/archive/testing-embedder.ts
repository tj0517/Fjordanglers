/**
 * A provider for tests (FA-A.14): no network, counts every call and every text. Its vectors are a bag
 * of words hashed into the real size, so texts that share words are near each other. `failWith` makes
 * every call throw what the real provider throws when it is down.
 */
import { createHash } from 'node:crypto'
import { EMBEDDING_DIMENSIONS, EmbedderError, type Embedder } from './embedder'

export interface FakeEmbedder extends Embedder {
  calls: number
  texts: string[]
  failWith: string | null
}

export function bagOfWords(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0)
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    vector[createHash('sha256').update(word).digest().readUInt32BE(0) % EMBEDDING_DIMENSIONS] += 1
  }
  const length = Math.hypot(...vector)
  return length === 0 ? vector.map((_, i) => (i === 0 ? 1 : 0)) : vector.map(v => v / length)
}

export function fakeEmbedder(model = 'fake-embedder'): FakeEmbedder {
  const fake: FakeEmbedder = {
    model, calls: 0, texts: [], failWith: null,
    async embed(texts) {
      fake.calls += 1
      if (fake.failWith != null) throw new EmbedderError(fake.failWith)
      fake.texts.push(...texts)
      return texts.map(bagOfWords)
    },
  }
  return fake
}
