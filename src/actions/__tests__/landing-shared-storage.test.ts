/**
 * FA-7.12 — the photo copies of "Save as shared" and "Detach" against the local stack's Storage.
 *
 * Needs `storage-api`, which CI's stack does not run — without it the file is skipped, and says so
 * (the landing-upload-storage.test.ts pattern). Without Storage, landing-shared-actions.test.ts proves
 * which file is copied where.
 *
 * Proven here: "Save as shared" copies the page's photo into shared/<id>/ (a real object) · "Detach"
 * on another page copies it into that page's folder · after the shared section is deleted, the
 * detached page's photo is still in Storage and its section still points at it, and the original
 * page's photo is untouched. Objects, rows and audit rows it creates are removed afterwards.
 */
import { vi, describe, it, expect, afterAll } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!
const storageUp = await fetch(`${URL_}/storage/v1/status`).then(r => r.ok, () => false)

vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: <T,>(fn: T) => fn }))

let admin: SupabaseClient<Database> | null = null
async function adminSession(): Promise<SupabaseClient<Database>> {
  if (admin != null) return admin
  const client = createSupabase<Database>(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })
  if (error != null) throw new Error(`seed sign-in failed: ${error.message}`)
  admin = client
  return client
}

vi.mock('@/lib/supabase/server', async importOriginal => {
  const original = await importOriginal<typeof import('@/lib/supabase/server')>()
  return { ...original, createClient: adminSession }
})

import { addSharedSectionToPage, deleteLandingSection, deleteSharedSection, detachSharedSection, saveSectionAsShared } from '@/actions/landing'
import { createServiceClient } from '@/lib/supabase/server'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const HUB = 'iceland'
const SLUGS = ['fa712s-one', 'fa712s-two']
const objects: string[] = []
const pageIds: string[] = []
const sharedIds: string[] = []
const svc = () => createServiceClient()

async function exists(path: string): Promise<boolean> {
  const { data } = await svc().storage.from('landing').download(path)
  return data != null
}

afterAll(async () => {
  const db = svc()
  if (pageIds.length > 0) {
    const { data: sections } = await db.from('landing_sections').select('id').in('page_id', pageIds)
    await db.from('audit_log').delete().in('record_id', [...pageIds, ...(sections ?? []).map(s => s.id)])
    await db.from('landing_sections').delete().in('page_id', pageIds)
    await db.from('landing_pages').delete().in('id', pageIds)
  }
  if (sharedIds.length > 0) {
    await db.from('audit_log').delete().in('record_id', sharedIds)
    await db.from('landing_shared_sections').delete().in('id', sharedIds)
  }
  if (objects.length > 0) await db.storage.from('landing').remove(objects)
})

describe.skipIf(!storageUp)('shared-section photo copies (needs storage-api)', () => {
  it('save as shared → detach elsewhere → delete shared: the detached page keeps its own photo', async () => {
    const db = svc()
    await db.from('landing_pages').delete().eq('hub_slug', HUB).in('slug', SLUGS)
    for (const slug of SLUGS) {
      const { data, error } = await db.from('landing_pages').insert({ hub_slug: HUB, slug, meta_title: slug, meta_description: 'FA-7.12 storage test', h1: slug, visible: true }).select('id').single()
      if (error != null) throw new Error(error.message)
      pageIds.push(data.id)
    }
    const original = `${HUB}/fa712s-one/original.png`
    const { error: upError } = await db.storage.from('landing').upload(original, PNG, { contentType: 'image/png', upsert: true })
    if (upError != null) throw new Error(upError.message)
    objects.push(original)

    const { data: own, error } = await db.from('landing_sections').insert({
      page_id: pageIds[0]!, type: 'rich_text', position: 0, heading: 'Shared soon', body: 'Text.', photos: [{ path: original, alt: 'A river', focus: '50% 50%' }],
    }).select('id').single()
    if (error != null) throw new Error(error.message)

    const shared = await saveSectionAsShared(own.id, 'FA-7.12 storage test')
    if (!shared.success) throw new Error(shared.error)
    const sharedId = shared.sharedSectionId!
    sharedIds.push(sharedId)
    const { data: sharedRow } = await db.from('landing_shared_sections').select('photos').eq('id', sharedId).single()
    const sharedPath = (sharedRow?.photos as { path: string }[])[0]!.path
    objects.push(sharedPath)
    expect(sharedPath).toMatch(new RegExp(`^shared/${sharedId}/[0-9a-f-]{36}\\.png$`))
    expect(await exists(sharedPath)).toBe(true)

    const added = await addSharedSectionToPage(pageIds[1]!, sharedId)
    if (!added.success) throw new Error(added.error)
    const detached = await detachSharedSection(added.sectionId!)
    if (!detached.success) throw new Error(detached.error)
    const { data: detachedRow } = await db.from('landing_sections').select('photos').eq('id', added.sectionId!).single()
    const ownPath = (detachedRow?.photos as { path: string }[])[0]!.path
    objects.push(ownPath)
    expect(ownPath).toMatch(/^iceland\/fa712s-two\/[0-9a-f-]{36}\.png$/)
    expect(await exists(ownPath)).toBe(true)

    expect(await deleteLandingSection(own.id)).toMatchObject({ success: true })
    expect(await deleteSharedSection(sharedId)).toEqual({ success: true, changed: true })

    expect(await exists(ownPath)).toBe(true)
    expect(await exists(original)).toBe(true)
    const { data: still } = await db.from('landing_sections').select('photos, shared_section_id').eq('id', added.sectionId!).single()
    expect(still).toEqual({ shared_section_id: null, photos: [{ path: ownPath, alt: 'A river', focus: '50% 50%' }] })
  })
})
