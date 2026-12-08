/**
 * "Choose from storage" (FA-7.05, tj D4) against the local stack: the real `requireAdmin` with a
 * client signed in as a seed user, the real service client and Storage.
 *
 * Without Storage (CI's stack runs without `storage-api`): every action refuses an angler and a
 * signed-out caller before anything else (red proof), and refuses buckets off the allowlist and
 * unsafe paths. With Storage (local, for this task): the allowlisted buckets that are public are
 * listed; a private bucket on the allowlist is refused (red proof); listing a folder works for the
 * admin; a picked JPG is copied into the page's folder of `landing` with the same bytes; a file that
 * is not an image (whatever its name says), and one over 10 MiB, are refused (red proofs); a photo
 * already in the page's folder is used as is. Objects and buckets it creates are removed afterwards.
 */
import { vi, describe, it, expect, beforeEach, afterAll } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { isSafeStoragePath, landingCopyRefusal, sniffImageType } from '@/lib/landing/storage-picker'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!
const storageUp = await fetch(`${URL_}/storage/v1/status`).then(r => r.ok, () => false)

const h = vi.hoisted(() => ({ as: 'admin' as 'admin' | 'angler' | 'anon' }))
vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: <T,>(fn: T) => fn }))

const ACCOUNTS = {
  admin:  { email: 'admin@seed.test',  password: 'seed-admin-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const
const signedIn: Partial<Record<'admin' | 'angler', SupabaseClient<Database>>> = {}
async function sessionClient(who: 'admin' | 'angler' | 'anon'): Promise<SupabaseClient<Database>> {
  const client = createSupabase<Database>(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
  if (who === 'anon') return client
  const cached = signedIn[who]
  if (cached != null) return cached
  const { error } = await client.auth.signInWithPassword(ACCOUNTS[who])
  if (error != null) throw new Error(`seed sign-in failed for ${who}: ${error.message}`)
  signedIn[who] = client
  return client
}
vi.mock('@/lib/supabase/server', async importOriginal => {
  const original = await importOriginal<typeof import('@/lib/supabase/server')>()
  return { ...original, createClient: async () => sessionClient(h.as) }
})

import { copyStoragePhoto, listPickerBuckets, listStorageFolder } from '@/actions/storage-picker'
import { UnauthorizedError } from '@/lib/auth/guards'
import { createServiceClient } from '@/lib/supabase/server'

const DAY_TRIPS = 'f7040000-7040-4704-8704-000000000000'
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7), Buffer.from([0xff, 0xd9])])
const svc = () => createServiceClient()
const cleanupLanding: string[] = []
const cleanupGuidePhotos: string[] = []
const bucketsMade: string[] = []

beforeEach(() => { h.as = 'admin' })
afterAll(async () => {
  if (cleanupLanding.length > 0) await svc().storage.from('landing').remove(cleanupLanding)
  if (cleanupGuidePhotos.length > 0) await svc().storage.from('guide-photos').remove(cleanupGuidePhotos)
  for (const b of bucketsMade) {
    await svc().storage.emptyBucket(b)
    await svc().storage.deleteBucket(b)
  }
})

