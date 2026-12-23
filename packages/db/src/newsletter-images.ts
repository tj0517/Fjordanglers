/**
 * The bucket `newsletter-images` (FA-7.22). SERVER-ONLY: the service-role client. A file from the
 * browser comes in through a signed address for one object, issued after `requireStaff()`, and waits
 * under `upload/` until the site has looked into it and stored the copy a mail may use.
 */
import { randomUUID } from 'node:crypto'
import { createServiceClient } from './server'
import { env } from './env'
import { NEWSLETTER_IMAGES_BUCKET, newsletterImageUrl } from './shared/newsletter/images'

const bucket = () => createServiceClient().storage.from(NEWSLETTER_IMAGES_BUCKET)

export async function openImageUpload(ext: string): Promise<{ path: string; token: string }> {
  const path = `upload/${randomUUID()}.${ext}`
  const { data, error } = await bucket().createSignedUploadUrl(path, { upsert: false })
  if (error != null) throw new Error(`newsletter-images upload address failed: ${error.message}`)
  return { path: data.path, token: data.token }
}

/** The file someone uploaded, or null when it is not there. */
export async function readImage(path: string): Promise<Buffer | null> {
  const { data, error } = await bucket().download(path)
  if (error != null || data == null) return null
  return Buffer.from(await data.arrayBuffer())
}

export async function removeUpload(path: string): Promise<void> {
  const { error } = await bucket().remove([path])
  if (error != null) console.error('[newsletter] an uploaded file was not removed:', error.message)
}

/** Stores under exactly this path. The same path always holds the same picture, so an existing one is fine. */
export async function storeImage(path: string, bytes: Buffer, contentType: string): Promise<void> {
  const { error } = await bucket().upload(path, bytes, { contentType, upsert: true, cacheControl: '31536000' })
  if (error != null) throw new Error(`newsletter-images store failed: ${error.message}`)
}

export async function imageExists(path: string): Promise<boolean> {
  const { data } = await bucket().exists(path)
  return data === true
}

export const imageUrl = (path: string): string => newsletterImageUrl(env.NEXT_PUBLIC_SUPABASE_URL, path)
