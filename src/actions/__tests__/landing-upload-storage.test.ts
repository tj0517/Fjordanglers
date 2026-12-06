/**
 * The photo upload of /admin/pages end to end against the local stack's Storage (FA-7.02, tj
 * 2026-12-06 option A): the real `requestLandingUploadUrl` issues a signed upload URL after the real
 * `requireAdmin()`, and a browser-equivalent client (anon key + the admin's session) uploads with it.
 *
 * Needs `storage-api`, which CI's stack does not run (`supabase start -x …,storage-api,…`) and the
 * local stack runs only for photo work (docs/05-agent-operations.md §9) — without it the file is
 * skipped, and says so. The action's own checks (non-admin, type, size, path, upsert: false) are
 * also covered without Storage in landing-actions.test.ts.
 *
 * Proven here: signed upload as admin succeeds and the photo is public by URL · the token says
 * upsert=false · a second upload with the same URL is refused (no overwrite) · a plain browser
 * upload into `landing` as admin is still refused by the RESTRICTIVE policy. Objects it creates are
 * removed afterwards.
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

import { requestLandingUploadUrl } from '@/actions/landing'
import { createServiceClient } from '@/lib/supabase/server'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const created: string[] = []

afterAll(async () => {
  if (created.length > 0) await createServiceClient().storage.from('landing').remove(created)
})

describe.skipIf(!storageUp)('landing upload via a signed URL (needs storage-api)', () => {
  it('admin: URL issued for the page folder, upload OK, upsert=false, second upload refused, plain upload refused', async () => {
    const { data: page } = await createServiceClient().from('landing_pages').select('id, hub_slug, slug').eq('hub_slug', 'iceland').eq('slug', 'example').single()
    expect(page).not.toBeNull()

    const issued = await requestLandingUploadUrl(page!.id, { contentType: 'image/png', size: PNG.length })
    if (!issued.success) throw new Error(issued.error)
    created.push(issued.path)
    expect(issued.path).toMatch(/^iceland\/example\/[0-9a-f-]{36}\.png$/)

    const claims = JSON.parse(Buffer.from(issued.token.split('.')[1]!, 'base64url').toString()) as { url: string; upsert: boolean; exp: number; iat: number }
    console.log(`[storage proof] token claims: url=${claims.url} upsert=${claims.upsert} lifetime=${claims.exp - claims.iat}s`)
    expect(claims).toMatchObject({ url: `landing/${issued.path}`, upsert: false })

    const browser = await adminSession()
    const blob = new Blob([PNG], { type: 'image/png' })

    const first = await browser.storage.from('landing').uploadToSignedUrl(issued.path, issued.token, blob, { contentType: 'image/png' })
    console.log(`[storage proof] signed upload as admin → ${first.error == null ? 'OK' : `REFUSED ${first.error.message}`}`)
    expect(first.error).toBeNull()

    const read = await fetch(issued.url)
    console.log(`[storage proof] GET public URL → HTTP ${read.status} ${read.headers.get('content-type')}`)
    expect(read.status).toBe(200)

    const second = await browser.storage.from('landing').uploadToSignedUrl(issued.path, issued.token, blob, { contentType: 'image/png', upsert: true })
    console.log(`[storage proof] same URL again (asks upsert) → ${second.error == null ? 'OK (!)' : `REFUSED ${second.error.message}`}`)
    expect(second.error?.message).toMatch(/already exists/)

    const plainPath = `iceland/example/plain-${crypto.randomUUID()}.png`
    const plain = await browser.storage.from('landing').upload(plainPath, blob, { contentType: 'image/png' })
    if (plain.error == null) created.push(plainPath)
    console.log(`[storage proof] plain browser upload as admin → ${plain.error == null ? 'OK (!)' : `REFUSED ${plain.error.message}`}`)
    expect(plain.error?.message).toMatch(/row-level security/)
  })
})

describe.runIf(!storageUp)('landing upload via a signed URL', () => {
  it.skip('skipped: storage-api is not running on the local stack (CI runs without it)', () => {})
})
