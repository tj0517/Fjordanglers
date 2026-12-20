/**
 * The browser half of an archive upload: sends the packed export to the signed URL that `openUpload`
 * issued, and nothing else. Any other way into the bucket is refused by its RESTRICTIVE policy.
 */
import { createClient } from '../client'

export async function uploadArchiveFile(path: string, token: string, file: Blob): Promise<boolean> {
  const { error } = await createClient().storage.from('archive-uploads').uploadToSignedUrl(path, token, file, { contentType: 'application/zip' })
  if (error != null) console.error('[uploadArchiveFile]', error.message)
  return error == null
}
