/**
 * Files on a reply: every refusal happens before anything is sent (FA-7.19). Storage is a stand-in
 * here; the real bucket is exercised in apps/web (message-attachments-storage.test.ts).
 */
import { describe, expect, it, vi } from 'vitest'
import type { DbClient } from '@fa/db/db-client'
import { attachmentNameOfPath, cleanAttachmentName, fileSizeText, storedAttachmentsOf } from '@fa/db/shared/message-attachments'
import { AttachmentError, attachmentDownloadUrl, createAttachmentUpload, loadAttachments, looksLike } from './attachments'

const INQUIRY = '754803b6-4e2b-4c1d-9f0a-1234567890ab'
const OTHER = '11111111-2222-4333-8444-555555555555'
const FILE_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const path = (name: string, inquiry = INQUIRY) => `${inquiry}/${FILE_ID}/${name}`

const PDF = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n')
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])

function storageClient(files: Record<string, Uint8Array>, extra: Record<string, unknown> = {}) {
  const download = vi.fn(async (p: string) => files[p] != null
    ? { data: new Blob([files[p] as BlobPart]), error: null }
    : { data: null, error: { message: 'Object not found' } })
  const createSignedUploadUrl = vi.fn(async (p: string) => ({ data: { token: 'tok', path: p, signedUrl: 'x' }, error: null }))
  const createSignedUrl = vi.fn(async (p: string, seconds: number) => ({ data: { signedUrl: `https://storage.test/${p}?ttl=${seconds}` }, error: null }))
  const client = { storage: { from: () => ({ download, createSignedUploadUrl, createSignedUrl }) }, ...extra } as unknown as DbClient
  return { client, download, createSignedUploadUrl, createSignedUrl }
}

describe('file names and paths', () => {
  it.each([
    ['Offer Iceland (final).pdf', 'Offer Iceland (final).pdf'],
    ['../../etc/passwd.pdf', 'passwd.pdf'],
    ['C:\\Users\\x\\photo.JPG', 'photo.jpg'],
    ['Ørsta – Łosoś.pdf', 'Orsta Losos.pdf'],
    ['zdjęcie łososia.png', 'zdjecie lososia.png'],
    ['łŁ øØ đĐ ðÐ.pdf', 'lL oO dD dD.pdf'],
    ['þÞ æÆ œŒ ßẞ.pdf', 'thTh aeAe oeOe ssSS.pdf'],
    ['ǿ ǽ.pdf', 'o ae.pdf'],
    ['a\r\nBcc: x@y.z.pdf', 'aBcc xy.z.pdf'],
    ['<script>.pdf', 'script.pdf'],
    ['....pdf', 'file.pdf'],
  ])('%j → %j', (raw, clean) => {
    expect(cleanAttachmentName(raw)).toBe(clean)
  })

  it.each([
    'Offer Iceland (final).pdf', 'Smith_Iceland_Offer.docx', 'a.b-c (1).jpg', 'file.pdf',
  ])('%j is clean already and does not change', name => {
    expect(cleanAttachmentName(name)).toBe(name)
  })

  it('a cleaned name is at most 100 characters and cleaning it again changes nothing', () => {
    const raws = ['Ørsta – Łosoś.pdf', `${'æ'.repeat(200)}.pdf`, `${'ß'.repeat(47)}a b.pdf`, 'a . . b.. .pdf', ' – .pdf']
    // Whatever the cut falls on, a dot and a space included.
    for (let i = 85; i < 100; i++) raws.push(`${'ł'.repeat(i)}. .x. y.docx`)
    for (const raw of raws) {
      const once = cleanAttachmentName(raw)!
      expect(once.length).toBeLessThanOrEqual(100)
      expect(cleanAttachmentName(once)).toBe(once)
      expect(attachmentNameOfPath(path(once), INQUIRY)).toBe(once)
    }
  })

  it.each([['run.exe'], ['page.html'], ['photo.svg'], ['archive.zip'], ['noextension'], ['offer.pdf.exe']])('refuses %j', raw => {
    expect(cleanAttachmentName(raw)).toBeNull()
  })

  it('a path names a file of its own inquiry only', () => {
    expect(attachmentNameOfPath(path('offer.pdf'), INQUIRY)).toBe('offer.pdf')
    expect(attachmentNameOfPath(path('offer.pdf'), OTHER)).toBeNull()
    expect(attachmentNameOfPath(`${INQUIRY}/../${OTHER}/${FILE_ID}/offer.pdf`, INQUIRY)).toBeNull()
    expect(attachmentNameOfPath(`${INQUIRY}/${FILE_ID}/sub/offer.pdf`, INQUIRY)).toBeNull()
    expect(attachmentNameOfPath(path('offer.exe'), INQUIRY)).toBeNull()
  })

  it('reads stored files and nothing else from messages.media', () => {
    const file = { type: 'file', path: path('a.pdf'), name: 'a.pdf', mime: 'application/pdf', size: 3 }
    expect(storedAttachmentsOf([file, { type: 'image', id: 'wa-1' }, null, 'x'])).toEqual([file])
    expect(storedAttachmentsOf(null)).toEqual([])
    expect(fileSizeText(1_500_000)).toBe('1.4 MB')
    expect(fileSizeText(2000)).toBe('2 KB')
  })
})

