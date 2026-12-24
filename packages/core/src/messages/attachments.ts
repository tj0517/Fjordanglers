/**
 * Files on a reply to a client (FA-7.19) — the server side, shared by today's panel and the new
 * one (FA-A.24).
 *
 * A file reaches the private bucket straight from the browser through a signed upload URL issued
 * here. Nothing the browser said about it is trusted when the mail goes out: every file must
 * belong to this inquiry, be of an allowed type by its name and by its first bytes, and all of
 * them together must fit in 25 MB — checked before anything is sent to the mail provider.
 *
 * Callers check who is calling first (`requireAdmin()` / `requireStaff()`).
 */

import { randomUUID } from 'node:crypto'
import type { DbClient } from '@fa/db/db-client'
import {
  ATTACHMENTS_MAX_FILES, ATTACHMENTS_TOTAL_MAX_BYTES, ATTACHMENT_TOO_LARGE_TEXT, ATTACHMENT_TYPES, ATTACHMENT_TYPES_TEXT,
  MESSAGE_ATTACHMENTS_BUCKET, TOO_MANY_ATTACHMENTS_TEXT, attachmentExt, attachmentNameOfPath, cleanAttachmentName, opensInBrowser,
  storedAttachmentsOf, type AttachmentExt,
} from '@fa/db/shared/message-attachments'
import type { SentAttachment } from './send'

/** A refusal with words for the person at the reply box. Nothing was sent. */
export class AttachmentError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AttachmentError'
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** How long a download link lives. */
const DOWNLOAD_URL_SECONDS = 60

export interface AttachmentUpload {
  path:        string
  token:       string
  /** The cleaned name the file is stored, sent and shown under. */
  name:        string
  /** The content type to upload with — decided from the name, not by the browser. */
  contentType: string
}

/** A signed upload URL for one new file of this inquiry. */
export async function createAttachmentUpload(
  client: DbClient,
  input: { inquiryId: string; fileName: string; size: number; alreadyAttachedBytes: number },
): Promise<AttachmentUpload> {
  if (!UUID_RE.test(input.inquiryId)) throw new AttachmentError('Inquiry not found.')
  const name = typeof input.fileName === 'string' ? cleanAttachmentName(input.fileName) : null
  const ext = name != null ? attachmentExt(name) : null
  if (name == null || ext == null) throw new AttachmentError(`This type of file cannot be attached. Use ${ATTACHMENT_TYPES_TEXT}.`)
  if (!Number.isInteger(input.size) || input.size <= 0) throw new AttachmentError('This file is empty.')
  const before = Number.isInteger(input.alreadyAttachedBytes) && input.alreadyAttachedBytes > 0 ? input.alreadyAttachedBytes : 0
  if (input.size + before > ATTACHMENTS_TOTAL_MAX_BYTES) throw new AttachmentError(ATTACHMENT_TOO_LARGE_TEXT)

  const { data: inquiry, error: inquiryErr } = await client.from('inquiries').select('id').eq('id', input.inquiryId).maybeSingle()
  if (inquiryErr != null || inquiry == null) throw new AttachmentError('Inquiry not found.')

  const path = `${input.inquiryId.toLowerCase()}/${randomUUID()}/${name}`
  const { data, error } = await client.storage.from(MESSAGE_ATTACHMENTS_BUCKET).createSignedUploadUrl(path, { upsert: false })
  if (error != null || data == null) {
    console.error('[attachments] signed upload url:', error?.message)
    throw new AttachmentError('The upload could not start. Try again.')
  }
  return { path, token: data.token, name, contentType: ATTACHMENT_TYPES[ext] }
}

/** Does the file start the way a file of its type starts? A renamed file of another kind does not. */
export function looksLike(ext: AttachmentExt, bytes: Uint8Array): boolean {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b)
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to))
  switch (ext) {
    case 'pdf':  return ascii(0, 5) === '%PDF-'
    case 'jpg':
    case 'jpeg': return starts(0xff, 0xd8, 0xff)
    case 'png':  return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
    case 'webp': return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
    case 'heic': return ascii(4, 8) === 'ftyp' && ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(ascii(8, 12))
    case 'docx':
    case 'xlsx': return starts(0x50, 0x4b, 0x03, 0x04)
  }
}

/**
 * The files a reply goes out with, read from the bucket and checked. Throws `AttachmentError` —
 * with words for the person — on a file of another inquiry, a wrong type or too many bytes;
 * the caller sends nothing then.
 */
