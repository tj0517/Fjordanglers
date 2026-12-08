/**
 * The one photo shape of pages built from sections (FA-7.01): every photo on such a page — hero
 * gallery, section photos, photos inside `items` — is stored as `{ path, alt, focus }`.
 *
 *   path   object path inside the Storage bucket `landing` (no leading slash, no `..`)
 *   alt    alt text; '' marks a decorative photo
 *   focus  CSS object-position as two percentages, "50% 50%" = centre — the crop point the admin
 *          sets with "Podmień zdjęcie" (FA-7.02)
 *
 * The database only checks that the columns are JSON arrays of bounded length; the element shape
 * is checked here, on read. A photo that fails is dropped from its list and logged — one bad
 * entry must not take the page down.
 */
import { z } from 'zod'

export const LANDING_BUCKET = 'landing'

/**
 * What the panel lets an admin upload (FA-7.02) — the bucket's own limits (migration
 * 20261127010000: 10 MiB, jpeg/png/webp) checked again on the server before an upload URL is issued,
 * so a refused file is refused with a sentence, not with a storage error after the upload.
 */
export const LANDING_UPLOAD_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const
export type LandingUploadType = keyof typeof LANDING_UPLOAD_TYPES
export const LANDING_UPLOAD_MAX_BYTES = 10 * 1024 * 1024

/** A plan's offer PDF (design pass 9; migration 20261212000100 adds the type to the bucket). */
export const LANDING_PDF_TYPE = 'application/pdf'

/** An object path in the `landing` bucket: relative, no "..", no "//". */
export const landingObjectPathSchema = z.string()
  .min(1)
  .max(300)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/, 'path must be a relative object path')
  .refine(p => !p.split('/').includes('..') && !p.includes('//'), 'path must not contain ".." or "//"')

const PERCENT = '(?:100|[1-9]?[0-9])(?:\\.[0-9]+)?%'

const landingPhotoSchema = z.object({
  path: z.string()
    .min(1)
    .max(300)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/, 'path must be a relative object path')
    .refine(p => !p.split('/').includes('..') && !p.includes('//'), 'path must not contain ".." or "//"'),
  alt: z.string().max(200),
  focus: z.string().regex(new RegExp(`^${PERCENT} ${PERCENT}$`), 'focus must be "<x>% <y>%"').default('50% 50%'),
})

type LandingPhotoData = z.infer<typeof landingPhotoSchema>

/**
 * A photo as the panel saves it (FA-7.02): the same shape, but `alt` is required — every photo a
 * person puts on a page gets its description (task FA-7.02). Read stays lenient (`alt: ''` from
 * older data still renders); write is strict. Section type schemas use this one for their photo
 * fields, and the `x-widget: photo` mark is how the generated form knows to draw a photo picker.
 */
export const landingPhotoInputSchema = landingPhotoSchema
  .extend({ alt: z.string().trim().min(1, 'Describe the photo (alt text) — it is required').max(200) })
  .meta({ 'x-widget': 'photo' })


/** A photo ready to render: the stored fields plus its public URL. */
export type LandingPhoto = LandingPhotoData & { url: string }

/** Public URL of an object in the `landing` bucket (public by URL, no listing — tj 2026-12-06). */
export function landingPhotoUrl(supabaseUrl: string, path: string): string {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  return new URL(`/storage/v1/object/public/${LANDING_BUCKET}/${encoded}`, supabaseUrl).href
}

/**
 * A JSON value from a `photos`-like column → the photos that pass the schema, with URLs. Anything
 * that is not an array yields []; each failing element is logged under `where` and dropped.
 */
export function parseLandingPhotos(value: unknown, supabaseUrl: string, where: string): LandingPhoto[] {
  if (!Array.isArray(value)) {
    console.error(`[landing] ${where}: photos is not an array — ignored`)
    return []
  }
  return value.flatMap((raw, i) => {
    const parsed = landingPhotoSchema.safeParse(raw)
    if (!parsed.success) {
      console.error(`[landing] ${where}: photo ${i} dropped — ${parsed.error.issues.map(x => x.message).join('; ')}`)
      return []
    }
    return [{ ...parsed.data, url: landingPhotoUrl(supabaseUrl, parsed.data.path) }]
  })
}
