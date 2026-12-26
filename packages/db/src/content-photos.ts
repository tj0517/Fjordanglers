/**
 * Storage of the photos described in `shared/content-photos.ts` (FA-A.39). SERVER-ONLY (the service
 * client); nothing here checks who is calling: the panel's action runs `requireStaff()` first.
 */
import { randomUUID } from 'node:crypto'
import { env } from './env'
import { createServiceClient } from './server'
import { keptPhotoPath, uploadedPhotoPath, type PhotoFolder } from './shared/content-photos'
import { GUIDE_PHOTOS_BUCKET } from './shared/guides/files'

const bucket = () => createServiceClient().storage.from(GUIDE_PHOTOS_BUCKET)

/** A one-time address the browser may put exactly one file under. */
export async function openContentPhoto(folder: PhotoFolder, ext: string): Promise<{ path: string; token: string }> {
  const { data, error } = await bucket().createSignedUploadUrl(uploadedPhotoPath(folder, randomUUID(), ext), { upsert: false })
  if (error != null) throw new Error(`photo upload address: ${error.message}`)
  return { path: data.path, token: data.token }
}

/** The uploaded file, or null when it did not arrive. */
export async function readUploadedPhoto(path: string): Promise<Buffer | null> {
  const { data, error } = await bucket().download(path)
  return error != null || data == null ? null : Buffer.from(await data.arrayBuffer())
}

export async function removeUploadedPhoto(path: string): Promise<void> {
  const { error } = await bucket().remove([path])
  if (error != null) console.error('[photos] an uploaded file was not removed:', error.message)
}

/** Stores the picture a page will show and returns its address. */
export async function keepContentPhoto(folder: PhotoFolder, jpeg: Buffer, size: { width: number; height: number }): Promise<string> {
  const path = keptPhotoPath(folder, randomUUID(), size)
  const { error } = await bucket().upload(path, jpeg, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' })
  if (error != null) throw new Error(`photo store: ${error.message}`)
  const address = new URL(bucket().getPublicUrl(path).data.publicUrl)
  // An article's photo has to be https or a path on the site (`blog_posts_image_url_shape`), and local
  // storage is http: there the site passes this path on to storage (apps/web/next.config.ts).
  return folder === 'blog' && isLocalStorage(env.NEXT_PUBLIC_SUPABASE_URL) ? address.pathname : address.href
}

const isLocalStorage = (url: string) => new URL(url).protocol === 'http:'
