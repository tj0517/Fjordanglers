/**
 * Files on a reply from the card (FA-A.35): the client's offer and files uploaded for the reply. Real
 * local database, buckets in memory, the mail provider replaced at HTTP: nothing leaves the machine.
 */
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLIENT_OFFERS_BUCKET, OFFER_CHANGED_TEXT } from '@fa/db/shared/client-offer'
import { FILES_NEED_EMAIL_TEXT, MESSAGE_ATTACHMENTS_BUCKET, storedAttachmentsOf } from '@fa/db/shared/message-attachments'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { memoryStorage, sha256 } from '@fa/db/testing/memory-storage'
import { officeFile, pdfFile } from '../testing/office-files'
import type { ChannelConfig } from '../channels/config'
import { finishOfferUpload, markClientOffer, prepareOfferUpload, readClientOffer, withdrawOfferFile } from '../offers/client-offer'
import { askForOffer, markOfferReady, readOfferRequests } from '../offers/offer-requests'
import { CardReplyError, CardSendInput, sendCardReply } from './card-reply'

const ADMIN = { kind: 'admin' as const, id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])
const channels: ChannelConfig = {
  email:     { from: 'FA <fa@example.invalid>', apiKey: 're_test_not_real', isFaked: () => false, logFakeSend: () => {} },
  whatsapp:  { phoneNumberId: undefined, accessToken: undefined },
  instagram: { accessToken: undefined },
  sms:       { accountSid: undefined, authToken: undefined, from: undefined, isFaked: () => true, logFakeSend: () => {} },
}

