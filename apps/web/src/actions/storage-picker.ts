'use server'

/**
 * "Choose from storage" for the /admin/pages photo fields (FA-7.05, tj D4). Every action checks
 * `requireAdmin()` first, then uses the service role — the only way to list a bucket now that the
 * public SELECT policies are gone (migration 20261207000000).
 *
 *   listPickerBuckets     the allowlisted buckets that exist and are public
 *   listStorageFolder     one folder of one of them: sub-folders and image files, a page at a time
 *   copyStoragePhoto      a picked photo into the page's folder of `landing` (checked against its
 *                         limits by the file's own bytes); a photo already in that folder is used as is
 *   copyStoragePhotoToHub  the same into a hub's season-calendar folder (tj 2026-12-13)
 *
 * Nothing here writes to a table: the photo reaches a page only when the form holding it is saved
 * (and audited there). The copy never overwrites (upsert: false, a fresh name).
 */

import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { requireAdmin } from '@fa/db/auth/guards'
import { LANDING_BUCKET, LANDING_UPLOAD_MAX_BYTES } from '@fa/db/shared/landing/photo'
import { hubCalendarPhotoFolder } from '@/lib/landing/editor'
import { landingPageAddressOf, landingPhotoFolder } from '@fa/db/shared/landing/page'
import { getHubForSlug } from '@fa/db/shared/destinations'
import {
  PICKER_BUCKETS,
  PICKER_IMAGE_NAME,
  isPickerBucket,
  isSafeStoragePath,
  landingCopyRefusal,
  landingExtension,
  sniffImageType,
  type PickerBucket,
} from '@/lib/landing/storage-picker'

const IdSchema = z.uuid()
const AGAIN = 'Try again, and tell a developer if it keeps happening.'
const PICKER_PAGE_SIZE = 60

export type PickerFolder = { name: string; path: string; label: string | null }
export type PickerFile = { name: string; path: string; size: number | null }
export type PickerListing =
  | { success: true; bucket: PickerBucket; folder: string; folders: PickerFolder[]; files: PickerFile[]; more: boolean; nextOffset: number }
  | { success: false; error: string }
export type PickerCopyResult = { success: true; path: string } | { success: false; error: string }

/** Is this allowlisted bucket there and public? A private bucket is refused even on the list (D4). */
async function publicBucket(bucket: PickerBucket): Promise<boolean | 'error'> {
  const { data, error } = await createServiceClient().storage.getBucket(bucket)
  if (error != null) {
    if (/not found/i.test(error.message)) return false
    console.error('[storage picker bucket]', error.message)
    return 'error'
  }
  return data.public
}

export async function listPickerBuckets(): Promise<{ success: true; buckets: PickerBucket[] } | { success: false; error: string }> {
  await requireAdmin()
  const { data, error } = await createServiceClient().storage.listBuckets()
  if (error != null) {
    console.error('[listPickerBuckets]', error.message)
    return { success: false, error: `Storage could not be read. ${AGAIN}` }
  }
  const open = new Set((data ?? []).filter(b => b.public).map(b => b.id))
  return { success: true, buckets: PICKER_BUCKETS.filter(b => open.has(b)) }
}

export async function listStorageFolder(bucket: string, folder: string, offset = 0): Promise<PickerListing> {
  await requireAdmin()

  if (!isPickerBucket(bucket)) return { success: false, error: 'That bucket is not offered here.' }
  if (!isSafeStoragePath(folder, { folder: true })) return { success: false, error: 'Unknown folder' }
  if (!Number.isInteger(offset) || offset < 0 || offset > 100_000) return { success: false, error: 'Unknown page of results' }
  const open = await publicBucket(bucket)
  if (open === 'error') return { success: false, error: `Storage could not be read. ${AGAIN}` }
  if (!open) return { success: false, error: 'That bucket is not public, so its photos cannot be used on a page.' }

  const db = createServiceClient()
  const { data, error } = await db.storage.from(bucket).list(folder, { limit: PICKER_PAGE_SIZE + 1, offset, sortBy: { column: 'name', order: 'asc' } })
  if (error != null) {
    console.error('[listStorageFolder]', error.message)
    return { success: false, error: `The folder could not be read. ${AGAIN}` }
  }
  const entries = (data ?? []).slice(0, PICKER_PAGE_SIZE)
  const prefix = folder === '' ? '' : `${folder}/`
  const folders: PickerFolder[] = entries.filter(e => e.id == null).map(e => ({ name: e.name, path: `${prefix}${e.name}`, label: null }))
  const files: PickerFile[] = entries
    .filter(e => e.id != null && PICKER_IMAGE_NAME.test(e.name))
    .map(e => ({ name: e.name, path: `${prefix}${e.name}`, size: typeof e.metadata?.size === 'number' ? e.metadata.size : null }))

  // guide-photos keeps each guide's photos under the guide's id: name those folders.
  if (bucket === 'guide-photos' && folder === '' && folders.length > 0) {
    const ids = folders.map(f => f.name).filter(n => IdSchema.safeParse(n).success)
    if (ids.length > 0) {
      const { data: guides } = await db.from('guides').select('id, full_name').in('id', ids)
      const names = new Map((guides ?? []).map(g => [g.id, g.full_name]))
      for (const f of folders) f.label = names.get(f.name) ?? null
    }
  }
  return { success: true, bucket, folder, folders, files, more: (data ?? []).length > PICKER_PAGE_SIZE, nextOffset: offset + entries.length }
}

