/**
 * Files a reply to a client may carry (FA-7.19): the rules, shared by the reply box (to say no
 * early, in words) and the server (which decides). Pure — no I/O.
 *
 * The private bucket `message-attachments` enforces the same types and 25 MiB a file by itself.
 */

export const MESSAGE_ATTACHMENTS_BUCKET = 'message-attachments'

/** All files of one message together. Resend takes 40 MB after Base64, which adds a third. */
export const ATTACHMENTS_TOTAL_MAX_BYTES = 25 * 1024 * 1024
export const ATTACHMENTS_MAX_FILES = 10

/** Extension → the content type the file is stored and sent as. The browser's own guess is not used. */
export const ATTACHMENT_TYPES = {
  pdf:  'application/pdf',
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  png:  'image/png',
  heic: 'image/heic',
  webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const

export type AttachmentExt = keyof typeof ATTACHMENT_TYPES

export const ATTACHMENT_TYPES_TEXT = 'PDF, JPG, PNG, HEIC, WEBP, DOCX or XLSX'
export const ATTACHMENT_TOO_LARGE_TEXT = 'The files of one message can be at most 25 MB together.'
export const TOO_MANY_ATTACHMENTS_TEXT = `A message can carry at most ${ATTACHMENTS_MAX_FILES} files.`
export const FILES_NEED_EMAIL_TEXT = 'Files go only with an e-mail to the client. Remove them or switch back.'

const NAME_MAX = 100

export function attachmentExt(name: string): AttachmentExt | null {
  const ext = /\.([A-Za-z0-9]{1,5})$/.exec(name.trim())?.[1]?.toLowerCase()
  return ext != null && Object.hasOwn(ATTACHMENT_TYPES, ext) ? (ext as AttachmentExt) : null
}

/** PDF and images open in the browser; Word and Excel files are downloaded. */
export function opensInBrowser(name: string): boolean {
  const ext = attachmentExt(name)
  return ext != null && ext !== 'docx' && ext !== 'xlsx'
}

/** Latin letters that normalisation does not split into a plain letter and an accent. */
const PLAIN_LETTERS: Record<string, string> = {
  ł: 'l', Ł: 'L', ø: 'o', Ø: 'O', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D',
  þ: 'th', Þ: 'Th', æ: 'ae', Æ: 'Ae', œ: 'oe', Œ: 'Oe', ß: 'ss', ẞ: 'SS',
}
const PLAIN_LETTERS_RE = new RegExp(`[${Object.keys(PLAIN_LETTERS).join('')}]`, 'g')

/**
 * A file name safe to store, to put in a mail and to show: no folders, no control characters, only
 * letters, digits, space and `. _ - ( )`; "Ørsta – Łosoś" becomes "Orsta Losos". Cleaning a clean name
 * changes nothing: attachmentNameOfPath() relies on it. Null when the type is not one a reply may carry.
 */
export function cleanAttachmentName(raw: string): string | null {
  const ext = attachmentExt(raw)
  if (ext == null) return null
  const base = raw.trim().split(/[\\/]/).pop() ?? ''
  const stem = base.slice(0, base.length - ext.length - 1)
    .normalize('NFKD')
    .replace(PLAIN_LETTERS_RE, letter => PLAIN_LETTERS[letter])
    .replace(/[^\p{L}\p{N} ._()-]/gu, '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\.{2,}/g, '.')
    .replace(/^[ .]+/, '')
    .slice(0, NAME_MAX - ext.length - 1)
    .replace(/[ .]+$/, '')
  return `${stem === '' ? 'file' : stem}.${ext}`
}

/** `<inquiry id>/<uuid>/<clean name>` — the only shape of a path in the bucket. */
const PATH_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/([^/]{1,100})$/

/** The name of a file of this inquiry, or null when the path is not one of this inquiry's files. */
export function attachmentNameOfPath(path: string, inquiryId: string): string | null {
  const m = PATH_RE.exec(path)
  if (m == null || m[1] !== inquiryId.toLowerCase()) return null
  return cleanAttachmentName(m[2]) === m[2] ? m[2] : null
}

/** "1.4 MB", "320 KB". */
export function fileSizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** One file kept with a message (`messages.media`). */
export interface StoredAttachment {
  type: 'file'
  path: string
  name: string
  mime: string
  size: number
}

/** The files of a stored message. Anything in `media` that is not one of ours is left out. */
export function storedAttachmentsOf(media: unknown): StoredAttachment[] {
  if (!Array.isArray(media)) return []
  return media.filter((m): m is StoredAttachment =>
    typeof m === 'object' && m != null
    && (m as StoredAttachment).type === 'file'
    && typeof (m as StoredAttachment).path === 'string'
    && typeof (m as StoredAttachment).name === 'string'
    && typeof (m as StoredAttachment).mime === 'string'
    && typeof (m as StoredAttachment).size === 'number')
}
