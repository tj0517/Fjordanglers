/**
 * Photos of articles and client reviews added in the new panel (FA-A.39) — pure: names and shapes, no I/O.
 *
 * They live in the public bucket `guide-photos`, in `blog/` and `testimonials/`. An upload waits in the
 * folder's `upload/` until the server has opened it; what a page may use is the copy the server made,
 * upright, at most 2000 px, without the camera's data (a phone writes the place into it). The copy's
 * name says how the photo is laid beside a quote, so that nobody has to choose or send it.
 */

export const PHOTO_FOLDERS = ['blog', 'testimonials'] as const
export type PhotoFolder = (typeof PHOTO_FOLDERS)[number]
export type PhotoLayout = 'horizontal' | 'vertical'

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
export const UPLOADED_PHOTO_PATH = new RegExp(`^(?:${PHOTO_FOLDERS.join('|')})/upload/${UUID}\\.(?:jpg|jpeg|png|webp)$`)
const KEPT_PHOTO = new RegExp(`/${UUID}-(tall|wide)\\.jpg$`)

export const uploadedPhotoPath = (folder: PhotoFolder, id: string, ext: string) => `${folder}/upload/${id}.${ext}`
export const keptPhotoPath = (folder: PhotoFolder, id: string, size: { width: number; height: number }) =>
  `${folder}/${id}-${size.height >= size.width ? 'tall' : 'wide'}.jpg`

/** A file nobody has opened yet: no page may point at it. */
export const isWaitingUpload = (address: string): boolean => address.includes('/upload/')

/** A portrait (or square) photo stands beside the quote, a landscape one above it. Null: not a photo this panel stored. */
export function layoutOfPhoto(address: string): PhotoLayout | null {
  const shape = KEPT_PHOTO.exec(address)?.[1]
  if (shape == null) return null
  return shape === 'tall' ? 'vertical' : 'horizontal'
}
