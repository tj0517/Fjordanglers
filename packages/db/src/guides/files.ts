/**
 * A guide's own files (private bucket `guide-files`) and photos (public bucket `guide-photos`) —
 * FA-A.16. SERVER-ONLY (the service client), and nothing here checks who is calling: the panel's
 * actions run requireStaff() first and pass the person's id as `actorId`.
 *
 * An upload is two calls around the browser: `prepare…` checks the name, type and size, chooses the
 * path and issues a signed upload URL for exactly that object; the browser sends the file there;
 * `finish…` reads what actually arrived (size, type) and only then records it — with its audit row,
 * in one database function. Anything that does not match is removed again.
 *
 * Files are read only through short-lived signed URLs, never a public one. Signed URLs and upload
 * tokens are never logged.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { createServiceClient } from '../server'
import {
  GUIDE_FILE_PREVIEW_SECONDS, GUIDE_FILE_TYPES, GUIDE_FILES_BUCKET, GUIDE_PHOTO_TYPES, GUIDE_PHOTOS_BUCKET,
  checkGuideFileName, checkGuideFileSize, guideFileNameOfPath, guideFilePath, guidePhotoObjectOfUrl, guidePhotoPath,
  isGuidePhotoPath,
} from '../shared/guides/files'
import { GuideFactError, factError } from './facts-shared'

export type PreparedUpload = { ok: true; path: string; token: string; contentType: string } | { ok: false; message: string }
export type Done = { ok: true } | { ok: false; message: string }

const NOT_ARRIVED = 'The file did not arrive. Please try again.'
const NOT_MATCHING = 'The file that arrived is not the one that was announced. Please try again.'

async function guideExists(guideId: string): Promise<boolean> {
  const { data, error } = await createServiceClient().from('guides').select('id').eq('id', guideId).maybeSingle()
  if (error != null) throw factError(error)
  return data != null
}

async function signedUpload(bucket: string, path: string, contentType: string): Promise<PreparedUpload> {
  const { data, error } = await createServiceClient().storage.from(bucket).createSignedUploadUrl(path)
  if (error != null || data == null) {
    console.error('[guides/files] signed upload failed:', error?.message ?? 'no data')
    return { ok: false, message: 'The upload could not be started. Please try again.' }
  }
  return { ok: true, path, token: data.token, contentType }
}

/** What arrived at the path: its size and type as storage recorded them, or null when nothing did. */
async function arrived(bucket: string, path: string): Promise<{ size: number; contentType: string } | null> {
  const { data, error } = await createServiceClient().storage.from(bucket).info(path)
  if (error != null || data == null) return null
  return { size: data.size ?? 0, contentType: data.contentType ?? '' }
}

async function removeObject(bucket: string, path: string): Promise<void> {
  const { error } = await createServiceClient().storage.from(bucket).remove([path])
  if (error != null) console.error(`[guides/files] could not remove an object from ${bucket}:`, error.message)
}

// ─── Files ───────────────────────────────────────────────────────────────────

export interface GuideFile {
  id: string
  path: string
  name: string
  contentType: string
  size: number
  uploadedBy: string
  createdAt: string
}

export async function listGuideFiles(guideId: string): Promise<GuideFile[]> {
  const { data, error } = await createServiceClient()
    .from('guide_files').select('id, path, name, mime_type, size_bytes, uploaded_by, created_at')
    .eq('guide_id', guideId).order('created_at').order('id')
  if (error != null) throw factError(error)
  return data.map(row => ({
    id: row.id, path: row.path, name: row.name, contentType: row.mime_type, size: row.size_bytes,
    uploadedBy: row.uploaded_by, createdAt: row.created_at,
  }))
}

export async function prepareGuideFileUpload(input: { guideId: string; name: string; size: number }): Promise<PreparedUpload> {
  const name = checkGuideFileName(input.name, GUIDE_FILE_TYPES)
  if (!name.ok) return name
  const size = checkGuideFileSize(input.size)
  if (!size.ok) return size
  if (!(await guideExists(input.guideId))) return { ok: false, message: 'This guide is not here any more.' }
  const path = guideFilePath(input.guideId, randomBytes(4).toString('hex'), name.name)
  return signedUpload(GUIDE_FILES_BUCKET, path, name.contentType)
}