describe('rules (pure)', () => {
  it('paths: relative, no "..", no "//", no leading slash', () => {
    expect(isSafeStoragePath('', { folder: true })).toBe(true)
    expect(isSafeStoragePath('', { folder: false })).toBe(false)
    expect(isSafeStoragePath('a/b.jpg', { folder: false })).toBe(true)
    for (const bad of ['../x.jpg', 'a/../b.jpg', '/a.jpg', 'a//b.jpg', 'a/', 'a\\b.jpg', './a.jpg']) {
      expect(isSafeStoragePath(bad, { folder: false }), bad).toBe(false)
    }
  })
  it('type by first bytes, size limit', () => {
    expect(sniffImageType(JPG)).toBe('image/jpeg')
    expect(sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull()
    expect(landingCopyRefusal(Buffer.from('not an image'))).toBe('Use a JPG, PNG or WebP photo.')
    expect(landingCopyRefusal(new Uint8Array(10 * 1024 * 1024 + 1))).toBe('The photo must be at most 10 MB.')
    expect(landingCopyRefusal(JPG)).toBeNull()
  })
})

describe('only an admin (red proof)', () => {
  for (const who of ['angler', 'anon'] as const) {
    it(`${who}: listing buckets, listing a folder and copying are refused`, async () => {
      h.as = who
      await expect(listPickerBuckets()).rejects.toBeInstanceOf(UnauthorizedError)
      await expect(listStorageFolder('guide-photos', '')).rejects.toBeInstanceOf(UnauthorizedError)
      await expect(copyStoragePhoto(DAY_TRIPS, 'guide-photos', 'x.jpg')).rejects.toBeInstanceOf(UnauthorizedError)
    })
  }
})

describe('admin: input refused before Storage is touched (red proof)', () => {
  it('a bucket off the allowlist, an unsafe path', async () => {
    expect(await listStorageFolder('offer-photos', '')).toEqual({ success: false, error: 'That bucket is not offered here.' })
    expect(await listStorageFolder('videos', '')).toEqual({ success: false, error: 'That bucket is not offered here.' })
    expect(await listStorageFolder('guide-photos', '../landing')).toEqual({ success: false, error: 'Unknown folder' })
    expect(await copyStoragePhoto(DAY_TRIPS, 'offer-photos', 'a.jpg')).toEqual({ success: false, error: 'That bucket is not offered here.' })
    expect(await copyStoragePhoto(DAY_TRIPS, 'guide-photos', '../x.jpg')).toEqual({ success: false, error: 'Unknown photo' })
  })
})

describe.skipIf(!storageUp)('with Storage (needs storage-api)', () => {
  it('lists only allowlisted buckets that are public; a private one on the list is refused (red proof)', async () => {
    const { error } = await svc().storage.createBucket('Blog', { public: false })
    if (error == null) bucketsMade.push('Blog')
    const buckets = await listPickerBuckets()
    expect(buckets).toEqual({ success: true, buckets: ['landing', 'guide-photos'] })
    expect(await listStorageFolder('Blog', '')).toEqual({ success: false, error: 'That bucket is not public, so its photos cannot be used on a page.' })
    expect(await copyStoragePhoto(DAY_TRIPS, 'Blog', 'a.jpg')).toEqual({ success: false, error: 'That bucket is not public, so its photos cannot be used on a page.' })
  })

  it('admin lists a folder; a picked JPG is copied into the page folder with the same bytes', async () => {
    const src = `fa705-picker/${crypto.randomUUID()}.jpg`
    cleanupGuidePhotos.push(src)
    const { error } = await svc().storage.from('guide-photos').upload(src, JPG, { contentType: 'image/jpeg', upsert: false })
    if (error != null) throw new Error(error.message)

    const listing = await listStorageFolder('guide-photos', 'fa705-picker')
    expect(listing).toMatchObject({ success: true, folders: [], files: [{ path: src }] })

    const copied = await copyStoragePhoto(DAY_TRIPS, 'guide-photos', src)
    if (!copied.success) throw new Error(copied.error)
    cleanupLanding.push(copied.path)
    expect(copied.path).toMatch(/^iceland\/day-trips\/[0-9a-f-]{36}\.jpg$/)
    const { data } = await svc().storage.from('landing').download(copied.path)
    expect(Buffer.from(await data!.arrayBuffer()).equals(JPG)).toBe(true)

    // Already in the page's folder: used as is, no second copy.
    expect(await copyStoragePhoto(DAY_TRIPS, 'landing', copied.path)).toEqual({ success: true, path: copied.path })
  })

  it('a file that is not an image, whatever its name, and one over 10 MiB are refused; nothing lands in `landing` (red proof)', async () => {
    const { data: before } = await svc().storage.from('landing').list('iceland/day-trips', { limit: 1000 })
    const fake = `fa705-picker/${crypto.randomUUID()}.jpg`
    const big = `fa705-picker/${crypto.randomUUID()}.jpg`
    cleanupGuidePhotos.push(fake, big)
    await svc().storage.from('guide-photos').upload(fake, Buffer.from('<html>not a photo</html>'), { contentType: 'image/jpeg' })
    await svc().storage.from('guide-photos').upload(big, Buffer.concat([JPG, Buffer.alloc(10 * 1024 * 1024)]), { contentType: 'image/jpeg' })

    expect(await copyStoragePhoto(DAY_TRIPS, 'guide-photos', fake)).toEqual({ success: false, error: 'Use a JPG, PNG or WebP photo.' })
    expect(await copyStoragePhoto(DAY_TRIPS, 'guide-photos', big)).toEqual({ success: false, error: 'The photo must be at most 10 MB.' })
    const { data: after } = await svc().storage.from('landing').list('iceland/day-trips', { limit: 1000 })
    expect((after ?? []).length).toBe((before ?? []).length)
  })
})
