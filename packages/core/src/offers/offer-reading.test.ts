/**
 * The fields of a client's offer on the real local database (FA-A.36): from the reading to what the guide
 * gets. The bucket is in memory and the reader is a fake, so nothing leaves the machine. What the
 * database refuses by itself: packages/db (client-offer-fields-access.test.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CLIENT_OFFERS_BUCKET } from '@fa/db/shared/client-offer'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { memoryStorage } from '@fa/db/testing/memory-storage'
import { pdfFile } from '../testing/office-files'
import { finishOfferUpload, markClientOffer, prepareOfferUpload, readClientOffer, withdrawOfferFile } from './client-offer'
import type { OfferFieldName } from './fields'
import {
  finishOfferReading, pickOfferOption, publishedOfferForInquiry, publishOffer, readOfferReading, startOfferReading, tickOfferField, typeOfferField,
} from './offer-reading'
import type { OfferFileReading } from './read-offer-file'

const ADMIN = { kind: 'admin' as const, id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const option = (value: string) => ({ value, passages: [{ quote: `says ${value}`, page: 1 }] })
const done = (fields: Partial<Record<OfferFieldName, string[]>>): OfferFileReading => ({
  state: 'done', model: 'test', usage: { inputTokens: 100, outputTokens: 20 },
  fields: Object.fromEntries(Object.entries(fields).map(([field, values]) => [field, values.map(option)])),
})
const SCAN: OfferFileReading = { state: 'no_text', fields: {}, model: null, usage: { inputTokens: 0, outputTokens: 0 } }
const OFFER = { dates: ['2027-05-06/2027-05-09'], area: ['Skagafjördur'], lodging: ['Farm house', 'River lodge'], guides: ['2'] }

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
  vi.restoreAllMocks()
})

async function inquiry() {
  const { ids: [id], remove } = await createTestInquiries([{}])
  cleanUp.push(remove)
  const { client, put } = memoryStorage()
  await markClientOffer(client, id, { on: true, actor: ADMIN })
  /** A new file, the current one replaced, and its reading. */
  const upload = async (read: () => Promise<OfferFileReading>) => {
    const { path, contentType } = await prepareOfferUpload(client, { inquiryId: id, fileName: 'Offer.pdf', size: 10 })
    put(CLIENT_OFFERS_BUCKET, path, pdfFile(), contentType)
    const expectedFileId = (await readClientOffer(client, id))!.current?.id ?? null
    const fileId = (await finishOfferUpload(client, { inquiryId: id, path, expectedFileId, actor: ADMIN }))!
    const attempt = await startOfferReading(client, { inquiryId: id, fileId, actor: ADMIN })
    await finishOfferReading(client, { inquiryId: id, fileId, attempt }, read)
    return fileId
  }
  const view = (fileId: string) => readOfferReading(client, id, fileId)
  const field = async (fileId: string, name: OfferFieldName) => (await view(fileId)).fields.find(f => f.field === name)!
  const ref = async (fileId: string, name: OfferFieldName) => ({ inquiryId: id, fileId, field: name, rev: (await field(fileId, name)).rev, actor: ADMIN })
  const tick = async (fileId: string, name: OfferFieldName, on = true) => tickOfferField(client, { ...await ref(fileId, name), on })
  const type = async (fileId: string, name: OfferFieldName, value: string) => typeOfferField(client, { ...await ref(fileId, name), value })
  const pick = async (fileId: string, name: OfferFieldName, which: number) => pickOfferOption(client, { ...await ref(fileId, name), option: which })
  const confirm = async (fileId: string) => publishOffer(client, { inquiryId: id, fileId, rev: (await view(fileId)).rev, actor: ADMIN })
  const guideSees = async () => {
    const published = await publishedOfferForInquiry(client, id)
    return published == null ? null : Object.fromEntries(published.fields.map(f => [f.field, f.value]))
  }
  const events = async () => (await client.from('inquiry_events').select('type').eq('inquiry_id', id)).data!.map(e => e.type)
  return { id, client, upload, view, field, ref, tick, type, pick, confirm, guideSees, events }
}

