/**
 * The real local database with private buckets kept in memory (FA-A.35): CI's stack runs without
 * `storage-api`, so what decides about files is tested against this and only the bucket itself is
 * skipped there. It checks nothing by itself: a test may put in anything a bucket could be made to hold.
 */
import { createHash } from 'node:crypto'
import type { DbClient } from '../db-client'
import { createServiceClient } from '../server'

interface Held { bytes: Uint8Array; type: string }

export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

export function memoryStorage() {
  const objects = new Map<string, Held>()
  const calls: string[] = []
  /** Runs once, right after the next object is read: what somebody else does in that moment. */
  let afterRead: (() => Promise<void>) | null = null
  const missing = { data: null, error: { message: 'Object not found' } }

  const from = (bucket: string) => ({
    createSignedUploadUrl: async (path: string) => { calls.push(`sign-upload ${bucket}`); return { data: { path, token: 'test-token', signedUrl: 'x' }, error: null } },
    createSignedUrl: async (path: string, seconds: number, options?: { download?: string }) => {
      calls.push(`sign ${bucket}`)
      return objects.has(`${bucket}/${path}`)
        ? { data: { signedUrl: `https://storage.test/${bucket}/${path}?ttl=${seconds}${options?.download != null ? '&download' : ''}` }, error: null }
        : missing
    },
    download: async (path: string) => {
      calls.push(`download ${bucket}`)
      const held = objects.get(`${bucket}/${path}`)
      if (held == null) return missing
      const next = afterRead
      afterRead = null
      await next?.()
      return { data: new Blob([held.bytes as BlobPart], { type: held.type }), error: null }
    },
    upload: async (path: string, bytes: Uint8Array, { contentType }: { contentType: string }) => {
      calls.push(`upload ${bucket}`)
      objects.set(`${bucket}/${path}`, { bytes, type: contentType })
      return { data: { path }, error: null }
    },
    /** As the real one: one level, a folder without an id. */
    list: async (folder: string, { limit = 100, offset = 0 }: { limit?: number; offset?: number } = {}) => {
      const names = [...objects.keys()].filter(key => key.startsWith(`${bucket}/${folder}/`)).map(key => key.slice(`${bucket}/${folder}/`.length))
      const entries = new Map(names.sort().map(name => name.includes('/') ? [name.split('/')[0], null] : [name, name]))
      return { data: [...entries].slice(offset, offset + limit).map(([name, id]) => ({ name, id })), error: null }
    },
    remove: async (paths: string[]) => {
      calls.push(`remove ${bucket}`)
      for (const path of paths) objects.delete(`${bucket}/${path}`)
      return { data: [], error: null }
    },
  })

  const client = Object.create(createServiceClient(), { storage: { value: { from } } }) as DbClient
  return {
    client, calls,
    put: (bucket: string, path: string, bytes: Uint8Array, type: string) => { objects.set(`${bucket}/${path}`, { bytes, type }) },
    read: (bucket: string, path: string) => objects.get(`${bucket}/${path}`)?.bytes ?? null,
    pathsIn: (bucket: string) => [...objects.keys()].filter(key => key.startsWith(`${bucket}/`)).map(key => key.slice(bucket.length + 1)),
    afterNextRead: (then: () => Promise<void>) => { afterRead = then },
  }
}
