/**
 * The client's own offer file (FA-A.35) on the real local database; the bucket is in memory, so that
 * every refusal is proven in CI too. The real bucket: client-offer-access.test.ts of the panel.
 */
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { CLIENT_OFFERS_BUCKET, OFFER_FILE_SIZE_TEXT, OFFER_FILE_TYPE_TEXT } from '@fa/db/shared/client-offer'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { memoryStorage } from '@fa/db/testing/memory-storage'
import { officeFile, pdfFile, plainZip } from '../testing/office-files'
import { currentOfferFile, finishOfferUpload, markClientOffer, offerFileUrl, prepareOfferUpload, readClientOffer, withdrawOfferFile } from './client-offer'
import { isWordFile } from './word-file'

const ADMIN = { kind: 'admin' as const, id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const PDF = 'application/pdf'
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})
async function marked() {
  const { ids: [id], remove } = await createTestInquiries([{}])
  cleanUp.push(remove)
  const storage = memoryStorage()
  await markClientOffer(storage.client, id, { on: true, actor: ADMIN })
  /** The whole upload; `bytes` is what really arrives, `size` what the browser announced. */
  const upload = async (name: string, bytes: Uint8Array, expectedFileId: string | null = null, size = bytes.length) => {
    const { path, contentType } = await prepareOfferUpload(storage.client, { inquiryId: id, fileName: name, size })
    storage.put(CLIENT_OFFERS_BUCKET, path, bytes, contentType)
    await finishOfferUpload(storage.client, { inquiryId: id, path, expectedFileId, actor: ADMIN })
    return path
  }
  const read = async () => (await readClientOffer(storage.client, id))!
  const events = async () => (await storage.client.from('inquiry_events').select('type').eq('inquiry_id', id)).data!.map(e => e.type)
  return { id, storage, client: storage.client, upload, read, events }
}

describe('isWordFile — the content decides, not the name', () => {
  it('a Word document is one; a workbook, a macro document, a plain zip, a PDF and a broken zip are not', () => {
    expect(isWordFile(officeFile('docx'))).toBe(true)
    for (const other of [officeFile('xlsx'), officeFile('docm'), plainZip(), pdfFile(), officeFile('docx').slice(0, 60), new Uint8Array()]) {
      expect(isWordFile(other)).toBe(false)
    }
  })
})

describe('upload, replace, remove', () => {
  it('each file becomes the current one, the one before it stays with its author', async () => {
    const { client, id, upload, read, events } = await marked()
    await upload('Offer.pdf', pdfFile())
    const first = (await read()).current!
    expect(first).toMatchObject({ name: 'Offer.pdf', size: pdfFile().length })
    expect(first.by).not.toBeNull()

    await upload('Offer v2.docx', officeFile('docx'), first.id)
    const second = await read()
    expect(second.current?.name).toBe('Offer v2.docx')
    expect(second.previous).toEqual([first])

    await withdrawOfferFile(client, id, { fileId: second.current!.id, actor: ADMIN })
    expect(await read()).toMatchObject({ on: true, current: null, previous: [{ name: 'Offer v2.docx' }, { name: 'Offer.pdf' }] })
    expect((await events()).sort()).toEqual(['offer.custom_set', 'offer.file_added', 'offer.file_removed', 'offer.file_replaced'])
  })

  it('the marker off keeps the file, but it is no offer to attach; on again it is back', async () => {
    const { client, id, upload, read } = await marked()
    await upload('Offer.pdf', pdfFile())
    const file = (await read()).current!
    expect(await currentOfferFile(client, id, file.id)).toMatchObject({ name: 'Offer.pdf' })
    await markClientOffer(client, id, { on: false, actor: ADMIN })
    expect(await currentOfferFile(client, id, file.id)).toBeNull()
    expect(await read()).toMatchObject({ on: false, current: { id: file.id } })
    await markClientOffer(client, id, { on: true, actor: ADMIN })
    expect(await currentOfferFile(client, id, file.id)).not.toBeNull()
  })

  it('finishing the same upload twice records it once and keeps the object', async () => {
    const { client, id, storage, upload, read, events } = await marked()
    const path = await upload('Offer.pdf', pdfFile())
    await finishOfferUpload(client, { inquiryId: id, path, expectedFileId: null, actor: ADMIN })
    expect(storage.pathsIn(CLIENT_OFFERS_BUCKET)).toEqual([path])
    expect((await read()).previous).toEqual([])
    expect((await events()).filter(type => type.startsWith('offer.file'))).toEqual(['offer.file_added'])
  })
})

