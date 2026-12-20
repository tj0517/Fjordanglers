/**
 * The browser half of attaching a file to a reply (FA-7.19).
 *
 * The server action checks who is calling, the name, the type and the size, chooses the path and
 * issues a signed upload URL for it; this sends the file to that URL and nothing else — the file
 * never passes through a server action. A plain browser upload into the bucket is refused by its
 * RESTRICTIVE policy: the signed token is the only way in, for exactly that one object.
 *
 * Client-side only (the browser Supabase client).
 */
import { createClient } from './client'
import { MESSAGE_ATTACHMENTS_BUCKET } from './shared/message-attachments'

export async function uploadMessageAttachment(path: string, token: string, file: File, contentType: string): Promise<{ error: string | null }> {
  // The type the server decided from the name, not the browser's guess (empty for HEIC in some
  // browsers): the bucket refuses anything that is not on its list.
  const typed = file.slice(0, file.size, contentType)
  const { error } = await createClient().storage.from(MESSAGE_ATTACHMENTS_BUCKET).uploadToSignedUrl(path, token, typed, { contentType })
  if (error != null) {
    console.error('[uploadMessageAttachment]', error.message)
    return { error: 'The file could not be uploaded. Try again.' }
  }
  return { error: null }
}
