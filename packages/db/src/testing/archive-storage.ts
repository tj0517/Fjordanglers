/**
 * Uploads of the import tests (FA-A.13). CI's stack runs without `storage-api`; there the file stays in
 * memory and everything after it (database, matching, deduplication) is still the real thing. Tests of
 * the bucket itself are skipped there, with `it.skipIf(!storageUp)`.
 *
 * Must not import `archive/store`: the tests use this file to replace parts of that module.
 */
import { createServiceClient } from '../server'
import { createAnonTestClient } from './anon-client'

export const storageUp = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''}/storage/v1/status`).then(r => r.ok, () => false)

const files = new Map<string, Uint8Array>()

const inMemory = {
  async openUpload(fileName: string, actorId: string) {
    const importId = crypto.randomUUID()
    const path = `${importId}.zip`
    const { error } = await createServiceClient().from('archive_imports').insert({ id: importId, file_name: fileName, imported_by: actorId, storage_path: path })
    if (error != null) throw new Error(error.message)
    return { importId, path, token: '' }
  },
  async takeUpload(importId: string, path: string) {
    const bytes = files.get(path) ?? null
    files.delete(path)
    const { error } = await createServiceClient().from('archive_imports').update({ storage_path: null }).eq('id', importId)
    if (error != null) throw new Error(error.message)
    return bytes
  },
}

/** For `vi.mock('@fa/db/archive/store', …)`: the real module, without Storage where there is none. */
export const storeForTests = <T extends object>(real: T): T => (storageUp ? real : { ...real, ...inMemory })

/** The browser's half: the packed file goes to the signed URL with the publishable key. */
export async function sendFile({ path, token }: { path: string; token: string }, packed: Blob): Promise<void> {
  if (!storageUp) {
    files.set(path, new Uint8Array(await packed.arrayBuffer()))
    return
  }
  const send = () => createAnonTestClient().storage.from('archive-uploads').uploadToSignedUrl(path, token, packed, { contentType: 'application/zip' })
  let { error } = await send()
  // The local Storage keeps files on disk and removes a folder with its last file, also while another
  // test is writing into it.
  if (error?.message === 'No such file or directory') ({ error } = await send())
  if (error != null) throw new Error(`upload: ${error.message}`)
}
