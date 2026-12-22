/**
 * The browser half of putting a guide's file or photo into storage (FA-A.16), the same way as a
 * reply's attachments (FA-7.19): the server action has checked who is calling, the name, the type and
 * the size, chosen the path and issued a signed upload URL for exactly that object; this sends the
 * file there and nothing else. A plain browser upload into `guide-files` is refused by its policies.
 *
 * Client-side only (the browser Supabase client).
 */
import { createClient } from './client'
import { GUIDE_FILES_BUCKET, GUIDE_PHOTOS_BUCKET } from './shared/guides/files'

export async function uploadToGuideStorage(
  target: 'file' | 'photo', path: string, token: string, file: File, contentType: string,
): Promise<{ error: string | null }> {
  const bucket = target === 'file' ? GUIDE_FILES_BUCKET : GUIDE_PHOTOS_BUCKET
  // The type the server decided from the name, not the browser's guess (empty for HEIC in some browsers).
  const typed = file.slice(0, file.size, contentType)
  const { error } = await createClient().storage.from(bucket).uploadToSignedUrl(path, token, typed, { contentType })
  if (error != null) {
    console.error('[uploadToGuideStorage]', error.message)
    return { error: 'The file could not be uploaded. Try again.' }
  }
  return { error: null }
}

/** The public address of a photo in the gallery's bucket, as the server records it. No request. */
export const guidePhotoUrl = (path: string): string =>
  createClient().storage.from(GUIDE_PHOTOS_BUCKET).getPublicUrl(path).data.publicUrl