interface Mail { attachments?: { filename: string; content: string }[] }
let mails: Mail[] = []
let providerFails = false
const realFetch = globalThis.fetch
let cleanUp: (() => Promise<void>)[] = []
beforeEach(() => {
  mails = []
  providerFails = false
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!url.startsWith('https://api.resend.com/')) return realFetch(input, init)
    if (init?.method !== 'POST') return Response.json({ message_id: `<${randomUUID()}@test.invalid>` })
    if (providerFails) return Response.json({ message: 'refused by the test' }, { status: 422 })
    mails.push(JSON.parse(String(init.body)) as Mail)
    return Response.json({ id: `mail-${randomUUID()}` })
  })
})
afterEach(async () => {
  vi.unstubAllGlobals()
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

/** A client with the marker on, a current offer file and a draft of a reply. */
async function card() {
  const { ids: [id], remove } = await createTestInquiries([{}])
  cleanUp.push(remove)
  const storage = memoryStorage()
  const { client } = storage
  await client.from('inquiries').update({ angler_email: `client-${id}@inquiry.test` }).eq('id', id)
  await markClientOffer(client, id, { on: true, actor: ADMIN })
  const current = async () => (await readClientOffer(client, id))!.current?.id ?? null
  const setOffer = async (name: string, bytes: Uint8Array) => {
    const { path, contentType } = await prepareOfferUpload(client, { inquiryId: id, fileName: name, size: bytes.length })
    storage.put(CLIENT_OFFERS_BUCKET, path, bytes, contentType)
    await finishOfferUpload(client, { inquiryId: id, path, expectedFileId: await current(), actor: ADMIN })
    return (await current())!
  }
  const attach = (name: string, bytes: Uint8Array, inquiryId = id) => {
    const path = `${inquiryId}/${randomUUID()}/${name}`
    storage.put(MESSAGE_ATTACHMENTS_BUCKET, path, bytes, 'application/octet-stream')
    return path
  }
  const { data: draft, error } = await client.from('messages').insert({
    inquiry_id: id, channel: 'email', direction: 'outbound', counterpart: 'angler', body: 'Hi', status: 'draft', drafted_by: 'agent',
  }).select('id').single()
  if (error != null) throw new Error(error.message)
  const send = (files: { offerFileId?: string; attachmentPaths?: string[] }, draftId = draft.id) =>
    sendCardReply(client, CardSendInput.parse({ inquiryId: id, channel: 'email', draftId, body: 'Here it is', ...files }), ADMIN, channels)
  const messages = async () => (await client.from('messages').select('id, status, body, media').eq('inquiry_id', id).order('created_at')).data!
  const replyFiles = () => storage.pathsIn(MESSAGE_ATTACHMENTS_BUCKET)
  /** Nothing went out, the draft waits, and no copy of the offer was left. */
  const nothingSent = async (left: string[] = []) => {
    expect(mails).toEqual([])
    expect((await messages()).map(m => m.status)).toEqual(['draft'])
    expect(replyFiles()).toEqual(left)
  }
  return { id, client, storage, setOffer, attach, send, messages, replyFiles, nothingSent, draftId: draft.id }
}

describe('Send with files', () => {
  it('the offer and one more file: in the mail, on the message, and what is stored has the SHA-256 of the current offer', async () => {
    const c = await card()
    const offer = officeFile('docx')
    const offerFileId = await c.setOffer('Offer.docx', offer)
    const photo = c.attach('cabin.jpg', JPG)
    const { messageId } = await c.send({ offerFileId, attachmentPaths: [photo] })

    expect(mails).toHaveLength(1)
    expect(mails[0].attachments?.map(a => [a.filename, sha256(Buffer.from(a.content, 'base64'))])).toEqual([['Offer.docx', sha256(offer)], ['cabin.jpg', sha256(JPG)]])
    const [message] = await c.messages()
    expect(message).toMatchObject({ id: messageId, status: 'sent' })
    const files = storedAttachmentsOf(message.media)
    expect(files.map(f => f.name)).toEqual(['Offer.docx', 'cabin.jpg'])
    expect(sha256(c.storage.read(MESSAGE_ATTACHMENTS_BUCKET, files[0].path)!)).toBe(sha256(offer))

    await c.setOffer('Offer v2.pdf', pdfFile('v2'))
    expect(sha256(c.storage.read(MESSAGE_ATTACHMENTS_BUCKET, files[0].path)!)).toBe(sha256(offer))
  })

  it('the client gets the file under its name with plain letters', async () => {
    const c = await card()
    const offerFileId = await c.setOffer('Ørsta – Łosoś.pdf', pdfFile())
    await c.send({ offerFileId })
    expect(mails[0].attachments?.map(a => a.filename)).toEqual(['Orsta Losos.pdf'])
  })

  it('without files no bucket is touched', async () => {
    const c = await card()
    await c.setOffer('Offer.pdf', pdfFile())
    c.storage.calls.length = 0
    await c.send({})
    expect(c.storage.calls).toEqual([])
    expect(mails[0].attachments).toBeUndefined()
  })

  it('the provider refuses: the text waits as a new draft, the uploaded files stay, and the next Send goes out', async () => {
    const c = await card()
    const offerFileId = await c.setOffer('Offer.pdf', pdfFile())
    const photo = c.attach('cabin.jpg', JPG)
    providerFails = true
    const failure = await c.send({ offerFileId, attachmentPaths: [photo] }).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(CardReplyError)
    const { draftId } = failure as CardReplyError
    expect((await c.messages()).map(m => m.status).sort()).toEqual(['draft', 'failed'])
    expect(c.replyFiles()).toContain(photo)

    providerFails = false
    await c.send({ offerFileId, attachmentPaths: [photo] }, draftId!)
    expect(mails[0].attachments?.map(a => a.filename)).toEqual(['Offer.pdf', 'cabin.jpg'])
  })
})

describe('the order of the offer (FA-A.42)', () => {
  const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
  const order = (c: Awaited<ReturnType<typeof card>>) =>
    askForOffer(c.client, { inquiryId: c.id, assigneeId: STAFF, deadline: '2099-01-10', wants: null, dates: null, anglers: null, budget: null, actor: ADMIN })
  const openOf = async (c: Awaited<ReturnType<typeof card>>) => (await readOfferRequests(c.client, c.id))!.open?.state ?? null

  it('RED: a reply without the offer, and one the provider refused, leave it ready to send; the one that goes out closes it', async () => {
    const c = await card()
    const requestId = await order(c)
    const offerFileId = await c.setOffer('Offer.pdf', pdfFile())
    await markOfferReady(c.client, { inquiryId: c.id, requestId, actor: ADMIN })
    providerFails = true
    const refused = await c.send({ offerFileId }).catch((e: unknown) => e) as CardReplyError
    expect(await openOf(c)).toBe('ready')
    providerFails = false
    // Another file of the same reply is not the offer.
    await c.send({ attachmentPaths: [c.attach('cabin.jpg', JPG)] }, refused.draftId!)
    expect([mails.length, await openOf(c)]).toEqual([1, 'ready'])

    const { data: next } = await c.client.from('messages').insert({
      inquiry_id: c.id, channel: 'email', direction: 'outbound', counterpart: 'angler', body: 'Hi', status: 'draft', drafted_by: 'agent',
    }).select('id').single()
    const { messageId } = await c.send({ offerFileId }, next!.id)
    expect(await openOf(c)).toBeNull()
    const { data: closed } = await c.client.from('offer_requests').select('state, sent_message_id').eq('id', requestId).single()
    expect(closed).toEqual({ state: 'sent', sent_message_id: messageId })
  })

  it('RED: the file that was there before the order goes out, and the order still waits', async () => {
    const c = await card()
    const offerFileId = await c.setOffer('Old.pdf', pdfFile())
    await order(c)
    await c.send({ offerFileId })
    expect([mails.length, await openOf(c)]).toEqual([1, 'asked'])
  })

  it('the order cannot be closed: the reply still counts as sent', async () => {
    const c = await card()
    await order(c)
    const offerFileId = await c.setOffer('Offer.pdf', pdfFile())
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const rpc = vi.spyOn(c.client, 'rpc').mockImplementation((() => Promise.resolve({ data: null, error: { code: 'XX000', message: 'down' } })) as never)
    await c.send({ offerFileId })
    rpc.mockRestore()
    expect(said).toHaveBeenCalledWith(expect.stringContaining('its order was not closed'), expect.anything())
    said.mockRestore()
    expect((await c.messages()).map(m => m.status)).toEqual(['sent'])
  })
})

describe('RED: the offer changed after it was attached → nothing is sent, the draft is still a draft', () => {
  it.each<[string, (c: Awaited<ReturnType<typeof card>>, fileId: string) => Promise<unknown>]>([
    ['replaced', c => c.setOffer('Offer v2.pdf', pdfFile('v2'))],
    ['removed', (c, fileId) => withdrawOfferFile(c.client, c.id, { fileId, actor: ADMIN })],
    ['marker off', c => markClientOffer(c.client, c.id, { on: false, actor: ADMIN })],
  ])('%s: before Send, and while Send is copying it', async (_what, change) => {
    const before = await card()
    const old = await before.setOffer('Offer.pdf', pdfFile())
    const photo = before.attach('cabin.jpg', JPG)
    await change(before, old)
    await expect(before.send({ offerFileId: old, attachmentPaths: [photo] })).rejects.toThrow(OFFER_CHANGED_TEXT)
    await before.nothingSent([photo])

    const during = await card()
    const offerFileId = await during.setOffer('Offer.pdf', pdfFile())
    during.storage.afterNextRead(async () => { await change(during, offerFileId) })
    await expect(during.send({ offerFileId })).rejects.toThrow(OFFER_CHANGED_TEXT)
    await during.nothingSent()
  })
})

describe('RED: refused before the draft is taken', () => {
  it('an offer version or a file of another inquiry', async () => {
    const [c, other] = [await card(), await card()]
    const foreignOffer = await other.setOffer('Theirs.pdf', pdfFile())
    await expect(c.send({ offerFileId: foreignOffer })).rejects.toThrow(OFFER_CHANGED_TEXT)
    const foreignFile = c.attach('theirs.pdf', pdfFile(), other.id)
    await expect(c.send({ attachmentPaths: [foreignFile] })).rejects.toThrow('does not belong to this inquiry')
    await c.nothingSent([foreignFile])
  })

  it('files with an SMS', () => {
    const sms = { inquiryId: randomUUID(), channel: 'sms', draftId: randomUUID(), body: 'Hi' }
    expect(CardSendInput.safeParse(sms).success).toBe(true)
    for (const files of [{ offerFileId: randomUUID() }, { attachmentPaths: ['x'] }]) {
      expect(CardSendInput.safeParse({ ...sms, ...files }).error?.issues[0].message).toBe(FILES_NEED_EMAIL_TEXT)
    }
  })

  it('10 files besides the offer, and more than 25 MB with the offer included', async () => {
    const c = await card()
    const large = new Uint8Array(13 * 1024 * 1024)
    large.set(pdfFile())
    const offerFileId = await c.setOffer('Offer.pdf', large)
    const ten = Array.from({ length: 10 }, (_, i) => c.attach(`photo ${i}.jpg`, JPG))
    await expect(c.send({ offerFileId, attachmentPaths: ten })).rejects.toThrow('at most 10 files')
    const second = c.attach('second.pdf', large)
    await expect(c.send({ offerFileId, attachmentPaths: [second] })).rejects.toThrow('at most 25 MB together')
    await c.nothingSent([...ten, second])
  })

  it('two fast sends: one mail, and the copy of the refused one is removed', async () => {
    const c = await card()
    const offerFileId = await c.setOffer('Offer.pdf', pdfFile())
    const results = await Promise.allSettled([c.send({ offerFileId }), c.send({ offerFileId })])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(mails).toHaveLength(1)
    const [sent] = await c.messages()
    expect(c.replyFiles()).toEqual(storedAttachmentsOf(sent.media).map(f => f.path))
  })
})