export async function loadAttachments(client: DbClient, inquiryId: string, paths: unknown): Promise<SentAttachment[]> {
  if (paths == null) return []
  if (!Array.isArray(paths) || paths.some(p => typeof p !== 'string')) throw new AttachmentError('The attached files could not be read. Remove them and attach again.')
  const unique = [...new Set(paths as string[])]
  if (unique.length === 0) return []
  if (unique.length > ATTACHMENTS_MAX_FILES) throw new AttachmentError(TOO_MANY_ATTACHMENTS_TEXT)

  const files: SentAttachment[] = []
  let total = 0
  for (const path of unique) {
    const name = attachmentNameOfPath(path, inquiryId)
    const ext = name != null ? attachmentExt(name) : null
    if (name == null || ext == null) throw new AttachmentError('One of the files does not belong to this inquiry. Remove it and attach it again.')

    const { data, error } = await client.storage.from(MESSAGE_ATTACHMENTS_BUCKET).download(path)
    if (error != null || data == null) throw new AttachmentError(`"${name}" could not be read. Remove it and attach it again.`)
    total += data.size
    if (total > ATTACHMENTS_TOTAL_MAX_BYTES) throw new AttachmentError(ATTACHMENT_TOO_LARGE_TEXT)

    const bytes = Buffer.from(await data.arrayBuffer())
    if (bytes.length === 0) throw new AttachmentError(`"${name}" is empty.`)
    if (!looksLike(ext, bytes)) throw new AttachmentError(`"${name}" is not a real ${ext.toUpperCase()} file. Use ${ATTACHMENT_TYPES_TEXT}.`)

    files.push(sentAttachment(path, name, ext, bytes))
  }
  return files
}

/** One checked file: what goes to the provider and what is kept with the message. */
function sentAttachment(path: string, name: string, ext: AttachmentExt, bytes: Buffer): SentAttachment {
  const mime = ATTACHMENT_TYPES[ext]
  return {
    file:   { filename: name, content: bytes.toString('base64'), contentType: mime },
    stored: { type: 'file', path, name, mime, size: bytes.length },
  }
}

/**
 * Puts bytes the server already holds into the bucket as a file of this inquiry (the offer, FA-A.35):
 * the message keeps exactly what went out, whatever happens to the original later.
 */
export async function storeAttachment(client: DbClient, inquiryId: string, name: string, bytes: Uint8Array): Promise<SentAttachment> {
  const ext = attachmentExt(name)
  if (ext == null) throw new AttachmentError(`This type of file cannot be attached. Use ${ATTACHMENT_TYPES_TEXT}.`)
  const path = `${inquiryId.toLowerCase()}/${randomUUID()}/${name}`
  const { error } = await client.storage.from(MESSAGE_ATTACHMENTS_BUCKET).upload(path, bytes, { contentType: ATTACHMENT_TYPES[ext], upsert: false })
  if (error != null) {
    console.error('[attachments] copy:', error.message)
    throw new AttachmentError(`"${name}" could not be attached. Try again.`)
  }
  return sentAttachment(path, name, ext, Buffer.from(bytes))
}

/** Removes a file that was uploaded and then taken off the reply before sending. */
export async function removeAttachmentUpload(client: DbClient, inquiryId: string, path: string): Promise<void> {
  if (typeof path !== 'string' || attachmentNameOfPath(path, inquiryId) == null) return
  // A file that already went out with a message stays: it is part of the conversation.
  // (A JSON string: the client would write a JS array as a Postgres array, which jsonb does not take.)
  const { data, error } = await client.from('messages').select('id').eq('inquiry_id', inquiryId).contains('media', JSON.stringify([{ path }])).limit(1)
  if (error != null || (data ?? []).length > 0) return
  const removed = await client.storage.from(MESSAGE_ATTACHMENTS_BUCKET).remove([path])
  if (removed.error != null) console.error('[attachments] remove:', removed.error.message)
}

/**
 * A short-lived link to a file that went out with a message of this inquiry. Null for anything else.
 * `openInBrowser`: a PDF or an image is shown instead of downloaded.
 */
export async function attachmentDownloadUrl(
  client: DbClient,
  input: { inquiryId: string; messageId: string; path: string; openInBrowser?: boolean },
): Promise<string | null> {
  if (!UUID_RE.test(input.inquiryId) || !UUID_RE.test(input.messageId) || typeof input.path !== 'string') return null
  const { data: message, error } = await client
    .from('messages').select('media').eq('id', input.messageId).eq('inquiry_id', input.inquiryId).maybeSingle()
  if (error != null || message == null) return null
  const file = storedAttachmentsOf(message.media).find(f => f.path === input.path)
  if (file == null || attachmentNameOfPath(file.path, input.inquiryId) == null) return null
  const { data, error: signError } = await client.storage
    .from(MESSAGE_ATTACHMENTS_BUCKET).createSignedUrl(
      file.path, DOWNLOAD_URL_SECONDS, input.openInBrowser === true && opensInBrowser(file.name) ? undefined : { download: file.name },
    )
  if (signError != null || data == null) {
    console.error('[attachments] signed url:', signError?.message)
    return null
  }
  return data.signedUrl
}