/** Records the file that arrived at `path`, or removes it when it is not what the name says. */
export async function finishGuideFileUpload(input: { guideId: string; path: string; actorId: string }): Promise<Done> {
  const name = guideFileNameOfPath(input.path, input.guideId)
  if (name == null) return { ok: false, message: NOT_ARRIVED }
  const object = await arrived(GUIDE_FILES_BUCKET, input.path)
  if (object == null) return { ok: false, message: NOT_ARRIVED }

  const expected = checkGuideFileName(name, GUIDE_FILE_TYPES)
  const size = checkGuideFileSize(object.size)
  if (!expected.ok || expected.contentType !== object.contentType || !size.ok) {
    await removeObject(GUIDE_FILES_BUCKET, input.path)
    return { ok: false, message: size.ok ? NOT_MATCHING : size.message }
  }

  const { error } = await createServiceClient().rpc('guide_file_add', {
    p_guide_id: input.guideId, p_path: input.path, p_name: name, p_mime_type: object.contentType,
    p_size_bytes: object.size, p_actor: input.actorId,
  })
  if (error != null) {
    await removeObject(GUIDE_FILES_BUCKET, input.path)
    if (error.code === '23505') return { ok: true }
    throw factError(error)
  }
  return { ok: true }
}

/** A link to the file that works for a few minutes. Null when the file is not one of this guide's. */
export async function guideFilePreviewUrl(input: { guideId: string; fileId: string }): Promise<string | null> {
  const svc = createServiceClient()
  const { data: row, error } = await svc.from('guide_files').select('path, name')
    .eq('id', input.fileId).eq('guide_id', input.guideId).maybeSingle()
  if (error != null) throw factError(error)
  if (row == null) return null
  const { data, error: signError } = await svc.storage.from(GUIDE_FILES_BUCKET)
    .createSignedUrl(row.path, GUIDE_FILE_PREVIEW_SECONDS)
  if (signError != null || data == null) {
    console.error('[guides/files] preview link failed:', signError?.message ?? 'no data')
    return null
  }
  return data.signedUrl
}

/**
 * Deletes the file: first its row, its audit row and — when it was the agreement proof — the proof,
 * in one transaction; then the object. An object left behind by a failed removal is in no list.
 */
export async function deleteGuideFile(input: { guideId: string; fileId: string; actorId: string }): Promise<void> {
  const { data: path, error } = await createServiceClient().rpc('guide_file_delete', {
    p_guide_id: input.guideId, p_file_id: input.fileId, p_actor: input.actorId,
  })
  if (error != null) throw factError(error)
  await removeObject(GUIDE_FILES_BUCKET, path)
}

/** The agreement proof := this file, confirmed by this person (FA-A.10 write path). */
export async function setAgreementProofFile(input: { guideId: string; fileId: string; actorId: string }): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_file_set_proof', {
    p_guide_id: input.guideId, p_file_id: input.fileId, p_actor: input.actorId,
  })
  if (error != null) throw factError(error)
  return data
}

// ─── Photos ──────────────────────────────────────────────────────────────────

export interface GuidePhoto {
  id: string
  url: string
  createdAt: string
}

export async function listGuidePhotos(guideId: string): Promise<GuidePhoto[]> {
  const { data, error } = await createServiceClient()
    .from('guide_photos').select('id, url, created_at')
    .eq('guide_id', guideId).order('sort_order').order('created_at')
  if (error != null) throw factError(error)
  return data.map(row => ({ id: row.id, url: row.url, createdAt: row.created_at }))
}

export async function prepareGuidePhotoUpload(input: { guideId: string; name: string; size: number }): Promise<PreparedUpload> {
  const name = checkGuideFileName(input.name, GUIDE_PHOTO_TYPES)
  if (!name.ok) return name
  const size = checkGuideFileSize(input.size)
  if (!size.ok) return size
  if (!(await guideExists(input.guideId))) return { ok: false, message: 'This guide is not here any more.' }
  return signedUpload(GUIDE_PHOTOS_BUCKET, guidePhotoPath(input.guideId, randomUUID(), name.ext), name.contentType)
}

