/**
 * Integration test for the water map actions (FA-7.05) against the local Supabase stack — the
 * landing-actions.test.ts harness: the real `requireAdmin` with a client signed in as a seed user,
 * the real service client, the real catalog file (packages/db/data/map/iceland-catalog.json).
 *
 * The test works on its own hidden page `iceland/fa705-test` and removes it, the waters it created
 * and their audit rows. Þingvallavatn is on day-trips already (migration 20261207010000): adding it
 * here must reuse that row, not copy it.
 *
 * Red proofs (each refusal asserted, and the rows read back to show nothing changed):
 *   an angler and a signed-out caller on every action · a ref that is not in the catalog · a ref
 *   that is not an OSM key · a guide that does not exist · a photo from another page's folder ·
 *   a water that is not on the page · anon reads no water of a hidden page (RLS)
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@fa/db/database.types'

const h = vi.hoisted(() => ({
  as: 'admin' as 'admin' | 'angler' | 'anon',
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('next/cache', () => ({
  updateTag: h.updateTag,
  revalidateTag: vi.fn(),
  revalidatePath: h.revalidatePath,
  unstable_cache: <T,>(fn: T) => fn,
}))

const ACCOUNTS = {
  admin:  { email: 'admin@seed.test',  password: 'seed-admin-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const

const signedIn: Partial<Record<'admin' | 'angler', SupabaseClient<Database>>> = {}

function anonClient(): SupabaseClient<Database> {
  return createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function sessionClient(who: 'admin' | 'angler' | 'anon'): Promise<SupabaseClient<Database>> {
  if (who === 'anon') return anonClient()
  const cached = signedIn[who]
  if (cached != null) return cached
  const client = anonClient()
  const { error } = await client.auth.signInWithPassword(ACCOUNTS[who])
  if (error != null) throw new Error(`seed sign-in failed for ${who}: ${error.message}`)
  signedIn[who] = client
  return client
}

vi.mock('@fa/db/server', async importOriginal => {
  const original = await importOriginal<typeof import('@fa/db/server')>()
  return { ...original, createClient: async () => sessionClient(h.as) }
})

import { addWaterToPage, moveWaterOnPage, removeWaterFromPage, saveMapWater, searchWaterCatalog } from '@/actions/map-waters'
import { UnauthorizedError } from '@fa/db/auth/guards'
import { changePageAddress } from '@fa/db/cms/hub-page-write'
import { createServiceClient } from '@fa/db/server'

const HUB = 'iceland'
const SLUG = 'fa705-test'
const THINGVALLAVATN = { ref: 'relation/37637', id: 'f7050000-7050-4705-8705-000000000001' }
const TUNGUFLJOT = 'relation/16271564'
const SOG = 'relation/9540496'
const JON = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'
const NO_SUCH_GUIDE = '00000000-0000-4000-8000-00000000f705'
const svc = () => createServiceClient()
let pageId = ''
const created: string[] = []

const photo = (folder: string, name: string) => ({ path: `${folder}/${name}.jpg`, alt: 'A river at dawn', focus: '50% 50%' })

async function links(): Promise<{ water_id: string; position: number }[]> {
  const { data, error } = await svc().from('map_water_pages').select('water_id, position').eq('page_id', pageId).order('position')
  if (error != null) throw new Error(`read links: ${error.message}`)
  return data ?? []
}

async function snapshot(): Promise<string> {
  const { data: waters } = await svc().from('map_waters').select('id, osm_ref, name, description, photos, guide_ids').order('osm_ref')
  return JSON.stringify({ links: await links(), waters })
}

async function cleanup() {
  const { data } = await svc().from('landing_pages').select('id').eq('hub_slug', HUB).eq('slug', SLUG).maybeSingle()
  if (data != null) {
    await svc().from('audit_log').delete().like('table_name', 'map_water%').or(`old_data->>page_id.eq.${data.id},new_data->>page_id.eq.${data.id}`)
    await svc().from('landing_pages').delete().eq('id', data.id)
  }
  const { data: mine } = await svc().from('map_waters').select('id').eq('osm_ref', TUNGUFLJOT)
  const ids = [...created, ...(mine ?? []).map(w => w.id)]
  if (ids.length > 0) {
    await svc().from('audit_log').delete().in('record_id', ids)
    await svc().from('map_waters').delete().in('id', ids)
  }
}

beforeAll(async () => {
  await cleanup()
  const { data, error } = await svc().from('landing_pages').insert({
    hub_slug: HUB, slug: SLUG, meta_title: 'FA-7.05 test', meta_description: 'A page the FA-7.05 tests own.', h1: 'Test',
  }).select('id').single()
  if (error != null) throw new Error(`insert test page: ${error.message}`)
  pageId = data.id
})
afterAll(cleanup)
beforeEach(() => {
  h.as = 'admin'
  h.updateTag.mockClear()
  h.revalidatePath.mockClear()
})

describe('only an admin', () => {
  for (const who of ['angler', 'anon'] as const) {
    it(`${who}: every action is refused before anything is read or written (red proof)`, async () => {
      const before = await snapshot()
      h.as = who
      await expect(searchWaterCatalog(pageId, 'sog')).rejects.toBeInstanceOf(UnauthorizedError)
      await expect(addWaterToPage(pageId, SOG)).rejects.toBeInstanceOf(UnauthorizedError)
      await expect(removeWaterFromPage(pageId, THINGVALLAVATN.id)).rejects.toBeInstanceOf(UnauthorizedError)
      await expect(moveWaterOnPage(pageId, THINGVALLAVATN.id, 'up')).rejects.toBeInstanceOf(UnauthorizedError)
      await expect(saveMapWater(pageId, THINGVALLAVATN.id, { name: 'x', description: '', photos: [], guideIds: [] })).rejects.toBeInstanceOf(UnauthorizedError)
      h.as = 'admin'
      expect(await snapshot()).toBe(before)
      expect(h.updateTag).not.toHaveBeenCalled()
    })
  }
})

describe('search', () => {
  it('finds a water without accents or Icelandic letters, with its nearest town and a preview', async () => {
    const result = await searchWaterCatalog(pageId, 'thingvallavatn')
    expect(result.success).toBe(true)
    if (!result.success) return
    const hit = result.hits.find(x => x.ref === THINGVALLAVATN.ref)
    expect(hit).toMatchObject({ name: 'Þingvallavatn', kind: 'lake', onPage: false })
    expect(hit?.town).not.toBe('')
    expect(hit?.preview.area).toMatch(/^M[\d. L]+Z/)
  })

  it('one letter is not a search', async () => {
    expect(await searchWaterCatalog(pageId, 'a')).toEqual({ success: true, hits: [] })
  })
})

describe('add, move, remove', () => {
  it('a water already on another page is reused, not copied', async () => {
    const { count: before } = await svc().from('map_waters').select('id', { count: 'exact', head: true })
    const result = await addWaterToPage(pageId, THINGVALLAVATN.ref)
    expect(result).toEqual({ success: true, changed: true, waterId: THINGVALLAVATN.id })
    const { count: after } = await svc().from('map_waters').select('id', { count: 'exact', head: true })
    expect(after).toBe(before)
    expect(await links()).toEqual([{ water_id: THINGVALLAVATN.id, position: 0 }])
    expect(h.updateTag).toHaveBeenCalledWith('landing')
    expect(h.revalidatePath).toHaveBeenCalledWith(`/${HUB}/${SLUG}/waters`)
  })

  it('a new water copies its geometry from the catalog and is audited', async () => {
    const result = await addWaterToPage(pageId, TUNGUFLJOT)
    expect(result).toMatchObject({ success: true, changed: true })
    if (!result.success || result.waterId == null) return
    created.push(result.waterId)
    const { data: row } = await svc().from('map_waters').select('osm_ref, osm_name, name, kind, geometry').eq('id', result.waterId).single()
    expect(row).toMatchObject({ osm_ref: TUNGUFLJOT, osm_name: 'Tungufljót', name: 'Tungufljót', kind: 'river' })
    expect(row?.geometry).toMatchObject({ type: 'GeometryCollection' })
    expect((await links()).map(l => l.water_id)).toEqual([THINGVALLAVATN.id, result.waterId])
    const { data: audit } = await svc().from('audit_log').select('table_name, operation').eq('record_id', result.waterId).order('changed_at')
    expect(audit).toEqual([
      { table_name: 'map_waters', operation: 'INSERT' },
      { table_name: 'map_water_pages', operation: 'INSERT' },
    ])
  })

  it('adding a water that is already on the page changes nothing', async () => {
    const before = await snapshot()
    expect(await addWaterToPage(pageId, THINGVALLAVATN.ref)).toEqual({ success: true, changed: false, waterId: THINGVALLAVATN.id })
    expect(await snapshot()).toBe(before)
  })

  it('a ref that is not in the catalog, or not an OSM key, is refused (red proof)', async () => {
    const before = await snapshot()
    expect(await addWaterToPage(pageId, 'way/1')).toEqual({ success: false, error: 'That water is not in the catalog.' })
    expect(await addWaterToPage(pageId, 'node/5; drop table')).toEqual({ success: false, error: 'Unknown water' })
    expect(await snapshot()).toBe(before)
  })

  it('move swaps two places in one statement', async () => {
    const [first, second] = (await links()).map(l => l.water_id)
    expect(await moveWaterOnPage(pageId, second!, 'up')).toMatchObject({ success: true, changed: true })
    expect(await links()).toEqual([{ water_id: second, position: 0 }, { water_id: first, position: 1 }])
    expect(await moveWaterOnPage(pageId, second!, 'up')).toEqual({ success: true, changed: false })
  })

  it('remove takes the water off this page only; its row stays (day-trips keeps Þingvallavatn)', async () => {
    expect(await removeWaterFromPage(pageId, THINGVALLAVATN.id)).toEqual({ success: true, changed: true })
    expect((await links()).map(l => l.water_id)).not.toContain(THINGVALLAVATN.id)
    const { data: still } = await svc().from('map_water_pages').select('page_id').eq('water_id', THINGVALLAVATN.id)
    expect(still).toEqual([{ page_id: 'f7040000-7040-4704-8704-000000000000' }])
    expect(await removeWaterFromPage(pageId, THINGVALLAVATN.id)).toEqual({ success: true, changed: false })
  })
})

describe('edit', () => {
  const water = () => created[0]!

  it('saves name, description, photos and guides, and audits the change', async () => {
    const payload = { name: 'Tungufljót (upper)', description: 'Clear spring water, brown trout.', photos: [photo(`${HUB}/${SLUG}`, 'tungu')], guideIds: [JON] }
    expect(await saveMapWater(pageId, water(), payload)).toEqual({ success: true, changed: true, waterId: water() })
    const { data: row } = await svc().from('map_waters').select('name, description, photos, guide_ids').eq('id', water()).single()
    expect(row).toEqual({ name: payload.name, description: payload.description, photos: payload.photos, guide_ids: [JON] })
    expect(await saveMapWater(pageId, water(), payload)).toEqual({ success: true, changed: false, waterId: water() })
  })

  it('after the page’s address changed: its photos from the old folder still save, a new foreign one does not (FA-A.33)', async () => {
    const by = { userId: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01', changed: () => {} }
    const kept = { name: 'Tungufljót (upper)', description: '', photos: [photo(`${HUB}/${SLUG}`, 'tungu')], guideIds: [JON] }
    expect(await saveMapWater(pageId, water(), kept)).toMatchObject({ success: true })
    expect(await changePageAddress(by, pageId, `${SLUG}-moved`)).toMatchObject({ success: true, changed: true })
    try {
      expect(await saveMapWater(pageId, water(), { ...kept, name: 'Tungufljót renamed' })).toMatchObject({ success: true, changed: true })
      const added = { ...kept, photos: [...kept.photos, photo(`${HUB}/${SLUG}`, 'never-on-the-water')] }
      expect(await saveMapWater(pageId, water(), added)).toMatchObject({ success: false, fieldErrors: { 'photos.1': expect.any(String) } })
    } finally {
      await changePageAddress(by, pageId, SLUG)
      await svc().from('audit_log').delete().eq('table_name', 'landing_pages').eq('record_id', pageId)
    }
  })

  it('a guide that does not exist, and a photo from another page’s folder, are refused at their fields (red proof)', async () => {
    const before = await snapshot()
    const result = await saveMapWater(pageId, water(), {
      name: 'Tungufljót', description: '', photos: [photo('iceland/day-trips', 'not-mine')], guideIds: [JON, NO_SUCH_GUIDE],
    })
    expect(result).toEqual({
      success: false,
      error: 'Some fields need fixing.',
      fieldErrors: { 'photos.0': 'This photo is not in this page’s library — use “Replace” to upload it here.' },
    })
    const guides = await saveMapWater(pageId, water(), { name: 'Tungufljót', description: '', photos: [], guideIds: [JON, NO_SUCH_GUIDE] })
    expect(guides).toEqual({
      success: false,
      error: 'Some fields need fixing.',
      fieldErrors: { 'guideIds.1': 'This guide is not active (or hidden) — pick one from the list.' },
    })
    expect(await snapshot()).toBe(before)
  })

  it('a water that is not on the page cannot be edited from it (red proof)', async () => {
    const before = await snapshot()
    expect(await saveMapWater(pageId, THINGVALLAVATN.id, { name: 'Hacked', description: '', photos: [], guideIds: [] }))
      .toEqual({ success: false, error: 'The water is no longer on this page. Reload and try again.' })
    expect(await snapshot()).toBe(before)
  })
})

describe('RLS', () => {
  it('anon reads no water of a hidden page, and cannot write (red proof)', async () => {
    const anon = anonClient()
    const { data: rows } = await anon.from('map_water_pages').select('water_id').eq('page_id', pageId)
    expect(rows).toEqual([])
    const { data: waters } = await anon.from('map_waters').select('id').eq('id', created[0]!)
    expect(waters).toEqual([])
    const { error } = await anon.from('map_waters').update({ name: 'x' }).eq('id', created[0]!)
    expect(error?.message).toMatch(/permission denied/)
  })
})
