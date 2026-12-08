/**
 * FA-7.07 — journal cards against the local Supabase stack (env from vitest setupFiles, whose fuse
 * aborts on a non-local URL). Reads the migration's /iceland/trips (hidden) with the seed's journal
 * cards (supabase/seed.sql, FA-7.07 block): a SEED draft post, then a SEED published one.
 *
 *   ‣ the admin preview resolves only the published post (the service role would see the draft —
 *     the filter is the data layer's), so the draft's card is never drawn; RED: the draft exists.
 *   ‣ the public read of the hidden page is null (the route answers 404).
 *   ‣ the panel's save check refuses a draft and an unknown post id, accepts the published one.
 *   ‣ the panel's dropdown lists published posts only.
 *
 * The admin guard is the real requireAdmin(): `createClient` (the cookie session) is replaced by a
 * client signed in as the seed admin. Writes nothing.
 */
import { vi, describe, it, expect } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))

vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
}))

let admin: SupabaseClient<Database> | null = null
async function adminClient(): Promise<SupabaseClient<Database>> {
  if (admin != null) return admin
  const client = createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await client.auth.signInWithPassword({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })
  if (error != null) throw new Error(`seed admin sign-in failed: ${error.message}`)
  admin = client
  return client
}

vi.mock('@/lib/supabase/server', async importOriginal => {
  const original = await importOriginal<typeof import('@/lib/supabase/server')>()
  return { ...original, createClient: () => adminClient() }
})

import { createServiceClient } from '@/lib/supabase/server'
import { getLandingPage, getLandingPagePreview } from './landing-queries'
import { invalidLandingReferences, listLandingRefOptions } from './landing-admin'

const PUBLISHED = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b701'
const DRAFT = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b702'

describe('/iceland/trips — journal cards resolve published posts only', () => {
  it('RED: the seed draft exists and the section points at it (read with the service role)', async () => {
    const db = createServiceClient()
    const { data: posts } = await db.from('blog_posts').select('id, status').in('id', [PUBLISHED, DRAFT]).order('id')
    expect(posts).toEqual([{ id: PUBLISHED, status: 'published' }, { id: DRAFT, status: 'draft' }])
    const { data: section } = await db.from('landing_sections').select('items').eq('id', 'f7070000-7070-4707-8707-000000000009').single()
    expect(section?.items).toEqual([{ post_id: DRAFT }, { post_id: PUBLISHED }])
  })

  it('the admin preview resolves the published post and not the draft', async () => {
    const page = await getLandingPagePreview('iceland', 'trips')
    expect(page).not.toBeNull()
    expect(page!.visible).toBe(false)
    expect(Object.keys(page!.refs.posts ?? {})).toEqual([PUBLISHED])
    expect(page!.refs.posts![PUBLISHED]).toMatchObject({ slug: 'seed-iceland-month-by-month', country: 'Iceland' })
    expect(page!.sections.map(s => s.type)).toEqual([
      'trip_cards', 'suggestion', 'where_when', 'guide_portraits', 'testimonial', 'step_cards', 'faq', 'cta_band', 'blog_cards',
    ])
  })

  it('the public read of the hidden page is null (404)', async () => {
    expect(await getLandingPage('iceland', 'trips')).toBeNull()
  })
})

describe('the panel — post pointers', () => {
  it('the save check refuses a draft and an unknown post, accepts the published one', async () => {
    const errors = await invalidLandingReferences([
      { kind: 'post', id: PUBLISHED, at: 'content.items.0.post_id' },
      { kind: 'post', id: DRAFT, at: 'content.items.1.post_id' },
      { kind: 'post', id: '00000000-0000-4000-8000-000000000000', at: 'content.items.2.post_id' },
    ])
    expect(errors).toEqual({
      'content.items.1.post_id': 'This article is not published — pick one from the list.',
      'content.items.2.post_id': 'This article is not published — pick one from the list.',
    })
  })

  it('the dropdown lists published posts only', async () => {
    const options = await listLandingRefOptions()
    const ids = (options.posts ?? []).map(o => o.id)
    expect(ids).toContain(PUBLISHED)
    expect(ids).not.toContain(DRAFT)
    expect(options.posts!.find(o => o.id === PUBLISHED)!.label).toBe('Iceland: SEED — When to fish in Iceland: month by month')
  })
})
