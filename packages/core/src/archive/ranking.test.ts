/**
 * Search ranking on the FA-A.13 samples with real Voyage vectors (FA-A.14), deterministic in CI.
 *
 * The vectors were made once by the real provider and are committed in `__samples__/ranking-vectors.json`,
 * keyed by the hash of each text; CI has no key and makes no provider call. To make them again (after
 * a change to the samples, the chunker or the model), with the key in the environment only:
 *
 *   ARCHIVE_RANKING_RECORD=1 VOYAGE_API_KEY=… pnpm --filter @fa/core exec vitest run src/archive/ranking.test.ts
 *
 * Only these invented samples and the questions below are sent.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createArchiveFixtures, uploadForTest } from '@fa/db/testing/archive'
import { EmbedderError, VOYAGE_MODEL, voyageEmbedder, type Embedder } from './embedder'
import { importArchiveFile } from './import'
import { indexArchive } from './indexing'
import { packExport } from './pack'
import { searchArchive } from './search'
import { fakeEmbedder } from './testing-embedder'

vi.mock('@fa/db/archive/store', async (original) => {
  const { storeForTests } = await import('@fa/db/testing/archive-storage')
  return storeForTests(await original<typeof import('@fa/db/archive/store')>())
})

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const FIXTURE = resolve(__dirname, '__samples__', 'ranking-vectors.json')
const RECORD = process.env.ARCHIVE_RANKING_RECORD === '1'
const sample = (name: string) => new Uint8Array(readFileSync(resolve(__dirname, '__samples__', name)))
const key = (kind: string, text: string) => createHash('sha256').update(`${kind}\n${text}`).digest('hex')

interface Fixture { model: string; vectors: Record<string, number[]> }

/** Answers from the file; a text it does not hold means the file is out of date. */
function fixtureEmbedder(fixture: Fixture): Embedder {
  return {
    // Its own name: these chunks never mix with what other runs index.
    model: `${fixture.model} (ranking fixture)`,
    async embed(texts, kind) {
      return texts.map((text) => {
        const vector = fixture.vectors[key(kind, text)]
        if (vector == null) throw new EmbedderError(`no fixture vector for a ${kind}: run this file with ARCHIVE_RANKING_RECORD=1 (see its header)`)
        return vector
      })
    },
  }
}

/** The real provider, keeping every answer for the file. */
function recordingEmbedder(recorded: Fixture): Embedder {
  const real = voyageEmbedder({ apiKey: process.env.VOYAGE_API_KEY })
  return {
    model: `${real.model} (ranking fixture)`,
    async embed(texts, kind) {
      const vectors = await real.embed(texts, kind)
      texts.forEach((text, i) => { recorded.vectors[key(kind, text)] = vectors[i].map(v => Number(v.toFixed(6))) })
      return vectors
    },
  }
}

const recorded: Fixture = { model: VOYAGE_MODEL, vectors: {} }
const fixture: Fixture | null = existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture : null
const embedder = RECORD ? recordingEmbedder(recorded) : fixture == null ? null : fixtureEmbedder(fixture)
const fx = createArchiveFixtures()
const conversations: string[] = []

/** Every FA-A.13 sample but iMessage (which needs a database built by Python), as the Import page sends it. */
const FILES: [string, Uint8Array][] = [
  ['WhatsApp Chat with Torvald Quillfeather (1).txt', sample('whatsapp-android-en.txt')],
  ['WhatsApp Chat - Łukasz Żółw.zip', zipSync({ '_chat.txt': sample('whatsapp-ios-pl.txt') })],
  ['Czat WhatsApp z Wyprawa Islandia.txt', sample('whatsapp-group.txt')],
  ['export.zip', zipSync({ 'your_instagram_activity/messages/inbox/lucjadab_17800000000000001/message_1.json': sample('instagram-thread.json') })],
  ['facebook-jonas.json', sample('messenger-thread.json')],
  ['All mail.mbox', sample('mailbox.mbox')],
  ['zoho.zip', zipSync({ 'Inbox/Guides/1.eml': sample('mail-latin2.eml'), 'Inbox/2.eml': strToU8('not a mail') })],
  ['torvald-quillfeather.md', sample('torvald-quillfeather.md')],
]

beforeAll(async () => {
  if (embedder == null) return
  // The import indexes under a fake of its own; the samples are then indexed alone, under the fixture's name.
  for (const [name, bytes] of FILES) {
    const { importId } = await uploadForTest(name, await packExport(new File([new Uint8Array(bytes)], name)), STAFF)
    fx.imports.push(importId)
    const result = await importArchiveFile({ importId, actorId: STAFF }, { embedder: fakeEmbedder('fake-ranking-import') })
    if (!result.ok) throw new Error(`${name}: ${result.code}`)
    conversations.push(...(await fx.conversationsOf(importId)).map(c => c.id))
  }
  const run = await indexArchive({ embedder }, { only: conversations })
  if (!run.ok) throw new Error(run.reason)
}, 120_000)

afterAll(() => {
  fx.remove()
  if (RECORD && Object.keys(recorded.vectors).length > 0) writeFileSync(FIXTURE, `${JSON.stringify(recorded)}\n`)
})

const top3 = async (text: string) => (await searchArchive({ text, limit: 3 }, { embedder: embedder as Embedder })).map(h => h.body)

it.skipIf(embedder == null)('a price question finds a chunk with the price in the first 3 results, in English and in Polish', async () => {
  expect(await top3('What price did Torvald quote for two people?')).toContainEqual(expect.stringContaining('1100 NZD'))
  expect(await top3('Ile kosztuje wyprawa dla dwóch osób?')).toContainEqual(expect.stringContaining('1100 NZD'))
})

it.skipIf(embedder == null)('a season question finds the message about the season', async () => {
  expect(await top3('When does the fishing season start?')).toContainEqual(expect.stringContaining('Sezon zaczyna się w maju'))
})

it('RED: the committed vectors are there, so CI never skips the ranking', () => {
  expect(RECORD || fixture != null).toBe(true)
})