describe('looksLike — the first bytes must match the type', () => {
  it('accepts real files and refuses renamed ones', () => {
    expect(looksLike('pdf', PDF)).toBe(true)
    expect(looksLike('jpg', JPG)).toBe(true)
    expect(looksLike('png', PNG)).toBe(true)
    expect(looksLike('webp', Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe(true)
    expect(looksLike('heic', Buffer.from('\0\0\0\x18ftypheic\0\0\0\0'))).toBe(true)
    expect(looksLike('docx', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14]))).toBe(true)
    expect(looksLike('pdf', Buffer.from('<html><script>alert(1)</script>'))).toBe(false)
    expect(looksLike('png', JPG)).toBe(false)
    expect(looksLike('xlsx', PDF)).toBe(false)
  })
})

describe('loadAttachments — checked before any call to the mail provider', () => {
  it('returns the files, Base64, with what is stored on the message', async () => {
    const { client } = storageClient({ [path('offer.pdf')]: PDF, [path('fish.jpg')]: JPG })
    const files = await loadAttachments(client, INQUIRY, [path('offer.pdf'), path('fish.jpg'), path('offer.pdf')])
    expect(files.map(f => f.file)).toEqual([
      { filename: 'offer.pdf', content: PDF.toString('base64'), contentType: 'application/pdf' },
      { filename: 'fish.jpg', content: JPG.toString('base64'), contentType: 'image/jpeg' },
    ])
    expect(files[0].stored).toEqual({ type: 'file', path: path('offer.pdf'), name: 'offer.pdf', mime: 'application/pdf', size: PDF.length })
  })

  it('refuses a file of another inquiry without reading it', async () => {
    const { client, download } = storageClient({ [path('offer.pdf', OTHER)]: PDF })
    await expect(loadAttachments(client, INQUIRY, [path('offer.pdf', OTHER)])).rejects.toThrow(AttachmentError)
    await expect(loadAttachments(client, INQUIRY, [path('offer.pdf', OTHER)])).rejects.toThrow('does not belong to this inquiry')
    expect(download).not.toHaveBeenCalled()
  })

  it('refuses a wrong type: by its name, and by its content under an allowed name', async () => {
    const { client } = storageClient({ [path('page.pdf')]: Buffer.from('<html>not a pdf</html>') })
    await expect(loadAttachments(client, INQUIRY, [path('run.exe')])).rejects.toThrow('does not belong to this inquiry')
    await expect(loadAttachments(client, INQUIRY, [path('page.pdf')])).rejects.toThrow('"page.pdf" is not a real PDF file')
  })

  it('refuses more than 25 MB in total', async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(13 * 1024 * 1024)])
    const { client } = storageClient({ [path('one.pdf')]: big, [path('two.pdf')]: big })
    await expect(loadAttachments(client, INQUIRY, [path('one.pdf')])).resolves.toHaveLength(1)
    await expect(loadAttachments(client, INQUIRY, [path('one.pdf'), path('two.pdf')])).rejects.toThrow('at most 25 MB together')
  })

  it('refuses a list that is not a list of paths, a missing file, and too many files', async () => {
    const { client } = storageClient({})
    await expect(loadAttachments(client, INQUIRY, 'x')).rejects.toThrow(AttachmentError)
    await expect(loadAttachments(client, INQUIRY, [1, 2])).rejects.toThrow(AttachmentError)
    await expect(loadAttachments(client, INQUIRY, [path('gone.pdf')])).rejects.toThrow('"gone.pdf" could not be read')
    const many = Array.from({ length: 11 }, (_, i) => `${INQUIRY}/aaaaaaaa-bbbb-4ccc-8ddd-0000000000${String(i).padStart(2, '0')}/f.pdf`)
    await expect(loadAttachments(client, INQUIRY, many)).rejects.toThrow('at most 10 files')
    await expect(loadAttachments(client, INQUIRY, [])).resolves.toEqual([])
    await expect(loadAttachments(client, INQUIRY, undefined)).resolves.toEqual([])
  })
})

