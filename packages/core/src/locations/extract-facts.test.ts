/**
 * FA-A.17 — a run for one location against the real local database, with a fake model: which messages it
 * reads, what is proposed and what is dropped. Invented people and texts only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveConversation } from '@fa/db/archive/store'
import { readLocationCard } from '@fa/db/locations/read'
import { addLocationField, decideLocationField } from '@fa/db/locations/write'
import { createServiceClient } from '@fa/db/server'
import { createArchiveFixtures, uploadForTest } from '@fa/db/testing/archive'
import { TEST_STAFF, createLocationFixtures } from '@fa/db/testing/locations'
import { GUIDE_FACTS_MODEL } from '../ai/read-guide-facts'
import { extractLocationFacts } from './extract-facts'

vi.mock('@fa/db/archive/store', async (original) => {
  const { storeForTests } = await import('@fa/db/testing/archive-storage')
  return storeForTests(await original<typeof import('@fa/db/archive/store')>())
})

type Line = [direction: 'inbound' | 'outbound' | null, body: string]

let archive: ReturnType<typeof createArchiveFixtures>
let fx: Awaited<ReturnType<typeof createLocationFixtures>>
// Letters only: names no other test and no seed row holds.
let tag = ''
let [lake, ford] = ['', '']
let placeId = ''
let guideId = ''
beforeEach(async () => {
  archive = createArchiveFixtures()
  tag = Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')
  ;[lake, ford] = [`Lakē ${tag}`, `Ford ${tag}`]
  fx = await createLocationFixtures()
  placeId = await fx.place(lake)
  await fx.place(ford)
  guideId = await archive.guide(`Jon Seed ${tag}`)
})
afterEach(() => { archive.remove(); fx.remove() })

async function chat(lines: Line[], whose: { guideId: string | null; inquiryId: string | null } = { guideId, inquiryId: null }, channel: 'whatsapp' | 'email' = 'whatsapp') {
  const { importId } = await uploadForTest('location.zip', new Blob(['PK'], { type: 'application/zip' }), TEST_STAFF)
  archive.imports.push(importId)
  const key = `location-${tag}-${archive.imports.length}`
  const saved = await saveConversation({
    importId, conversationId: null, channel, matchKey: key, title: key, isGroup: false, participants: [], ...whose,
    matchedBy: 'name', inFile: lines.length, document: null, known: [],
    messages: lines.map(([direction, body], i) => ({
      author: 'Jon', direction, occurred_at: new Date(Date.UTC(2026, 8, 7, 18, i)).toISOString(), position: i,
      subject: null, body, media: [], external_id: null, dedup_key: `${key}-${i}`,
    })),
  })
  const { data } = await createServiceClient().from('archive_messages').select('id').eq('conversation_id', saved.conversationId!).order('position')
  return (data ?? []).map(m => m.id)
}

const item = (messageId: string, quote: string, value = '10-01', field = 'season_opens') =>
  ({ field, value, quote, message_id: messageId, message_date: '2026-09-07' })

/** A run with a model that gives these answers, whatever it is asked. */
async function run(items: unknown[], locationId = placeId) {
  const asked: string[] = []
  const summary = await extractLocationFacts({ locationId, actorId: TEST_STAFF }, {
    ask: async (ids) => {
      asked.push(...ids)
      return { answer: { items }, usage: { inputTokens: 1000, outputTokens: 200 }, model: GUIDE_FACTS_MODEL }
    },
  })
  return { ...summary, asked }
}
const seasonOpens = async (id = placeId) => (await readLocationCard(id))!.fields.season_opens

it('a valid passage is proposed with its source; the run keeps its counts, tokens and cost', async () => {
  const quote = `Lake ${tag} opens 1 October`
  const [id] = await chat([['inbound', `Hi! ${quote}, every year.`], ['inbound', 'See you']])
  const summary = await run([item(id, quote)])
  expect(summary).toMatchObject({ status: 'done', messagesFound: 1, messagesRead: 1, proposalsWritten: 1, proposalsDropped: 0, asked: [id] })
  expect((await seasonOpens()).proposed).toMatchObject([{ value: '10-01', sourceRef: id, sourceQuote: quote, sourceKind: 'conversation' }])
  expect((await seasonOpens()).confirmed).toBeNull()
  const { data } = await createServiceClient().from('location_fact_runs').select('*').eq('id', summary.runId).single()
  expect(data).toMatchObject({ status: 'done', input_tokens: 1000, output_tokens: 200, cost_micros: 4000, model: GUIDE_FACTS_MODEL, started_by: TEST_STAFF })
})

