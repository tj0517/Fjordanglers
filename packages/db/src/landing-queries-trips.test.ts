/**
 * FA-7.07 — journal cards against the local Supabase stack (env from vitest setupFiles, whose fuse
 * aborts on a non-local URL). Reads the migration's /iceland/trips with the seed's journal
 * cards (supabase/seed.sql, FA-7.07 block): a SEED draft post, then a SEED published one.
 * FA-7.24: the seed makes the page visible so the region card and map area work in the lane.
 *
 *   ‣ the admin preview resolves only the published post (the service role would see the draft —
 *     the filter is the data layer's), so the draft's card is never drawn; RED: the draft exists.
 *   ‣ the public read returns the visible page with showOnTripsMap = true (FA-7.24).
 *   ‣ the panel's save check refuses a draft and an unknown post id, accepts the published one.
 *   ‣ the panel's dropdown lists published posts only.
 *
 * The admin guard is the real requireAdmin(): `createClient` (the cookie session) is replaced by a
 * client signed in as the seed admin. Writes nothing.
 */
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))

vi.mock('./env', () => ({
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

vi.mock('./server', async importOriginal => {
  const original = await importOriginal<typeof import('./server')>()
  return { ...original, createClient: () => adminClient() }
})

import { createServiceClient } from './server'
import { getLandingPage, getLandingPagePreview } from './landing-queries'
import { invalidLandingReferences, listLandingRefOptions } from './landing-admin'
import { saveLandingPage } from './cms/landing-write'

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
    // FA-7.24: seed makes iceland/trips visible so the region card shows in the lane dev environment.
    expect(page!.visible).toBe(true)
    expect(Object.keys(page!.refs.posts ?? {})).toEqual([PUBLISHED])
    expect(page!.refs.posts![PUBLISHED]).toMatchObject({ slug: 'seed-iceland-month-by-month', country: 'Iceland' })
    expect(page!.sections.map(s => s.type)).toEqual([
      'trip_cards', 'suggestion', 'where_when', 'guide_portraits', 'testimonial', 'step_cards', 'faq', 'cta_band', 'blog_cards',
    ])
  })

  it('the public read returns the now-visible page (FA-7.24 seed makes it visible)', async () => {
    const page = await getLandingPage('iceland', 'trips')
    expect(page).not.toBeNull()
    expect(page!.showOnTripsMap).toBe(true)
  })
})

// ─── saveLandingPage — show_on_trips_map guard (FA-7.24) ──────────────────────

/** Minimal valid payload for saveLandingPage. */
const BASE_PAYLOAD = {
  metaTitle: 'Test title for FA-7.24 guard',
  metaDescription: 'A test description long enough to pass validation checks.',
  h1: 'Test H1',
  heroDescription: '',
  heroGallery: [] as never[],
  ctaLabel: '',
  ctaHref: '',
}

/** Seed admin UUID (seed.sql line "9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01"). */
const ADMIN_ID = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'
const writer = { userId: ADMIN_ID, changed: vi.fn().mockResolvedValue(undefined) }

/** /iceland/day-trips — a normal (non-region) page not checked by other test suites. */
const NORMAL_PAGE = 'f7040000-7040-4704-8704-000000000000'

/** /iceland/trips — the Iceland region page (migration 20261210000000). */
const ICELAND_TRIPS = 'f7070000-7070-4707-8707-000000000000'

describe('saveLandingPage — show_on_trips_map guard', () => {
  // Save and restore both pages so other test files see unchanged data after this suite.
  const PAGE_COLS = 'meta_title, meta_description, h1, hero_description, hero_gallery, cta_label, cta_href, cta2_label, cta2_href, back_href, hero_style'
  let normalSnapshot: Record<string, unknown> | null = null
  let tripsSnapshot: Record<string, unknown> | null = null
  beforeAll(async () => {
    const db = createServiceClient()
    const [n, t] = await Promise.all([
      db.from('landing_pages').select(PAGE_COLS).eq('id', NORMAL_PAGE).maybeSingle(),
      db.from('landing_pages').select(PAGE_COLS).eq('id', ICELAND_TRIPS).maybeSingle(),
    ])
    normalSnapshot = n.data
    tripsSnapshot = t.data
  })
  afterAll(async () => {
    const db = createServiceClient()
    await Promise.all([
      normalSnapshot && db.from('landing_pages').update(normalSnapshot).eq('id', NORMAL_PAGE),
      tripsSnapshot && db.from('landing_pages').update(tripsSnapshot).eq('id', ICELAND_TRIPS),
    ])
  })

  it('a normal page saves when showOnTripsMap is absent (simulates fixed form after FA-7.24 fix 1)', async () => {
    const result = await saveLandingPage(writer, NORMAL_PAGE, { ...BASE_PAYLOAD })
    expect(result.success).toBe(true)
  })

  it('RED (documents the BLOCKER fixed in page-form.tsx): server rejects showOnTripsMap on a non-region page', async () => {
    const result = await saveLandingPage(writer, NORMAL_PAGE, { ...BASE_PAYLOAD, showOnTripsMap: false })
    expect(result.success).toBe(false)
    expect((result as { error: string }).error).toContain('"Show as region on /trips"')
  })

  it('rejects showOnTripsMap on the Norway hub page (kind hub, not in TRIP_REGIONS)', async () => {
    const db = createServiceClient()
    const { data } = await db.from('landing_pages').select('id').eq('hub_slug', 'norway').eq('kind', 'hub').maybeSingle()
    if (data == null) return // norway hub not in this seed — skip
    const result = await saveLandingPage(writer, data.id, { ...BASE_PAYLOAD, showOnTripsMap: true })
    expect(result.success).toBe(false)
    expect((result as { error: string }).error).toContain('"Show as region on /trips"')
  })

  it('rejects showOnTripsMap on a Patagonia experience page (kind experience, slug null — matches hub coords without kind check)', async () => {
    const db = createServiceClient()
    const { data } = await db.from('landing_pages').select('id').eq('hub_slug', 'patagonia').eq('kind', 'experience').limit(1).maybeSingle()
    if (data == null) return // no experience page in this seed — skip
    const result = await saveLandingPage(writer, data.id, { ...BASE_PAYLOAD, showOnTripsMap: true })
    expect(result.success).toBe(false)
    expect((result as { error: string }).error).toContain('"Show as region on /trips"')
  })

  it('the region page saves showOnTripsMap and the change reaches audit_log', async () => {
    const db = createServiceClient()
    // Read current value so we can restore it.
    const { data: before } = await db.from('landing_pages').select('show_on_trips_map').eq('id', ICELAND_TRIPS).maybeSingle()
    if (before == null) return // page not in this seed — skip

    const target = !before.show_on_trips_map
    const result = await saveLandingPage(writer, ICELAND_TRIPS, { ...BASE_PAYLOAD, showOnTripsMap: target })
    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.changed).toBe(true)

    const { data: after } = await db.from('landing_pages').select('show_on_trips_map').eq('id', ICELAND_TRIPS).maybeSingle()
    expect(after?.show_on_trips_map).toBe(target)

    const { data: auditRow } = await db
      .from('audit_log')
      .select('new_data')
      .eq('table_name', 'landing_pages')
      .eq('record_id', ICELAND_TRIPS)
      .order('changed_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    expect(auditRow?.new_data).toMatchObject({ show_on_trips_map: target })

    // Restore only the flag; metadata is restored by the afterAll snapshot.
    await db.from('landing_pages').update({ show_on_trips_map: before.show_on_trips_map }).eq('id', ICELAND_TRIPS)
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
