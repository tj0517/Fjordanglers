/**
 * The browser half of putting a picture into a newsletter (FA-7.22): the server has checked who is
 * calling, the type and the size, and issued a signed address for one object. Client-side only.
 */
import { createClient } from './client'
import { NEWSLETTER_IMAGES_BUCKET } from './shared/newsletter/images'

export async function uploadNewsletterImage(path: string, token: string, file: File, contentType: string): Promise<boolean> {
  const typed = file.slice(0, file.size, contentType)
  const { error } = await createClient().storage.from(NEWSLETTER_IMAGES_BUCKET).uploadToSignedUrl(path, token, typed, { contentType })
  if (error != null) console.error('[uploadNewsletterImage]', error.message)
  return error == null
}