describe('createAttachmentUpload', () => {
  const inquiries = (found: boolean) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: found ? { id: INQUIRY } : null, error: null }) }) }) }) })

  it('issues a URL for a cleaned path under the inquiry, with the content type decided from the name', async () => {
    const { client, createSignedUploadUrl } = storageClient({}, inquiries(true))
    const upload = await createAttachmentUpload(client, { inquiryId: INQUIRY, fileName: '../Offer (1).PDF', size: 1000, alreadyAttachedBytes: 0 })
    expect(upload).toMatchObject({ token: 'tok', name: 'Offer (1).pdf', contentType: 'application/pdf' })
    expect(upload.path).toMatch(new RegExp(`^${INQUIRY}/[0-9a-f-]{36}/Offer \\(1\\)\\.pdf$`))
    expect(createSignedUploadUrl).toHaveBeenCalledWith(upload.path, { upsert: false })
  })

  it('refuses a wrong type, an empty file, too many bytes and an unknown inquiry — no URL is issued', async () => {
    const { client, createSignedUploadUrl } = storageClient({}, inquiries(true))
    const ask = (over: object) => createAttachmentUpload(client, { inquiryId: INQUIRY, fileName: 'a.pdf', size: 1000, alreadyAttachedBytes: 0, ...over })
    await expect(ask({ fileName: 'virus.exe' })).rejects.toThrow('This type of file cannot be attached. Use PDF, JPG, PNG, HEIC, WEBP, DOCX or XLSX.')
    await expect(ask({ size: 0 })).rejects.toThrow('This file is empty.')
    await expect(ask({ size: 26 * 1024 * 1024 })).rejects.toThrow('at most 25 MB together')
    await expect(ask({ size: 5 * 1024 * 1024, alreadyAttachedBytes: 21 * 1024 * 1024 })).rejects.toThrow('at most 25 MB together')
    await expect(ask({ inquiryId: 'not-a-uuid' })).rejects.toThrow('Inquiry not found.')
    const missing = storageClient({}, inquiries(false))
    await expect(createAttachmentUpload(missing.client, { inquiryId: INQUIRY, fileName: 'a.pdf', size: 1, alreadyAttachedBytes: 0 })).rejects.toThrow('Inquiry not found.')
    expect(createSignedUploadUrl).not.toHaveBeenCalled()
  })
})

describe('attachmentDownloadUrl', () => {
  const message = (media: unknown) => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: media === undefined ? null : { media }, error: null }) }) }) }) }) })
  const MESSAGE = 'cccccccc-dddd-4eee-8fff-000000000000'
  const stored = { type: 'file', path: path('offer.pdf'), name: 'offer.pdf', mime: 'application/pdf', size: 10 }

  it('signs a one-minute link for a file that is on that message', async () => {
    const { client, createSignedUrl } = storageClient({}, message([stored]))
    expect(await attachmentDownloadUrl(client, { inquiryId: INQUIRY, messageId: MESSAGE, path: stored.path })).toContain('ttl=60')
    expect(createSignedUrl).toHaveBeenCalledWith(stored.path, 60, { download: 'offer.pdf' })
  })

  it('gives nothing for a file that is not on the message, another inquiry, or a message that is not there', async () => {
    const on = storageClient({}, message([stored]))
    expect(await attachmentDownloadUrl(on.client, { inquiryId: INQUIRY, messageId: MESSAGE, path: path('other.pdf') })).toBeNull()
    expect(await attachmentDownloadUrl(on.client, { inquiryId: 'x', messageId: MESSAGE, path: stored.path })).toBeNull()
    const foreign = storageClient({}, message([{ ...stored, path: path('offer.pdf', OTHER) }]))
    expect(await attachmentDownloadUrl(foreign.client, { inquiryId: INQUIRY, messageId: MESSAGE, path: path('offer.pdf', OTHER) })).toBeNull()
    const none = storageClient({}, message(undefined))
    expect(await attachmentDownloadUrl(none.client, { inquiryId: INQUIRY, messageId: MESSAGE, path: stored.path })).toBeNull()
    expect(on.createSignedUrl).not.toHaveBeenCalled()
  })
})
