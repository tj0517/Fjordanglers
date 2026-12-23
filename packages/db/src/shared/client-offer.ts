/**
 * The offer file of a client (FA-A.35): the rules, shared by the card (to say no early, in words) and
 * the server (which decides, from what arrived in storage). Pure — no I/O.
 *
 * The private bucket `client-offers` enforces the same types and 25 MiB a file by itself.
 */
import { ATTACHMENT_TYPES, attachmentExt, attachmentNameOfPath, cleanAttachmentName } from './message-attachments'

export const CLIENT_OFFERS_BUCKET = 'client-offers'
const CLIENT_OFFER_MAX_BYTES = 25 * 1024 * 1024

export const OFFER_FILE_ACCEPT = '.pdf,.docx'
export const OFFER_FILE_TYPE_TEXT = 'Only PDF or Word (.docx) files.'
export const OFFER_FILE_SIZE_TEXT = 'The file can be at most 25 MB.'
/** The offer attached to a reply is not the current one any more; nothing was sent. */
export const OFFER_CHANGED_TEXT = 'The offer file has changed. Attach it again.'

export type OfferFileExt = 'pdf' | 'docx'
export type OfferFileCheck =
  | { ok: true; name: string; ext: OfferFileExt; contentType: string }
  | { ok: false; message: string }

/** The cleaned name and the content type the file is stored under, or why it is not taken. */
export function checkOfferFile(rawName: string, size: number): OfferFileCheck {
  const ext = attachmentExt(rawName)
  const name = cleanAttachmentName(rawName)
  if (name == null || (ext !== 'pdf' && ext !== 'docx')) return { ok: false, message: OFFER_FILE_TYPE_TEXT }
  if (!Number.isSafeInteger(size) || size < 1) return { ok: false, message: 'This file is empty.' }
  if (size > CLIENT_OFFER_MAX_BYTES) return { ok: false, message: OFFER_FILE_SIZE_TEXT }
  return { ok: true, name, ext, contentType: ATTACHMENT_TYPES[ext] }
}

/** `<inquiry id>/<uuid>/<clean name>`, as in message-attachments: the name, or null for any other path. */
export const offerFileNameOfPath = attachmentNameOfPath
