import { guidePhotoUrl, uploadToGuideStorage } from '@fa/db/guide-files-upload'
import { finishPhotoUpload, preparePhotoUpload } from '@/actions/guide-management'

/** Adds a photo to the guide's gallery the way the card does (FA-A.16); returns its address. */
export async function uploadGuidePhoto(guideId: string, file: File): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  try {
    const prepared = await preparePhotoUpload({ guideId, name: file.name, size: file.size })
    if (!prepared.ok) return prepared
    const sent = await uploadToGuideStorage('photo', prepared.path, prepared.token, file, prepared.contentType)
    if (sent.error != null) return { ok: false, message: sent.error }
    const done = await finishPhotoUpload({ guideId, path: prepared.path })
    return done.ok ? { ok: true, url: guidePhotoUrl(prepared.path) } : { ok: false, message: done.message }
  } catch {
    return { ok: false, message: 'The photo was not added. Please try again.' }
  }
}
