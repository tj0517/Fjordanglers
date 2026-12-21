/**
 * FA-A.15 — a run against the real local database with a fake model and a fake embedder: what is
 * proposed, what is dropped, and what the FA-A.10 rules keep as it was. Invented people and texts only.
 * The embedder's model name is this file's own, so other test files never see these chunks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveConversation } from '@fa/db/archive/store'
import { readGuideConversation } from '@fa/db/archive/guide-messages'
import { confirmGuideField, readGuideFields, rejectGuideField } from '@fa/db/guides/fields'
import { readPriceList, rejectPriceEntry } from '@fa/db/guides/price-list'
import { createServiceClient } from '@fa/db/server'
import { createArchiveFixtures, uploadForTest } from '@fa/db/testing/archive'
import { GUIDE_FACTS_MODEL, type GuideFactTask, type GuideFactsReply } from '../ai/read-guide-facts'
import { indexArchive } from '../archive/indexing'
import { voyageEmbedder } from '../archive/embedder'
import { bagOfWords, fakeEmbedder } from '../archive/testing-embedder'
import { extractGuideFacts, quoteStandsIn, type ExtractionDeps } from './extract-facts'

vi.mock('@fa/db/archive/store', async (original) => {
  const { storeForTests } = await import('@fa/db/testing/archive-storage')
  return storeForTests(await original<typeof import('@fa/db/archive/store')>())
})

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const MODEL = 'fake-guide-facts-test'
const USAGE = { inputTokens: 1000, outputTokens: 200 }

let fx: ReturnType<typeof createArchiveFixtures>
let tag = ''
beforeEach(() => {
  fx = createArchiveFixtures()
  tag = Math.random().toString(36).slice(2, 10)
})
afterEach(() => { fx.remove() })

/** A guide with one WhatsApp conversation, indexed; returns the guide and its message ids in order. */
async function guideWithChat(lines: string[]) {
  const guideId = await fx.guide(`Jon Seed ${tag}`)
  const { importId } = await uploadForTest('facts.zip', new Blob(['PK'], { type: 'application/zip' }), STAFF)
  fx.imports.push(importId)
  const saved = await saveConversation({
    importId, conversationId: null, channel: 'whatsapp', matchKey: `facts-${tag}-${guideId}`, title: `Jon Seed ${tag}`,
    isGroup: false, participants: [], guideId, inquiryId: null, matchedBy: 'name', inFile: lines.length, document: null, known: [],
    messages: lines.map((body, i) => ({
      author: i % 2 ? 'FA' : 'Jon', direction: null, occurred_at: new Date(Date.UTC(2026, 8, 7, 18, i)).toISOString(), position: i,
      subject: null, body, media: [], external_id: null, dedup_key: `${tag}-${guideId}-${i}`,
    })),
  })
  if (saved.conversationId == null) throw new Error('not saved')
  const { data } = await createServiceClient().from('archive_messages').select('id, body').eq('conversation_id', saved.conversationId).order('position')
  return { guideId, conversationId: saved.conversationId, messageIds: (data ?? []).map(m => m.id) }
}

/** A model that answers `answers[task]` (nothing for other tasks) and counts its calls. */
function fakeModel(answers: Partial<Record<GuideFactTask, unknown[]>>) {
  const calls: { task: GuideFactTask; messageIds: string[] }[] = []
  const ask = async (request: { task: GuideFactTask; messageIds: string[] }): Promise<GuideFactsReply> => {
    calls.push(request)
    return { answer: { items: answers[request.task] ?? [] }, usage: USAGE, model: GUIDE_FACTS_MODEL }
  }
  return { calls, ask }
}

async function deps(ask: ExtractionDeps['ask']): Promise<ExtractionDeps> {
  const embedder = fakeEmbedder(MODEL)
  await indexArchive({ embedder })
  return { embedder, ask }
}

const SEASON_LINES = ['Hi, about next season…', 'Great, when do you start?', 'we start early Nov, first week usually', 'And the end?', 'We close 15 April every year']
const opens = (messageId: string, quote = 'we start early Nov') =>
  ({ field: 'season_opens', value: '11-01', quote, message_id: messageId, message_date: '2026-09-07' })

async function runRow(runId: string) {
  const { data } = await createServiceClient().from('guide_fact_runs').select('*').eq('id', runId).single()
  return data
}

describe('the verbatim rule', () => {
  it('only whitespace is normalised; case, punctuation and short quotes are refused', () => {
    expect(quoteStandsIn('we start  early\nNov', 'we start early Nov, first week')).toBe(true)
    expect(quoteStandsIn('We start early Nov', 'we start early Nov')).toBe(false)
    expect(quoteStandsIn('we start early November', 'we start early Nov')).toBe(false)
    expect(quoteStandsIn('we', 'we start')).toBe(false)
  })
})