describe('from the file to the guide', () => {
  it('a reading proposes and nothing more; the guide gets the ticked fields after "Confirm"', async () => {
    const o = await inquiry()
    const file = await o.upload(async () => done(OFFER))
    expect(await o.view(file)).toMatchObject({ state: 'done', published: null, confirmed: null })
    const fields = (await o.view(file)).fields
    expect(fields).toHaveLength(11)
    expect(fields.some(f => f.ticked || f.typed != null || f.picked != null || f.changed)).toBe(false)
    expect(await o.field(file, 'area')).toMatchObject({ value: 'Skagafjördur', options: [option('Skagafjördur')] })
    expect(await o.field(file, 'lodging')).toMatchObject({ value: null, options: OFFER.lodging.map(option) })
    expect(await o.field(file, 'plan')).toMatchObject({ value: null, options: [] })

    await o.tick(file, 'area')
    await o.pick(file, 'lodging', 1)
    await o.tick(file, 'lodging')
    expect(await o.guideSees()).toBeNull()
    await o.confirm(file)
    expect(await o.guideSees()).toEqual({ area: 'Skagafjördur', lodging: 'River lodge' })
    expect(await o.view(file)).toMatchObject({ published: { thisFile: true } })
    expect((await o.events()).filter(e => /read|field|published/.test(e)).sort())
      .toEqual(['offer.field_picked', 'offer.field_ticked', 'offer.field_ticked', 'offer.file_read', 'offer.published', 'offer.read_started'])
  })

  it('RED: a field with no value or no picked option cannot be ticked, and nothing ticked cannot be confirmed', async () => {
    const o = await inquiry()
    const file = await o.upload(async () => done(OFFER))
    for (const name of ['plan', 'lodging'] as const) await expect(o.tick(file, name)).rejects.toThrow('This field has no value to confirm.')
    await expect(o.type(file, 'lodging', 'My own house')).rejects.toThrow('Pick one of the options first.')
    await expect(o.confirm(file)).rejects.toThrow('Tick at least one field first.')
    expect(await o.guideSees()).toBeNull()
  })

  it('a correction names the person, keeps the tick, and reaches the guide only with the next "Confirm"', async () => {
    const o = await inquiry()
    const file = await o.upload(async () => done(OFFER))
    await o.tick(file, 'area')
    await o.confirm(file)
    await o.type(file, 'area', 'Eyjafjördur')
    const field = await o.field(file, 'area')
    expect(field).toMatchObject({ value: 'Eyjafjördur', ticked: true, changed: true, options: [option('Skagafjördur')] })
    expect(field.typed?.by).toBeTruthy()
    expect(await o.guideSees()).toEqual({ area: 'Skagafjördur' })
    await o.confirm(file)
    expect(await o.field(file, 'area')).toMatchObject({ changed: false })
    expect(await o.guideSees()).toEqual({ area: 'Eyjafjördur' })
    // Taking a tick back, and a new one, are changes too.
    await o.tick(file, 'area', false)
    await o.tick(file, 'guides')
    expect((await o.view(file)).fields.filter(f => f.changed).map(f => f.field)).toEqual(['guides', 'area'])
  })

  it('RED: dates in no form of ours, an empty and an endless value are refused', async () => {
    const o = await inquiry()
    const file = await o.upload(async () => done({}))
    await expect(o.type(file, 'dates', '6–9 May')).rejects.toThrow('Both dates are needed')
    await expect(o.type(file, 'dates', '2027-05-09/2027-05-06')).rejects.toThrow('Both dates are needed')
    await expect(o.type(file, 'area', '  ')).rejects.toThrow('needs a value')
    await expect(o.type(file, 'area', 'x'.repeat(4001))).rejects.toThrow('at most 4000')
    await o.type(file, 'dates', '2027-05-06/2027-05-09')
    expect(await o.field(file, 'dates')).toMatchObject({ value: '2027-05-06/2027-05-09' })
  })

  it('RED: two people on different versions: the later save is refused, nothing is written over', async () => {
    const o = await inquiry()
    const file = await o.upload(async () => done(OFFER))
    const [seen, rev] = [await o.ref(file, 'area'), (await o.view(file)).rev]
    await o.type(file, 'area', 'First')
    await expect(typeOfferField(o.client, { ...seen, value: 'Second' })).rejects.toMatchObject({ name: 'CareError', stale: true })
    await o.tick(file, 'area')
    await expect(publishOffer(o.client, { inquiryId: o.id, fileId: file, rev, actor: ADMIN })).rejects.toMatchObject({ stale: true })
    expect(await o.field(file, 'area')).toMatchObject({ value: 'First' })
    expect(await o.guideSees()).toBeNull()
  })
})