describe('RED: 0 proposals', () => {
  // Something the run finds, so that the model is asked and gives the bad answer.
  const reason = () => chat([['inbound', `Lake ${tag} is lovely`]])
  const refused = async (messageId: string, quote: string) => {
    expect(await run([item(messageId, quote)])).toMatchObject({ status: 'done', proposalsWritten: 0, proposalsDropped: 1 })
    expect((await seasonOpens()).proposed).toEqual([])
  }

  it('an invented quote', async () => {
    const [id] = await reason()
    await refused(id, `Lake ${tag} opens 1 October`)
  })

  it('a message we wrote', async () => {
    await reason()
    const quote = `Lake ${tag} opens 1 October`
    const [id] = await chat([['outbound', quote]])
    await refused(id, quote)
  })

  it('a message of an unknown author', async () => {
    await reason()
    const quote = `Lake ${tag} opens 1 October`
    const [id] = await chat([[null, quote]])
    await refused(id, quote)
  })

  it('our words quoted under a guide\'s e-mail', async () => {
    const quote = `Lake ${tag} opens 1 October`
    const [id] = await chat([['inbound', `Lake ${tag} sounds good!\n\nOn Sun, 6 Sep 2026, FjordAnglers wrote:\n> ${quote}`]], undefined, 'email')
    await refused(id, quote)
  })

  it('a client\'s conversation, and one assigned to nobody', async () => {
    await reason()
    const quote = `Lake ${tag} opens 1 October`
    const inquiryId = await archive.client(`Client ${tag}`, `${tag}@client.test`)
    const [client] = await chat([['inbound', quote]], { guideId: null, inquiryId })
    await refused(client, quote)
    const [nobody] = await chat([['inbound', quote]], { guideId: null, inquiryId: null })
    await refused(nobody, quote)
  })

  it('a passage about another place, about two, or naming none', async () => {
    const [id] = await chat([['inbound', `Lake ${tag} is lovely. Ford ${tag} opens 1 October. We open 1 October. Lake ${tag} and Ford ${tag} open 1 October.`]])
    await refused(id, `Ford ${tag} opens 1 October`)
    await refused(id, 'We open 1 October')
    await refused(id, `Lake ${tag} and Ford ${tag} open 1 October`)
  })

  it('a value the field cannot hold, and a field that is not one', async () => {
    const quote = `Lake ${tag} opens 1 October`
    const [id] = await chat([['inbound', quote]])
    const summary = await run([item(id, quote, 'early October'), item(id, quote, '1320', 'price')])
    expect(summary).toMatchObject({ proposalsWritten: 0, proposalsDropped: 2 })
  })
})

describe('what a person decided stays', () => {
  it('a proposal that differs from the confirmed value waits beside it', async () => {
    await addLocationField({ locationId: placeId, key: 'season_opens', value: '11-01', actorId: TEST_STAFF })
    const quote = `Lake ${tag} opens 1 October`
    const [id] = await chat([['inbound', quote]])
    expect((await run([item(id, quote)])).proposalsWritten).toBe(1)
    const field = await seasonOpens()
    expect(field.confirmed?.value).toBe('11-01')
    expect(field.proposed.map(p => p.value)).toEqual(['10-01'])
  })

  it('RED: a rejected one does not return on a second run, not even with another value from the same quote', async () => {
    const quote = `Lake ${tag} opens 1 October`
    const [id] = await chat([['inbound', quote]])
    await run([item(id, quote)])
    const [proposal] = (await seasonOpens()).proposed
    await decideLocationField({ locationId: placeId, valueId: proposal.id, decision: { kind: 'reject' }, actorId: TEST_STAFF })
    expect(await run([item(id, quote)])).toMatchObject({ proposalsWritten: 0, proposalsDropped: 0 })
    expect(await run([item(id, quote, '10-02')])).toMatchObject({ proposalsWritten: 0 })
    expect((await seasonOpens()).proposed).toEqual([])
  })
})

describe('a run always leaves its record', () => {
  it('nothing names the location: no call to the model, a finished run that found nothing', async () => {
    await chat([['outbound', `Lake ${tag}?`], ['inbound', 'Yes, fine']])
    expect(await run([])).toMatchObject({ status: 'done', messagesFound: 0, messagesRead: 0, asked: [] })
    expect((await readLocationCard(placeId))?.lastRun?.status).toBe('done')
  })

  it('a call that fails is a failed run, without a message\'s text', async () => {
    await chat([['inbound', `Lake ${tag} is lovely`]])
    const summary = await extractLocationFacts({ locationId: placeId, actorId: TEST_STAFF }, { ask: async () => { throw new TypeError('secret words') } })
    expect(summary).toMatchObject({ status: 'failed', messagesFound: 1, messagesRead: 0 })
    const { data } = await createServiceClient().from('location_fact_runs').select('failure').eq('id', summary.runId).single()
    expect(data?.failure).toBe('1 of 1 calls failed: TypeError')
  })
})
