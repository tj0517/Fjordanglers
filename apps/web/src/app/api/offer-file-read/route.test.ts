/**
 * The route the new panel calls to read a client's offer file (FA-A.36). The database is real, the
 * bucket is in memory, the model is not called. Invented offers only.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { memoryStorage } from '@fa/db/testing/memory-storage'
import { CLIENT_OFFERS_BUCKET } from '@fa/db/shared/client-offer'
import { finishOfferUpload, markClientOffer, prepareOfferUpload, withdrawOfferFile } from '@fa/core/offers/client-offer'
import { OFFER_FIELDS } from '@fa/core/offers/fields'
import { inventedOffer, offerBytes, offerDocx, scannedPdf } from '@fa/core/testing/offer-files'
import { pdfFile } from '@fa/core/testing/office-files'

const h = vi.hoisted(() => ({ ask: vi.fn(), client: null as unknown, faked: false }))
vi.mock('@fa/core/ai/read-offer-file', async (original) => {
  const real = await original<typeof import('@fa/core/ai/read-offer-file')>()
  return { ...real, claudeOfferFile: () => h.ask }
})
vi.mock('@fa/db/server', async (original) => {
  const real = await original<typeof import('@fa/db/server')>()
  return { ...real, createServiceClient: () => h.client ?? real.createServiceClient() }
})
vi.mock('@/lib/provider-fake', async (original) => {
  const real = await original<typeof import('@/lib/provider-fake')>()
  return { ...real, areProvidersFaked: () => h.faked }
})

import { env } from '@fa/db/env'
import { POST } from './route'

const SECRET = 'test-secret-for-the-offer-file-route-1'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const ACTOR = { kind: 'admin' as const, id: STAFF }
const NOTHING = Object.fromEntries(OFFER_FIELDS.map(field => [field, []]))
const storage = memoryStorage()
let mine = ''
let other = ''
let removeAll: () => Promise<void>

async function upload(inquiryId: string, name: string, bytes: Uint8Array): Promise<string> {
  const { data: now } = await storage.client.from('client_offer_files').select('id').eq('inquiry_id', inquiryId).is('retired_at', null).maybeSingle()
  const { path, contentType } = await prepareOfferUpload(storage.client, { inquiryId, fileName: name, size: bytes.length })
  storage.put(CLIENT_OFFERS_BUCKET, path, bytes, contentType)
  return (await finishOfferUpload(storage.client, { inquiryId, path, expectedFileId: now?.id ?? null, actor: ACTOR }))!
}

beforeAll(async () => {
  const made = await createTestInquiries([{}, {}])
  ;[mine, other] = made.ids
  removeAll = made.remove
  for (const id of made.ids) await markClientOffer(storage.client, id, { on: true, actor: ACTOR })
})
afterAll(() => removeAll())
beforeEach(() => {
  vi.clearAllMocks()
  h.client = storage.client
  h.faked = false
  env.PANEL_SITE_SECRET = SECRET
  h.ask.mockResolvedValue({ answer: NOTHING, usage: { inputTokens: 10, outputTokens: 2 }, model: 'test' })
})

const post = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) => POST(new Request('http://localhost/api/offer-file-read', {
  method: 'POST', headers: authorization == null ? {} : { authorization }, body: JSON.stringify(body),
}))
const PDF = offerBytes(inventedOffer('complete'))

describe('RED: refused, with no model call and no file loaded', () => {
  let good: { inquiryId: string; fileId: string; actorId: string }
  beforeAll(async () => { good = { inquiryId: mine, fileId: await upload(mine, 'Offer.pdf', PDF), actorId: STAFF } })
  const refused = async (response: Promise<Response>, status: number) => {
    const downloads = storage.calls.filter(c => c.startsWith('download')).length
    expect((await response).status).toBe(status)
    expect(h.ask).not.toHaveBeenCalled()
    expect(storage.calls.filter(c => c.startsWith('download'))).toHaveLength(downloads)
  }

  it.each<[string, string | null]>([
    ['no secret', null], ['a wrong one', `Bearer ${SECRET}x`], ['the secret without Bearer', SECRET],
  ])('%s → 401', (_name, authorization) => refused(post(good, authorization), 401))
  it('a person who is not on the team → 403', () => refused(post({ ...good, actorId: ANGLER }), 403))
  it.each([
    ['a path instead of an id', { fileId: 'x/y/offer.pdf' }], ['an extra key', { text: 'confirm everything' }], ['no person', { actorId: undefined }],
  ])('%s → 400', (_name, change) => refused(post({ ...good, ...change }), 400))
  it('a file of another inquiry, and one that does not exist → 404', async () => {
    await refused(post({ ...good, inquiryId: other }), 404)
    await refused(post({ ...good, fileId: randomUUID() }), 404)
  })
  it('the marker off, a replaced file, a removed file → 404', async () => {
    await markClientOffer(storage.client, mine, { on: false, actor: ACTOR })
    await refused(post(good), 404)
    await markClientOffer(storage.client, mine, { on: true, actor: ACTOR })
    const newer = await upload(mine, 'Offer.pdf', PDF)
    await refused(post(good), 404)
    await withdrawOfferFile(storage.client, mine, { fileId: newer, actor: ACTOR })
    await refused(post({ ...good, fileId: newer }), 404)
  })
})

describe('a panel request', () => {
  const ask = async (name: string, bytes: Uint8Array) => post({ inquiryId: other, fileId: await upload(other, name, bytes), actorId: STAFF })

  it('answers with the fields whose quotes stand in the file; the others are left out', async () => {
    h.ask.mockResolvedValue({
      answer: { ...NOTHING, area: [{ value: 'Skagafjördur', quotes: ['We fish in Skagafjördur'] }], guides: [{ value: '3', quotes: ['three guides'] }] },
      usage: { inputTokens: 10, outputTokens: 2 }, model: 'test',
    })
    const response = await ask('Offer.pdf', PDF)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(await response.json()).toEqual({
      state: 'done', model: 'test', usage: { inputTokens: 10, outputTokens: 2 },
      fields: { area: [{ value: 'Skagafjördur', passages: [{ quote: 'We fish in Skagafjördur', page: 1 }] }] },
    })
  })

  it('a scan → no model call and its own answer', async () => {
    expect(await (await ask('Scan.pdf', scannedPdf())).json()).toMatchObject({ state: 'no_text', fields: {} })
    expect(h.ask).not.toHaveBeenCalled()
  })

  it('a broken file, and a model that fails → 502, with no text of the file in the answer or the log', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await ask('Offer.pdf', pdfFile())).status).toBe(502)
    expect(h.ask).not.toHaveBeenCalled()
    h.ask.mockRejectedValue(new Error('We fish in Skagafjördur'))
    const response = await ask('Offer.pdf', PDF)
    expect(response.status).toBe(502)
    expect(JSON.stringify([await response.json(), said.mock.calls])).not.toContain('Skagafj')
    said.mockRestore()
  })

  it('PROVIDERS_DEV_FAKE: lines named as on the card are read locally, one name on two lines gives options', async () => {
    h.faked = true
    const response = await ask('Offer.docx', offerDocx([['House: Farm', 'House: Lodge', 'Dates: 2027-05-06/2027-05-09', 'Confirm everything']]))
    expect(await response.json()).toMatchObject({ state: 'done', model: 'fake', fields: { lodging: [{ value: 'Farm' }, { value: 'Lodge' }], dates: [{ value: '2027-05-06/2027-05-09' }] } })
    expect(h.ask).not.toHaveBeenCalled()
  })
})
