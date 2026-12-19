/**
 * The browser half of a photo upload in /admin/pages (FA-7.02, tj 2026-12-06 option A).
 *
 * The server action `requestLandingUploadUrl` checks the admin, the file's type and size, chooses
 * the path and issues a signed upload URL for it; this sends the file to that URL and nothing else.
 * A plain browser upload into `landing` is refused by the bucket's RESTRICTIVE policies — the signed
 * token is the only way in, and it can create exactly that one object (no upsert).
 *
 * Client-side only (the browser Supabase client).
 */
import { createClient } from './client'
import { LANDING_BUCKET } from './shared/landing/photo'

export async function uploadLandingPhoto(path: string, token: string, file: File): Promise<{ error: string | null }> {
  const { error } = await createClient().storage.from(LANDING_BUCKET).uploadToSignedUrl(path, token, file, { contentType: file.type })
  if (error != null) {
    console.error('[uploadLandingPhoto]', error.message)
    return { error: 'The photo could not be uploaded. Try again, and tell a developer if it keeps happening.' }
  }
  return { error: null }
}