/** Adds the photo that arrived at `path` to the gallery: from now on the page builder offers it. */
export async function finishGuidePhotoUpload(input: { guideId: string; path: string; actorId: string }): Promise<Done> {
  if (!isGuidePhotoPath(input.path, input.guideId)) return { ok: false, message: NOT_ARRIVED }
  const object = await arrived(GUIDE_PHOTOS_BUCKET, input.path)
  if (object == null) return { ok: false, message: NOT_ARRIVED }

  const expected = checkGuideFileName(input.path.split('/')[1], GUIDE_PHOTO_TYPES)
  const size = checkGuideFileSize(object.size)
  if (!expected.ok || expected.contentType !== object.contentType || !size.ok) {
    await removeObject(GUIDE_PHOTOS_BUCKET, input.path)
    return { ok: false, message: size.ok ? NOT_MATCHING : size.message }
  }

  const svc = createServiceClient()
  const { data: { publicUrl } } = svc.storage.from(GUIDE_PHOTOS_BUCKET).getPublicUrl(input.path)
  const { error } = await svc.rpc('guide_photo_add', { p_guide_id: input.guideId, p_url: publicUrl, p_actor: input.actorId })
  if (error != null) {
    await removeObject(GUIDE_PHOTOS_BUCKET, input.path)
    throw factError(error)
  }
  return { ok: true }
}

export interface PhotoUse {
  kind: 'experience_hero' | 'experience_gallery' | 'guide_avatar' | 'guide_cover' | 'guide_background'
  /** The experience page's slug, or the guide's name. */
  label: string
}

/** Where the site shows this photo now: experience pages (hero, gallery) and guide profiles (avatar, cover, background). */
export async function guidePhotoUses(input: { guideId: string; photoId: string }): Promise<PhotoUse[] | null> {
  const svc = createServiceClient()
  const { data: photo, error } = await svc.from('guide_photos').select('url')
    .eq('id', input.photoId).eq('guide_id', input.guideId).maybeSingle()
  if (error != null) throw factError(error)
  if (photo == null) return null

  const [hero, gallery, avatar, cover, background] = await Promise.all([
    svc.from('experience_pages').select('slug').eq('hero_image_url', photo.url),
    svc.from('experience_pages').select('slug').contains('gallery_image_urls', [photo.url]),
    svc.from('guides').select('full_name').eq('avatar_url', photo.url),
    svc.from('guides').select('full_name').eq('cover_url', photo.url),
    svc.from('guides').select('full_name').eq('landscape_url', photo.url),
  ])
  for (const r of [hero, gallery, avatar, cover, background]) if (r.error != null) throw factError(r.error)
  return [
    ...(hero.data ?? []).map(p => ({ kind: 'experience_hero' as const, label: p.slug })),
    ...(gallery.data ?? []).map(p => ({ kind: 'experience_gallery' as const, label: p.slug })),
    ...(avatar.data ?? []).map(g => ({ kind: 'guide_avatar' as const, label: g.full_name })),
    ...(cover.data ?? []).map(g => ({ kind: 'guide_cover' as const, label: g.full_name })),
    ...(background.data ?? []).map(g => ({ kind: 'guide_background' as const, label: g.full_name })),
  ]
}

/**
 * Deletes the photo from the gallery (row + audit row in one transaction), then its object in
 * guide-photos — unless another gallery row still points at the same object. Pages that used it show
 * no image until someone picks another (tj, 2026-12-21: warn, then remove).
 */
export async function deleteGuidePhoto(input: { guideId: string; photoId: string; actorId: string }): Promise<void> {
  const svc = createServiceClient()
  const { data: url, error } = await svc.rpc('guide_photo_delete', {
    p_guide_id: input.guideId, p_photo_id: input.photoId, p_actor: input.actorId,
  })
  if (error != null) throw factError(error)
  const object = guidePhotoObjectOfUrl(url)
  if (object == null) return
  const { count, error: countError } = await svc.from('guide_photos').select('id', { count: 'exact', head: true }).eq('url', url)
  if (countError != null) throw new GuideFactError('failed', countError.message)
  if ((count ?? 0) === 0) await removeObject(GUIDE_PHOTOS_BUCKET, object)
}
