/** Pictures of a newsletter (FA-7.22): what may be uploaded and how it is named. Pure, shared by the panel and the site. */
export const NEWSLETTER_IMAGES_BUCKET = 'newsletter-images'
const MAX_BYTES = 5 * 1024 * 1024
/** Over this, some mailboxes load the picture slowly: the panel says so, it does not refuse. */
export const HEAVY_BYTES = 2 * 1024 * 1024

const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }
/** `own`: the top graphic, sent exactly as uploaded. `photo`: under a title. `mail`: a picture between the texts. */
export const IMAGE_USES = ['own', 'photo', 'mail'] as const
export type ImageUse = (typeof IMAGE_USES)[number]
export const typesText = (use: ImageUse) => use === 'own' ? 'JPG, PNG or GIF, up to 5 MB' : 'JPG, PNG, GIF or WebP, up to 5 MB'

export type UploadCheck = { ok: true; ext: string; contentType: string } | { ok: false; message: string }

/** Says no early, in words. The bucket enforces type and size by itself, and the site looks into the file. */
export function checkUpload(name: string, bytes: number, use: ImageUse): UploadCheck {
  const ext = /\.([A-Za-z]{3,4})$/.exec(name.trim())?.[1]?.toLowerCase() ?? ''
  if (!Object.hasOwn(TYPES, ext) || (use === 'own' && ext === 'webp')) return { ok: false, message: `This type of file is not accepted (${typesText(use)}).` }
  if (!Number.isSafeInteger(bytes) || bytes < 1) return { ok: false, message: 'This file is empty.' }
  if (bytes > MAX_BYTES) return { ok: false, message: 'This file is larger than 5 MB.' }
  return { ok: true, ext, contentType: TYPES[ext] }
}

export const UPLOAD_PATH = /^upload\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|gif|webp)$/
/** The public address of an object, from the address of the storage. */
export const newsletterImageUrl = (supabaseUrl: string, path: string) =>
  `${new URL(supabaseUrl).origin}/storage/v1/object/public/${NEWSLETTER_IMAGES_BUCKET}/${path}`
