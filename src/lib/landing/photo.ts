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

const PERCENT = '(?:100|[1-9]?[0-9])(?:\\.[0-9]+)?%'

export const landingPhotoSchema = z.object({
  path: z.string()
    .min(1)
    .max(300)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/, 'path must be a relative object path')
    .refine(p => !p.split('/').includes('..') && !p.includes('//'), 'path must not contain ".." or "//"'),
  alt: z.string().max(200),
  focus: z.string().regex(new RegExp(`^${PERCENT} ${PERCENT}$`), 'focus must be "<x>% <y>%"').default('50% 50%'),
})

export type LandingPhotoData = z.infer<typeof landingPhotoSchema>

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
