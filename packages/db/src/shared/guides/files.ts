/**
 * A guide's own files and photos (FA-A.16): the rules, shared by the card (to say no early, in words)
 * and the server (which decides). Pure — no I/O.
 *
 * The private bucket `guide-files` enforces the same types and 25 MiB a file by itself; the public
 * bucket `guide-photos` takes JPG, PNG and WEBP.
 */

export const GUIDE_FILES_BUCKET = 'guide-files'
export const GUIDE_PHOTOS_BUCKET = 'guide-photos'
export const GUIDE_FILE_MAX_BYTES = 25 * 1024 * 1024
/** How long a preview link works. */
export const GUIDE_FILE_PREVIEW_SECONDS = 5 * 60

/** Extension → the content type the file is stored as. The browser's own guess is not used. */
export const GUIDE_FILE_TYPES = {
  pdf:  'application/pdf',
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  png:  'image/png',
  heic: 'image/heic',
  webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const

export const GUIDE_PHOTO_TYPES = {
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  png:  'image/png',
  webp: 'image/webp',
} as const

export const GUIDE_FILE_TYPES_TEXT = 'PDF, JPG, PNG, HEIC, WebP, DOCX or XLSX, up to 25 MB'
export const GUIDE_PHOTO_TYPES_TEXT = 'JPG, PNG or WebP, up to 25 MB'

const NAME_MAX = 100

export type FileNameCheck =
  | { ok: true; name: string; contentType: string; ext: string }
  | { ok: false; message: string }

/**
 * The name the file is stored and shown under. A name that tries to leave the folder — `..`, a slash
 * or backslash, a leading `/` or `~`, a drive letter — is refused, not repaired: it never comes from a
 * plain file picker. The rest is tidied: letters, digits, space and `. _ - ( )` only.
 */
export function checkGuideFileName(raw: string, types: Record<string, string> = GUIDE_FILE_TYPES): FileNameCheck {
  const name = raw.trim()
  if (name === '' || name.includes('..') || /[\\/]/.test(name) || /^[~]/.test(name) || /^[A-Za-z]:/.test(name) || /[\x00-\x1f]/.test(name)) {
    return { ok: false, message: 'This file name is not allowed. Rename the file and try again.' }
  }
  const ext = /\.([A-Za-z0-9]{1,5})$/.exec(name)?.[1]?.toLowerCase()
  if (ext == null || !Object.hasOwn(types, ext)) {
    return { ok: false, message: `This type of file is not accepted (${types === GUIDE_FILE_TYPES ? GUIDE_FILE_TYPES_TEXT : GUIDE_PHOTO_TYPES_TEXT}).` }
  }
  const stem = name.slice(0, name.length - ext.length - 1)
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} ._()-]/gu, '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '')
    .slice(0, NAME_MAX - ext.length - 1)
    .trim()
  return { ok: true, name: `${stem === '' ? 'file' : stem}.${ext}`, contentType: types[ext], ext }
}

export function checkGuideFileSize(bytes: number): { ok: true } | { ok: false; message: string } {
  if (!Number.isSafeInteger(bytes) || bytes < 1) return { ok: false, message: 'This file is empty.' }
  if (bytes > GUIDE_FILE_MAX_BYTES) return { ok: false, message: 'This file is larger than 25 MB.' }
  return { ok: true }
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const FILE_PATH_RE = new RegExp(`^(${UUID})/[0-9a-f]{8}-([^/]{1,100})$`)
const PHOTO_PATH_RE = new RegExp(`^(${UUID})/${UUID}\\.(jpg|jpeg|png|webp)$`)

/** `<guide id>/<8 hex>-<clean name>`: the only shape of a path in guide-files. */
export function guideFilePath(guideId: string, random8: string, cleanName: string): string {
  return `${guideId.toLowerCase()}/${random8}-${cleanName}`
}

/** The file's name when the path is one of this guide's files, null otherwise. */
export function guideFileNameOfPath(path: string, guideId: string): string | null {
  const m = FILE_PATH_RE.exec(path)
  if (m == null || m[1] !== guideId.toLowerCase()) return null
  const check = checkGuideFileName(m[2])
  return check.ok && check.name === m[2] ? m[2] : null
}

/** `<guide id>/<uuid>.<ext>` in guide-photos. */
export function guidePhotoPath(guideId: string, uuid: string, ext: string): string {
  return `${guideId.toLowerCase()}/${uuid}.${ext}`
}

export function isGuidePhotoPath(path: string, guideId: string): boolean {
  const m = PHOTO_PATH_RE.exec(path)
  return m != null && m[1] === guideId.toLowerCase()
}

/** The object of a public guide-photos URL (any host), or null when the URL is not one. */
export function guidePhotoObjectOfUrl(url: string): string | null {
  const marker = `/storage/v1/object/public/${GUIDE_PHOTOS_BUCKET}/`
  const at = url.indexOf(marker)
  if (at === -1) return null
  const path = decodeURIComponent(url.slice(at + marker.length).split('?')[0])
  return path === '' || path.includes('..') ? null : path
}

/** "1.4 MB", "320 KB". */
export function fileSizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
