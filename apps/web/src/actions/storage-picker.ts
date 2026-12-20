'use server'

/**
 * "Choose from storage" in the old panel's photo fields (the rules and the writes are shared with the new panel:
 * packages/db/src/cms/storage-picker.ts). Each action: `requireAdmin()` first, then the shared write with that
 * person's id; `siteWriter` expires this app's caches.
 */
import { requireAdmin } from '@fa/db/auth/guards'
import * as write from '@fa/db/cms/storage-picker'

export async function listPickerBuckets(...args: Parameters<typeof write.listPickerBuckets>) {
  await requireAdmin()
  return write.listPickerBuckets(...args)
}

export async function listStorageFolder(...args: Parameters<typeof write.listStorageFolder>) {
  await requireAdmin()
  return write.listStorageFolder(...args)
}

export async function copyStoragePhoto(...args: Parameters<typeof write.copyStoragePhoto>) {
  await requireAdmin()
  return write.copyStoragePhoto(...args)
}

export async function copyStoragePhotoToHub(...args: Parameters<typeof write.copyStoragePhotoToHub>) {
  await requireAdmin()
  return write.copyStoragePhotoToHub(...args)
}