describe('a replaced file', () => {
  it('fields read the same keep the tick and the person\'s part, others lose it; the guide keeps the old version until "Confirm"', async () => {
    const o = await inquiry()
    const first = await o.upload(async () => done(OFFER))
    await o.type(first, 'dates', '2027-05-07/2027-05-10')
    await o.pick(first, 'lodging', 0)
    for (const name of ['dates', 'area', 'lodging', 'guides'] as const) await o.tick(first, name)
    await o.confirm(first)
    const before = await o.guideSees()

    // The options in another order, and other days for one field.
    const second = await o.upload(async () => done({ ...OFFER, lodging: ['River lodge', 'Farm  house'], area: ['Eyjafjördur'] }))
    expect(await o.field(second, 'dates')).toMatchObject({ value: '2027-05-07/2027-05-10', ticked: true, typed: { by: expect.any(String) as string } })
    expect(await o.field(second, 'lodging')).toMatchObject({ value: 'Farm  house', picked: 1, ticked: true })
    expect(await o.field(second, 'guides')).toMatchObject({ value: '2', ticked: true })
    expect(await o.field(second, 'area')).toMatchObject({ value: 'Eyjafjördur', ticked: false })
    expect(await o.view(second)).toMatchObject({ published: { thisFile: false } })
    expect((await o.view(second)).fields.some(f => f.changed)).toBe(false)
    expect(await o.guideSees()).toEqual(before)

    await o.confirm(second)
    expect(await o.guideSees()).toEqual({ dates: '2027-05-07/2027-05-10', guides: '2', lodging: 'Farm  house' })
  })

  it.each<[string, () => Promise<OfferFileReading>, string]>([
    ['a scan', async () => SCAN, 'no_text'],
    ['a reading that failed', async () => { throw new Error('the model is away') }, 'failed'],
  ])('%s carries nothing over; what is typed can be ticked and confirmed', async (_what, read, state) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const o = await inquiry()
    const first = await o.upload(async () => done(OFFER))
    await o.tick(first, 'area')
    await o.confirm(first)
    const second = await o.upload(read)
    expect(await o.view(second)).toMatchObject({ state, published: { thisFile: false } })
    expect((await o.view(second)).fields.every(f => f.value == null && !f.ticked)).toBe(true)
    expect(await o.guideSees()).toEqual({ area: 'Skagafjördur' })

    await o.type(second, 'area', 'Typed by hand')
    await o.tick(second, 'area')
    await o.confirm(second)
    expect(await o.guideSees()).toEqual({ area: 'Typed by hand' })
  })

  it('replaced again while it is still being read: the next file starts without ticks, corrections and picks (tj, 24 Dec)', async () => {
    const o = await inquiry()
    const first = await o.upload(async () => done(OFFER))
    await o.type(first, 'dates', '2027-05-07/2027-05-10')
    await o.pick(first, 'lodging', 0)
    for (const name of ['dates', 'area', 'lodging'] as const) await o.tick(first, name)
    await o.confirm(first)
    const before = await o.guideSees()

    let third = ''
    const wrong = await o.upload(async () => {
      // AI is still reading the wrong file when the right one, the same as the first, takes its place.
      const { data } = await o.client.from('client_offer_readings').select('state, file:client_offer_files!inner(inquiry_id, retired_at)')
        .eq('file.inquiry_id', o.id).is('file.retired_at', null).single()
      expect(data?.state).toBe('reading')
      third = await o.upload(async () => done(OFFER))
      return done({ area: ['The wrong file'] })
    })
    const { state, fields, published } = await o.view(third)
    expect(state).toBe('done')
    expect(fields.filter(f => f.ticked || f.typed != null || f.picked != null).map(f => f.field)).toEqual([])
    expect(fields.find(f => f.field === 'dates')).toMatchObject({ value: OFFER.dates[0] })
    expect(fields.find(f => f.field === 'lodging')).toMatchObject({ value: null })
    // The guide keeps what was confirmed.
    expect(published).toMatchObject({ thisFile: false })
    expect(await o.guideSees()).toEqual(before)
    const { data: file } = await o.client.from('client_offer_files').select('replaces_file_id').eq('id', third).single()
    expect(file?.replaces_file_id).toBe(wrong)
  })

  it('RED: the old file takes no more changes, and a reading that ends after the file was replaced records nothing', async () => {
    const o = await inquiry()
    const first = await o.upload(async () => done(OFFER))
    const seen = await o.ref(first, 'area')
    await o.upload(async () => done(OFFER))
    await expect(tickOfferField(o.client, { ...seen, on: true })).rejects.toMatchObject({ stale: true })

    let latest = ''
    const late = await o.upload(async () => {
      latest = await o.upload(async () => done({ area: ['The newer file'] }))
      return done({ area: ['The older file'] })
    })
    expect(await o.field(latest, 'area')).toMatchObject({ value: 'The newer file' })
    expect(await o.field(late, 'area')).toMatchObject({ value: null })
  })
})