describe('a run for one guide', () => {
  it('RED "never guesses": a quote that is not in the referenced message → 0 proposals written, 1 rejected', async () => {
    const { guideId, messageIds } = await guideWithChat(SEASON_LINES)
    const model = fakeModel({ season: [opens(messageIds[2], 'we open on 1 November')] })
    const summary = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(model.ask), ['season'])

    expect(summary).toMatchObject({ status: 'done', proposalsWritten: 0, quotesRejected: 1 })
    const fields = await readGuideFields(guideId)
    expect(fields.season_opens).toEqual({ confirmed: null, proposed: [], history: [] })
    expect(await runRow(summary.runId)).toMatchObject({ proposals_written: 0, quotes_rejected: 1, status: 'done' })
  })

  it('RED: a message id of another guide → 0 proposals, even with its quote verbatim', async () => {
    const mine = await guideWithChat(SEASON_LINES)
    const other = await guideWithChat(['we start early Nov, as always'])
    const model = fakeModel({ season: [opens(other.messageIds[0])] })
    const summary = await extractGuideFacts({ guideId: mine.guideId, actorId: STAFF }, await deps(model.ask), ['season'])

    expect(summary).toMatchObject({ proposalsWritten: 0, quotesRejected: 1 })
    expect((await readGuideFields(mine.guideId)).season_opens.proposed).toEqual([])
    expect((await readGuideFields(other.guideId)).season_opens.proposed).toEqual([])
  })

  it('a valid quote is proposed with its source; a value the field cannot hold is dropped', async () => {
    const { guideId, messageIds } = await guideWithChat(SEASON_LINES)
    const model = fakeModel({ season: [opens(messageIds[2]), { ...opens(messageIds[4], 'We close 15 April'), field: 'season_closes', value: 'mid April' }] })
    const summary = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(model.ask), ['season'])

    expect(summary).toMatchObject({ proposalsWritten: 1, quotesRejected: 1 })
    expect(model.calls).toHaveLength(1)
    expect(model.calls[0].messageIds).toEqual(expect.arrayContaining(messageIds))
    const [proposal] = (await readGuideFields(guideId)).season_opens.proposed
    expect(proposal).toMatchObject({ value: '11-01', sourceKind: 'conversation', sourceRef: messageIds[2], sourceQuote: 'we start early Nov', state: 'proposed' })
  })

  it('a confirmed value stays; a different proposal from a run waits beside it', async () => {
    const { guideId, messageIds } = await guideWithChat([...SEASON_LINES, 'Update: this year we open 7 Nov'])
    const first = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel({ season: [opens(messageIds[2])] }).ask), ['season'])
    expect(first.proposalsWritten).toBe(1)
    const confirmedId = await confirmGuideField((await readGuideFields(guideId)).season_opens.proposed[0].id, STAFF)

    const second = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel({ season: [{ ...opens(messageIds[5], 'this year we open 7 Nov'), value: '11-07' }] }).ask), ['season'])
    expect(second.proposalsWritten).toBe(1)
    const field = (await readGuideFields(guideId)).season_opens
    expect(field.confirmed).toMatchObject({ id: confirmedId, value: '11-01', state: 'confirmed' })
    expect(field.proposed.map(p => p.value)).toEqual(['11-07'])
  })

  it.each(['proposed', 'confirmed', 'rejected'] as const)('a field read again from the same quote with another value is not proposed (first one %s; tj, 2026-12-21)', async (state) => {
    const { guideId, messageIds } = await guideWithChat(SEASON_LINES)
    await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel({ season: [opens(messageIds[2])] }).ask), ['season'])
    const firstId = (await readGuideFields(guideId)).season_opens.proposed[0].id
    if (state === 'confirmed') await confirmGuideField(firstId, STAFF)
    if (state === 'rejected') await rejectGuideField(firstId, STAFF)

    const again = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel({ season: [{ ...opens(messageIds[2]), value: '11-03' }] }).ask), ['season'])
    expect(again.proposalsWritten).toBe(0)
    const field = (await readGuideFields(guideId)).season_opens
    expect(field.proposed.map(p => p.value)).toEqual(state === 'proposed' ? ['11-01'] : [])
  })

  it('a rejected proposal does not come back on a second run with the same answer', async () => {
    const { guideId, messageIds } = await guideWithChat(SEASON_LINES)
    const answer = { season: [opens(messageIds[2])] }
    await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel(answer).ask), ['season'])
    await rejectGuideField((await readGuideFields(guideId)).season_opens.proposed[0].id, STAFF)

    const again = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel(answer).ask), ['season'])
    expect(again).toMatchObject({ proposalsWritten: 0, quotesRejected: 0 })
    const field = (await readGuideFields(guideId)).season_opens
    expect(field.proposed).toEqual([])
    expect(field.history.map(h => h.state)).toEqual(['rejected'])
  })

  it('price list: a valid quote is written with its source; an invalid one is not', async () => {
    const { guideId, messageIds } = await guideWithChat(['Full day for two is 120 000 ISK, boat included', 'and for three?', 'Half day 70 000 ISK for two'])
    const entry = (quote: string, messageId: string, name: string, amount: number) => ({
      name, currency: 'ISK', days: 1, prices: [{ anglers: 2, amount }], quote, message_id: messageId, message_date: '2026-09-07',
    })
    const model = fakeModel({ price_list: [
      entry('Full day for two is 120 000 ISK', messageIds[0], 'Full day', 120_000),
      entry('Half day 65 000 ISK', messageIds[2], 'Half day', 65_000),
    ] })
    const summary = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(model.ask), ['price_list'])

    expect(summary).toMatchObject({ proposalsWritten: 1, quotesRejected: 1 })
    const prices = await readPriceList(guideId)
    expect(prices).toHaveLength(1)
    expect(prices[0]).toMatchObject({
      name: 'Full day', currency: 'ISK', days: 1, prices: [{ anglers: 2, priceCents: 12_000_000 }], state: 'proposed',
      sourceKind: 'conversation', sourceRef: messageIds[0], sourceQuote: 'Full day for two is 120 000 ISK',
    })
  })

  it('price list: the same quote under another name neither waits twice nor comes back after a rejection (local run)', async () => {
    const { guideId, messageIds } = await guideWithChat(['Price for two: 1100 NZD', 'ok'])
    const named = (name: string) => ({
      name, currency: 'NZD', days: 1, prices: [{ anglers: 2, amount: 1100 }], quote: 'Price for two: 1100 NZD', message_id: messageIds[0], message_date: '2026-09-07',
    })
    const first = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel({ price_list: [named('Trip for two anglers')] }).ask), ['price_list'])
    expect(first.proposalsWritten).toBe(1)

    const renamed = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel({ price_list: [named('Trip for two')] }).ask), ['price_list'])
    expect(renamed.proposalsWritten).toBe(0)
    expect(await readPriceList(guideId)).toHaveLength(1)

    await rejectPriceEntry((await readPriceList(guideId))[0].id, STAFF)
    const again = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel({ price_list: [named('Two anglers, one day')] }).ask), ['price_list'])
    expect(again.proposalsWritten).toBe(0)
    expect((await readPriceList(guideId)).filter(e => e.state === 'proposed')).toEqual([])
  })

  it('a run with zero proposals is still recorded, with its date, tokens and an integer cost', async () => {
    const { guideId } = await guideWithChat(SEASON_LINES)
    const summary = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(fakeModel({}).ask), ['season', 'scope'])

    const row = await runRow(summary.runId)
    expect(row).toMatchObject({
      status: 'done', proposals_written: 0, quotes_rejected: 0, model: GUIDE_FACTS_MODEL, started_by: STAFF,
      input_tokens: 2000, output_tokens: 400, cost_micros: 2 * (1000 * 2 + 200 * 10), cost_currency: 'USD',
    })
    expect(Number.isInteger(row?.cost_micros)).toBe(true)
    expect(row?.finished_at).not.toBeNull()
  })

  it('every part\'s search query goes to the embeddings provider in one call (Voyage 429 in the local run)', async () => {
    const { guideId } = await guideWithChat(SEASON_LINES)
    const d = await deps(fakeModel({}).ask)
    const embedder = d.embedder as ReturnType<typeof fakeEmbedder>
    const before = embedder.calls
    const summary = await extractGuideFacts({ guideId, actorId: STAFF }, d)
    expect(summary.status).toBe('done')
    expect(embedder.calls - before).toBe(1)
  })

  it('the embeddings provider fails: every part is marked failed, the run is recorded, no model call', async () => {
    const { guideId } = await guideWithChat(SEASON_LINES)
    const model = fakeModel({})
    const d = await deps(model.ask)
    ;(d.embedder as ReturnType<typeof fakeEmbedder>).failWith = 'quota'
    const summary = await extractGuideFacts({ guideId, actorId: STAFF }, d, ['season', 'scope'])
    expect(model.calls).toEqual([])
    expect(await runRow(summary.runId)).toMatchObject({ status: 'failed', failure: '2 of 2 parts failed: season: EmbedderError (quota); scope: EmbedderError (quota)' })
  })

  describe('Voyage answers 429 (rate limit) to the run\'s search call', () => {
    // The real Voyage client with a fetch that answers 429 `limited` times, then vectors; no real waiting.
    function voyage(limited: number) {
      const seen = { calls: 0, waits: [] as number[] }
      const fetcher: typeof fetch = async (_url, init) => {
        seen.calls++
        if (seen.calls > 1 && limited-- > 0) return new Response('{}', { status: 429 })
        const { input } = JSON.parse(String(init?.body)) as { input: string[] }
        return Response.json({ data: input.map((text, index) => ({ index, embedding: bagOfWords(text) })) })
      }
      const embedder = voyageEmbedder({ apiKey: 'test-key' }, fetcher, async ms => { seen.waits.push(ms) })
      return { embedder, seen }
    }
    async function indexed(limited: number) {
      const chat = await guideWithChat(SEASON_LINES)
      const { embedder, seen } = voyage(limited)
      // First call: the guide's conversation is indexed for voyage-4 (this conversation only).
      expect(await indexArchive({ embedder }, { only: [chat.conversationId] })).toMatchObject({ ok: true })
      return { ...chat, embedder, seen }
    }

    it('429 twice, then an answer → the run is done and writes its proposal', async () => {
      const { guideId, messageIds, embedder, seen } = await indexed(2)
      const summary = await extractGuideFacts({ guideId, actorId: STAFF }, { embedder, ask: fakeModel({ season: [opens(messageIds[2])] }).ask }, ['season'])
      expect(summary).toMatchObject({ status: 'done', proposalsWritten: 1 })
      expect(seen.calls).toBe(1 + 3)
      expect(seen.waits).toEqual([20_000, 20_000])
      expect(await runRow(summary.runId)).toMatchObject({ status: 'done', failure: null })
    })

    it('always 429 → the run ends failed with the reason, after three waits', async () => {
      const { guideId, embedder, seen } = await indexed(Number.POSITIVE_INFINITY)
      const model = fakeModel({})
      const summary = await extractGuideFacts({ guideId, actorId: STAFF }, { embedder, ask: model.ask }, ['season'])
      expect(summary).toMatchObject({ status: 'failed', proposalsWritten: 0 })
      expect(seen.waits).toEqual([20_000, 20_000, 20_000])
      expect(model.calls).toEqual([])
      expect(await runRow(summary.runId)).toMatchObject({
        status: 'failed', failure: '1 of 1 parts failed: season: EmbedderError (Voyage rate limit or quota reached (429))',
      })
    })
  })

  it('a guide with no conversations: no search, no model call, the run is recorded with cost 0', async () => {
    const guideId = await fx.guide(`Empty ${tag}`)
    const model = fakeModel({})
    const d = await deps(model.ask)
    const searched = (d.embedder as ReturnType<typeof fakeEmbedder>).calls
    const summary = await extractGuideFacts({ guideId, actorId: STAFF }, d)
    expect((d.embedder as ReturnType<typeof fakeEmbedder>).calls).toBe(searched)
    expect(model.calls).toEqual([])
    expect(await runRow(summary.runId)).toMatchObject({ status: 'done', input_tokens: 0, cost_micros: 0, model: null })
  })

  it('a task that fails marks the run failed with a reason, and the other tasks still write', async () => {
    const { guideId, messageIds } = await guideWithChat(SEASON_LINES)
    const good = fakeModel({ season: [opens(messageIds[2])] })
    const ask: ExtractionDeps['ask'] = async request => {
      if (request.task === 'scope') throw new Error('site down')
      return good.ask(request)
    }
    const summary = await extractGuideFacts({ guideId, actorId: STAFF }, await deps(ask), ['season', 'scope'])
    expect(summary).toMatchObject({ status: 'failed', proposalsWritten: 1 })
    expect((await runRow(summary.runId))?.failure).toBe('1 of 2 parts failed: scope: Error')
  })
})

describe('the conversation behind a source', () => {
  it('opens whole for its guide, in order; not for another guide', async () => {
    const { guideId, messageIds } = await guideWithChat(SEASON_LINES)
    const other = await fx.guide(`Other ${tag}`)
    const view = await readGuideConversation(guideId, messageIds[2])
    expect(view?.messages.map(m => m.id)).toEqual(messageIds)
    expect(view).toMatchObject({ channel: 'whatsapp', title: `Jon Seed ${tag}` })
    expect(await readGuideConversation(other, messageIds[2])).toBeNull()
  })
})