describe('RED: refused by the server — no row, no object left behind', () => {
  const nothingKept = async ({ storage, read }: Awaited<ReturnType<typeof marked>>) => {
    expect(await read()).toEqual({ on: true, current: null, previous: [] })
    expect(storage.pathsIn(CLIENT_OFFERS_BUCKET)).toEqual([])
  }

  it.each<[string, string, () => Uint8Array]>([
    ['a workbook renamed to .docx', 'offer.docx', () => officeFile('xlsx')],
    ['a plain .zip renamed to .docx', 'offer.docx', plainZip],
    ['a web page renamed to .pdf', 'offer.pdf', () => new TextEncoder().encode('<html>not a pdf</html>')],
    ['a PDF renamed to .docx', 'offer.docx', pdfFile],
  ])('%s', async (_what, name, bytes) => {
    const card = await marked()
    await expect(card.upload(name, bytes())).rejects.toThrow(OFFER_FILE_TYPE_TEXT)
    await nothingKept(card)
  })

  it.each(['notes.md', 'offer.doc', 'offer.xlsx', 'photo.png', 'offer'])('%s gets no upload URL', async name => {
    const card = await marked()
    await expect(card.upload(name, pdfFile())).rejects.toThrow(OFFER_FILE_TYPE_TEXT)
    expect(card.storage.calls).toEqual([])
    await nothingKept(card)
  })

  it('over 25 MB: announced, and with an announced size that was a lie', async () => {
    const card = await marked()
    const big = new Uint8Array(25 * 1024 * 1024 + 1)
    big.set(pdfFile())
    await expect(card.upload('offer.pdf', big)).rejects.toThrow(OFFER_FILE_SIZE_TEXT)
    expect(card.storage.calls).toEqual([])
    await expect(card.upload('offer.pdf', big, null, 1000)).rejects.toThrow(OFFER_FILE_SIZE_TEXT)
    await nothingKept(card)
  })

  it('based on a file that is no longer the current one, or with the marker off: stale, and the new object goes', async () => {
    const card = await marked()
    const kept = await card.upload('Offer.pdf', pdfFile())
    await expect(card.upload('Other.pdf', pdfFile('other'), null)).rejects.toMatchObject({ name: 'CareError', stale: true })
    const { id } = (await card.read()).current!
    await markClientOffer(card.client, card.id, { on: false, actor: ADMIN })
    await expect(card.upload('Other.pdf', pdfFile('other'), id)).rejects.toMatchObject({ stale: true })
    expect(card.storage.pathsIn(CLIENT_OFFERS_BUCKET)).toEqual([kept])
  })

  it('a path of another inquiry, or one where nothing arrived', async () => {
    const [card, other] = [await marked(), await marked()]
    const foreign = `${other.id}/${randomUUID()}/offer.pdf`
    card.storage.put(CLIENT_OFFERS_BUCKET, foreign, pdfFile(), PDF)
    for (const path of [foreign, `${card.id}/${randomUUID()}/offer.pdf`]) {
      await expect(finishOfferUpload(card.client, { inquiryId: card.id, path, expectedFileId: null, actor: ADMIN })).rejects.toThrow('did not arrive')
    }
    expect(card.storage.read(CLIENT_OFFERS_BUCKET, foreign)).not.toBeNull() // not this inquiry's to remove
    expect((await card.read()).current).toBeNull()
  })

  it('stored under another type than its name says', async () => {
    const card = await marked()
    const { path } = await prepareOfferUpload(card.client, { inquiryId: card.id, fileName: 'offer.pdf', size: 10 })
    card.storage.put(CLIENT_OFFERS_BUCKET, path, pdfFile(), DOCX)
    await expect(finishOfferUpload(card.client, { inquiryId: card.id, path, expectedFileId: null, actor: ADMIN })).rejects.toThrow(OFFER_FILE_TYPE_TEXT)
    await nothingKept(card)
  })
})

describe('offerFileUrl', () => {
  it('one minute; a PDF is shown, a Word file downloaded, also a previous one; nothing through another inquiry', async () => {
    const { client, id, upload, read } = await marked()
    await upload('Offer.pdf', pdfFile())
    const pdf = (await read()).current!.id
    await upload('Offer.docx', officeFile('docx'), pdf)
    const word = (await read()).current!.id
    expect(await offerFileUrl(client, { inquiryId: id, fileId: pdf })).toMatch(/Offer\.pdf\?ttl=60$/)
    expect(await offerFileUrl(client, { inquiryId: id, fileId: word })).toMatch(/Offer\.docx\?ttl=60&download$/)
    expect(await offerFileUrl(client, { inquiryId: randomUUID(), fileId: pdf })).toBeNull()
    expect(await offerFileUrl(client, { inquiryId: id, fileId: randomUUID() })).toBeNull()
  })
})
