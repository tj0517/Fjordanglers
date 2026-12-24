/**
 * The browser half of putting a client's offer file into storage (FA-A.35), as for a reply's attachments
 * (FA-7.19): the server action has checked who is calling, the name, the type and the size, chosen the
 * path and issued a signed upload URL for exactly that object; this sends the file there and nothing
 * else. A plain browser upload into `client-offers` is refused by its RESTRICTIVE policy.
 *
 * Client-side only (the browser Supabase client).
 */
import { createClient } from './client'
import { CLIENT_OFFERS_BUCKET } from './shared/client-offer'

export async function uploadClientOffer(path: string, token: string, file: File, contentType: string): Promise<{ error: string | null }> {
  // The type the server decided from the name, not the browser's guess.
  const typed = file.slice(0, file.size, contentType)
  const { error } = await createClient().storage.from(CLIENT_OFFERS_BUCKET).uploadToSignedUrl(path, token, typed, { contentType })
  if (error != null) {
    console.error('[uploadClientOffer]', error.message)
    return { error: 'The file could not be uploaded. Try again.' }
  }
  return { error: null }
}