describe('"Remove" and the marker', () => {
  it('"Remove" takes the offer from the guide at once; a new file alone does not bring it back', async () => {
    const o = await inquiry()
    const first = await o.upload(async () => done(OFFER))
    await o.tick(first, 'area')
    await o.confirm(first)
    await withdrawOfferFile(o.client, o.id, { fileId: first, actor: ADMIN })
    expect(await o.guideSees()).toBeNull()
    const second = await o.upload(async () => done(OFFER))
    expect(await o.guideSees()).toBeNull()
    // From zero (tj, 24 Dec): nothing is carried over after "Remove".
    expect((await o.view(second)).fields.some(f => f.ticked)).toBe(false)
    await o.tick(second, 'guides')
    await o.confirm(second)
    expect(await o.guideSees()).toEqual({ guides: '2' })
  })

  it('the marker off hides it, on again brings the same version back', async () => {
    const o = await inquiry()
    const file = await o.upload(async () => done(OFFER))
    await o.tick(file, 'area')
    await o.confirm(file)
    const before = await publishedOfferForInquiry(o.client, o.id)
    await markClientOffer(o.client, o.id, { on: false, actor: ADMIN })
    expect(await o.guideSees()).toBeNull()
    await markClientOffer(o.client, o.id, { on: true, actor: ADMIN })
    expect(await publishedOfferForInquiry(o.client, o.id)).toEqual(before)
  })
})

describe('the run of a reading', () => {
  it('again after a failure keeps what a person typed; a file that was read is not read again', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const o = await inquiry()
    const file = await o.upload(async () => { throw new Error('Secret words of the offer') })
    expect(JSON.stringify(said.mock.calls)).not.toContain('Secret words')
    await o.type(file, 'area', 'By hand')
    await o.tick(file, 'area')

    const again = { inquiryId: o.id, fileId: file, actor: ADMIN }
    const attempt = await startOfferReading(o.client, again)
    expect(await o.view(file)).toMatchObject({ state: 'reading' })
    await expect(startOfferReading(o.client, again)).rejects.toMatchObject({ stale: true })
    await finishOfferReading(o.client, { ...again, attempt }, async () => done(OFFER))
    expect(await o.field(file, 'area')).toMatchObject({ value: 'By hand', ticked: true, options: [option('Skagafjördur')] })
    expect(await o.field(file, 'guides')).toMatchObject({ value: '2', ticked: false })
    await expect(startOfferReading(o.client, again)).rejects.toMatchObject({ stale: true })
  })

  it('a run that said nothing for 3 minutes shows as failed; a file nobody read does too', async () => {
    const o = await inquiry()
    const file = await o.upload(async () => done(OFFER))
    await o.client.from('client_offer_readings').update({ state: 'reading', finished_at: null, started_at: new Date(Date.now() - 4 * 60_000).toISOString() }).eq('file_id', file)
    expect(await o.view(file)).toMatchObject({ state: 'failed' })
    expect(await readOfferReading(o.client, o.id, ADMIN.id)).toMatchObject({ state: 'failed', fields: [] })
  })
})
