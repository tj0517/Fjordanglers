'use server'

import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { keepContentPhoto, openContentPhoto, readUploadedPhoto, removeUploadedPhoto } from '@fa/db/content-photos'
import { PHOTO_FOLDERS, UPLOADED_PHOTO_PATH } from '@fa/db/shared/content-photos'
import { checkGuideFileName, checkGuideFileSize, GUIDE_PHOTO_TYPES } from '@fa/db/shared/guides/files'
import { makePhoto, PhotoRefused } from '@/lib/photos'

// A photo of an article or a client review (FA-A.39), in two steps: a one-time address for the browser,
// then the server opens the file and stores its own copy. Only that copy's address can be saved.

type No = { ok: false; message: string }
const TRY_AGAIN: No = { ok: false, message: 'The photo was not uploaded. Please try again.' }

function failed(error: unknown): No {
  console.error('[admin/photos]', error instanceof Error ? error.message : error)
  return TRY_AGAIN
}

export async function openPhotoUpload(input: unknown): Promise<{ ok: true; path: string; token: string; contentType: string } | No> {
  await requireStaff()
  const parsed = z.strictObject({ folder: z.enum(PHOTO_FOLDERS), name: z.string().max(300), size: z.number() }).safeParse(input)
  if (!parsed.success) return TRY_AGAIN
  const name = checkGuideFileName(parsed.data.name, GUIDE_PHOTO_TYPES)
  if (!name.ok) return name
  const size = checkGuideFileSize(parsed.data.size)
  if (!size.ok) return size
  try {
    return { ok: true, ...(await openContentPhoto(parsed.data.folder, name.ext)), contentType: name.contentType }
  } catch (error) {
    return failed(error)
  }
}

export async function finishPhotoUpload(input: unknown): Promise<{ ok: true; url: string } | No> {
  await requireStaff()
  const parsed = z.strictObject({ path: z.string().regex(UPLOADED_PHOTO_PATH) }).safeParse(input)
  if (!parsed.success) return TRY_AGAIN
  const { path } = parsed.data
  try {
    const source = await readUploadedPhoto(path)
    if (source == null) return TRY_AGAIN
    try {
      const size = checkGuideFileSize(source.length)
      if (!size.ok) return size
      const photo = await makePhoto(source)
      const folder = PHOTO_FOLDERS.find(one => path.startsWith(`${one}/`))!
      return { ok: true, url: await keepContentPhoto(folder, photo.jpeg, photo) }
    } finally {
      await removeUploadedPhoto(path)
    }
  } catch (error) {
    return error instanceof PhotoRefused ? { ok: false, message: error.message } : failed(error)
  }
}
