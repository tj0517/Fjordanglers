/**
 * "Choose from storage" in the /admin/pages photo fields (FA-7.05, tj D4): which buckets the picker
 * may browse, and the checks a picked file must pass before it is copied into the page's folder of
 * the `landing` bucket. Pure — no client, no env.
 *
 *   - Allowlist in code: `landing`, `landscapes`, `guide-photos`, `Blog`. A bucket that is not
 *     public is refused even when it is on the list (checked on the server, against the bucket).
 *   - Listing happens only in server actions after requireAdmin(), with the service role — the
 *     browser keys cannot list any bucket (migration 20261207000000 dropped the public SELECT
 *     policies; `landing` never had one).
 *   - A picked photo is copied into `landing/<hub>/<page>/` (the per-page library, O-41) and checked
 *     against that bucket's limits: JPG, PNG or WebP by its first bytes, at most 10 MiB.
 */
import { LANDING_UPLOAD_MAX_BYTES, LANDING_UPLOAD_TYPES, type LandingUploadType } from '@fa/db/shared/landing/photo'

export const PICKER_BUCKETS = ['landing', 'landscapes', 'guide-photos', 'Blog'] as const
export type PickerBucket = (typeof PICKER_BUCKETS)[number]

export function isPickerBucket(value: unknown): value is PickerBucket {
  return typeof value === 'string' && (PICKER_BUCKETS as readonly string[]).includes(value)
}

/** A folder or object path inside a bucket: relative, no "..", no "//", printable. '' is the root. */
export function isSafeStoragePath(path: unknown, { folder }: { folder: boolean }): path is string {
  if (typeof path !== 'string' || path.length > 400) return false
  if (folder && path === '') return true
  if (!/^[^/\\\0-\x1f][^\\\0-\x1f]*$/.test(path)) return false
  const parts = path.split('/')
  return !parts.includes('..') && !parts.includes('.') && !parts.includes('')
}

/** Image name endings the picker lists (the copy checks the bytes, not the name). */
export const PICKER_IMAGE_NAME = /\.(jpe?g|png|webp)$/i

/** The type of an image by its first bytes, or null when it is not a JPG, PNG or WebP. */
export function sniffImageType(head: Uint8Array): LandingUploadType | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg'
  if (head.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => head[i] === b)) return 'image/png'
  if (head.length >= 12 && String.fromCharCode(...head.slice(0, 4)) === 'RIFF' && String.fromCharCode(...head.slice(8, 12)) === 'WEBP') return 'image/webp'
  return null
}

/** Why a file cannot be copied into `landing`, or null when it can. */
export function landingCopyRefusal(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return 'The file is empty.'
  if (bytes.length > LANDING_UPLOAD_MAX_BYTES) return 'The photo must be at most 10 MB.'
  if (sniffImageType(bytes.subarray(0, 16)) == null) return 'Use a JPG, PNG or WebP photo.'
  return null
}

export function landingExtension(type: LandingUploadType): string {
  return LANDING_UPLOAD_TYPES[type]
}