export async function copyStoragePhoto(pageId: string, bucket: string, path: string): Promise<PickerCopyResult> {
  await requireAdmin()

  if (!IdSchema.safeParse(pageId).success) return { success: false, error: 'Unknown page' }
  if (!isPickerBucket(bucket)) return { success: false, error: 'That bucket is not offered here.' }
  if (!isSafeStoragePath(path, { folder: false })) return { success: false, error: 'Unknown photo' }

  const db = createServiceClient()
  const { data: page, error: pageError } = await db.from('landing_pages').select('kind, hub_slug, slug, experience_id').eq('id', pageId).maybeSingle()
  if (pageError != null) {
    console.error('[copyStoragePhoto page]', pageError.message)
    return { success: false, error: `The photo could not be copied. ${AGAIN}` }
  }
  if (page == null) return { success: false, error: 'The page was not found. Reload and try again.' }
  const folder = landingPhotoFolder(landingPageAddressOf(page))
  if (folder == null) return { success: false, error: `The photo could not be copied. ${AGAIN}` }
  return copyIntoFolder(folder, bucket, path)
}

/** The same for a hub's season calendar (tj 2026-12-13): into `<hub>/_calendar/` of `landing`. */
export async function copyStoragePhotoToHub(hubSlug: string, bucket: string, path: string): Promise<PickerCopyResult> {
  await requireAdmin()

  if (typeof hubSlug !== 'string' || getHubForSlug(hubSlug) == null) return { success: false, error: 'Unknown hub' }
  if (!isPickerBucket(bucket)) return { success: false, error: 'That bucket is not offered here.' }
  if (!isSafeStoragePath(path, { folder: false })) return { success: false, error: 'Unknown photo' }
  return copyIntoFolder(hubCalendarPhotoFolder(hubSlug), bucket, path)
}

/** A picked photo into `folder` of `landing` — called only after requireAdmin() and the checks above. */
async function copyIntoFolder(folder: string, bucket: PickerBucket, path: string): Promise<PickerCopyResult> {
  const db = createServiceClient()

  // Already in this page's library: nothing to copy.
  if (bucket === LANDING_BUCKET && path.startsWith(folder) && !path.slice(folder.length).includes('/')) return { success: true, path }

  const open = await publicBucket(bucket)
  if (open === 'error') return { success: false, error: `Storage could not be read. ${AGAIN}` }
  if (!open) return { success: false, error: 'That bucket is not public, so its photos cannot be used on a page.' }

  // Refuse an oversize file by its listed size before downloading it (the bytes are checked again below).
  const slash = path.lastIndexOf('/')
  const { data: listed, error: listError } = await db.storage.from(bucket).list(slash === -1 ? '' : path.slice(0, slash), { search: path.slice(slash + 1), limit: 10 })
  if (listError != null) {
    console.error('[copyStoragePhoto list]', listError.message)
    return { success: false, error: `The photo could not be copied. ${AGAIN}` }
  }
  const entry = (listed ?? []).find(e => e.id != null && e.name === path.slice(slash + 1))
  if (entry == null) return { success: false, error: 'That photo is no longer in Storage.' }
  if (typeof entry.metadata?.size === 'number' && entry.metadata.size > LANDING_UPLOAD_MAX_BYTES) return { success: false, error: 'The photo must be at most 10 MB.' }

  const { data: blob, error: downloadError } = await db.storage.from(bucket).download(path)
  if (downloadError != null || blob == null) {
    console.error('[copyStoragePhoto download]', downloadError?.message)
    return { success: false, error: 'The photo could not be read from Storage.' }
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const refusal = landingCopyRefusal(bytes)
  if (refusal != null) return { success: false, error: refusal }
  const type = sniffImageType(bytes.subarray(0, 16))
  if (type == null) return { success: false, error: 'Use a JPG, PNG or WebP photo.' }

  const target = `${folder}${crypto.randomUUID()}.${landingExtension(type)}`
  const { error: uploadError } = await db.storage.from(LANDING_BUCKET).upload(target, bytes, { contentType: type, upsert: false, cacheControl: '31536000' })
  if (uploadError != null) {
    console.error('[copyStoragePhoto upload]', uploadError.message)
    return { success: false, error: `The photo could not be copied. ${AGAIN}` }
  }
  return { success: true, path: target }
}
