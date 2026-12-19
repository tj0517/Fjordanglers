/**
 * Integration test for the /admin/pages actions (FA-7.02) against the local Supabase stack.
 * Env is loaded by vitest setupFiles (src/tests/setup.ts), whose fuse aborts on a non-local URL.
 *
 * The guard is the real `requireAdmin`: `createClient` (the cookie session) is replaced by a client
 * signed in as a seed user (supabase/seed.sql), so "an angler is refused" is the real role check.
 * The service client is the real one — every "nothing changed" is a SELECT — except two seams:
 * `failAudit` makes the audit insert report an error, and the Storage call of
 * `requestLandingUploadUrl` is recorded and answered here, because CI runs the stack without
 * `storage-api` (the real upload is proven in landing-upload-storage.test.ts).
 *
 * The section type registry gets one test-only type, `fa702_cards` (tj, 2026-12-06, option A):
 * an item list with a photo per item — written when the production registry had `rich_text` only.
 * FA-7.04 adds real item types; their references (guide / offer ids) are checked at the end. The test works on its own page `iceland/fa702-test` and deletes it and its audit rows.
 *
 * Red proofs (each refusal asserted, and the rows read back to show nothing changed):
 *   non-admin / signed-out caller on every action · items failing the type schema (field-level
 *   message) · a photo without alt · a photo from another page's folder · an upload URL for a
 *   non-admin · a non-image / oversize upload · a reorder that drops a section ·
 *   FA-7.04: an offer that is not active or does not exist, a guide that does not exist
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@fa/db/database.types'

const h = vi.hoisted(() => ({
  as: 'admin' as 'admin' | 'angler' | 'anon',
  failAudit: false,
  signedUploadCalls: [] as { bucket: string; path: string; options: unknown }[],
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('next/cache', () => ({
  updateTag: h.updateTag,
  revalidateTag: vi.fn(),
  revalidatePath: h.revalidatePath,
  unstable_cache: <T,>(fn: T) => fn,
}))

// The test-only section type: items with a title, an optional price and a photo each.
vi.mock('@fa/db/shared/landing/section-types', async importOriginal => {
  const original = await importOriginal<typeof import('@fa/db/shared/landing/section-types')>()
  const { z } = await import('zod')
  const { landingPhotoInputSchema } = await import('@fa/db/shared/landing/photo')
  const cards = z.object({
    eyebrow: z.string().nullable(),
    heading: z.string().nullable(),
    subtitle: z.string().nullable(),
    body: z.string().nullable(),
    photos: z.array(z.unknown()).max(0),
    items: z.array(z.object({
      title: z.string().min(1, 'Each card needs a title'),
      price: z.number().int().nullable(),
      photo: landingPhotoInputSchema,
    })).min(1, 'Add at least one card').max(6),
  })
  return {
    ...original,
    sectionSchema: (type: string) => (type === 'fa702_cards' ? cards : original.sectionSchema(type)),
  }
})

const ACCOUNTS = {
  admin:  { email: 'admin@seed.test',  password: 'seed-admin-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const

const signedIn: Partial<Record<'admin' | 'angler', SupabaseClient<Database>>> = {}

async function sessionClient(who: 'admin' | 'angler' | 'anon'): Promise<SupabaseClient<Database>> {
  const client = createSupabase<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
  if (who === 'anon') return client
  const cached = signedIn[who]
  if (cached != null) return cached
  const { error } = await client.auth.signInWithPassword(ACCOUNTS[who])
  if (error != null) throw new Error(`seed sign-in failed for ${who}: ${error.message}`)
  signedIn[who] = client
  return client
}

vi.mock('@fa/db/server', async importOriginal => {
  const original = await importOriginal<typeof import('@fa/db/server')>()
  return {
    ...original,
    createClient: async () => sessionClient(h.as),
    createServiceClient: () => {
      const real = original.createServiceClient()
      return new Proxy(real, {
        get(target, prop, receiver) {
          if (prop === 'from' && h.failAudit) {
            return (table: string) =>
              table === 'audit_log'
                ? { insert: async () => ({ error: { message: 'simulated audit failure' } }) }
                : target.from(table as 'landing_pages')
          }
          if (prop === 'storage') {
            return {
              from: (bucket: string) => ({
                createSignedUploadUrl: async (path: string, options: unknown) => {
                  h.signedUploadCalls.push({ bucket, path, options })
                  return { data: { signedUrl: `http://storage.test/${path}?token=t`, path, token: 'test-token' }, error: null }
                },
              }),
            }
          }
          return Reflect.get(target, prop, receiver)
        },
      })
    },
  }
})

import {
  deleteLandingSection,
  reorderLandingSections,
  requestLandingUploadUrl,
  saveLandingPage,
  saveLandingSection,
  setLandingSectionVisible,
} from '@/actions/landing'
import { UnauthorizedError } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import type { LandingPagePayload, LandingSectionPayload } from '@fa/db/shared/landing/editor'

const ADMIN_ID = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'
const HUB = 'iceland'
const SLUG = 'fa702-test'
const svc = () => createServiceClient()
let pageId = ''

const photo = (name: string, alt = 'A river at dawn') => ({ path: `${HUB}/${SLUG}/${name}.jpg`, alt, focus: '30% 70%' })

const pagePayload = (over: Partial<LandingPagePayload> = {}): LandingPagePayload => ({
  metaTitle: 'FA-7.02 test page',
  metaDescription: 'A page the FA-7.02 tests own.',
  h1: 'Test page',
  heroDescription: '',
  heroGallery: [],
  ctaLabel: '',
  ctaHref: '',
  visible: false,
  ...over,
})

const textSection = (body: string, over: Partial<LandingSectionPayload> = {}): LandingSectionPayload => ({
  type: 'rich_text',
  background: 'cream',
  visible: true,
  content: { eyebrow: '', heading: `Heading ${body}`, subtitle: '', body, photos: [], items: [] },
  ...over,
})

const cardsSection = (items: unknown): LandingSectionPayload => ({
  type: 'fa702_cards',
  background: 'grain',
  visible: true,
  content: { eyebrow: null, heading: 'Cards', subtitle: null, body: null, photos: [], items },
})

async function pageRow() {
  const { data, error } = await svc().from('landing_pages').select('*').eq('id', pageId).single()
  if (error != null) throw new Error(`read page: ${error.message}`)
  return data
}

async function sectionRows() {
  const { data } = await svc().from('landing_sections').select('*').eq('page_id', pageId).order('position')
  return data ?? []
}

async function auditRows() {
  const ids = [pageId, ...(await sectionRows()).map(s => s.id)]
  const { data } = await svc().from('audit_log').select('*').in('record_id', ids).order('changed_at')
  return data ?? []
}

async function snapshot() {
  return JSON.stringify({ page: await pageRow(), sections: await sectionRows() })
}

async function cleanup() {
  const { data } = await svc().from('landing_pages').select('id').eq('hub_slug', HUB).eq('slug', SLUG).maybeSingle()
  if (data == null) return
  const { data: sections } = await svc().from('landing_sections').select('id').eq('page_id', data.id)
  await svc().from('audit_log').delete().in('record_id', [data.id, ...(sections ?? []).map(s => s.id)])
  // Rows of sections that no longer exist (the DELETE row of a deleted section) carry the page in their data.
  await svc().from('audit_log').delete().like('table_name', 'landing_%').or(`old_data->>page_id.eq.${data.id},new_data->>page_id.eq.${data.id}`)
  await svc().from('landing_pages').delete().eq('id', data.id)
}

beforeAll(async () => {
  await cleanup()
  const { data, error } = await svc().from('landing_pages').insert({
    hub_slug: HUB, slug: SLUG, meta_title: 'Original', meta_description: 'Original description.', h1: 'Original',
  }).select('id').single()
  if (error != null) throw new Error(`insert test page: ${error.message}`)
  pageId = data.id
  const { error: sErr } = await svc().from('landing_sections').insert([
    { page_id: pageId, type: 'rich_text', position: 0, heading: 'First', body: 'one' },
    { page_id: pageId, type: 'rich_text', position: 1, heading: 'Second', body: 'two' },
    { page_id: pageId, type: 'rich_text', position: 2, heading: 'Third', body: 'three' },
  ])
  if (sErr != null) throw new Error(`insert sections: ${sErr.message}`)
})

afterAll(cleanup)

beforeEach(() => {
  h.as = 'admin'
  h.failAudit = false
  h.signedUploadCalls.length = 0
  h.updateTag.mockClear()
  h.revalidatePath.mockClear()
})

describe('every action refuses a caller who is not an admin (red proofs)', () => {
  const someId = '00000000-0000-4000-8000-000000000000'
  const actions: [string, () => Promise<unknown>][] = [
    ['saveLandingPage', () => saveLandingPage(pageId, pagePayload({ h1: 'Hacked' }))],
    ['saveLandingSection (new)', () => saveLandingSection(pageId, null, textSection('hacked'))],
    ['setLandingSectionVisible', async () => setLandingSectionVisible((await sectionRows())[0]?.id ?? someId, false)],
    ['reorderLandingSections', async () => reorderLandingSections(pageId, (await sectionRows()).map(s => s.id).reverse())],
    ['deleteLandingSection', async () => deleteLandingSection((await sectionRows())[0]?.id ?? someId)],
    ['requestLandingUploadUrl', () => requestLandingUploadUrl(pageId, { contentType: 'image/jpeg', size: 1000 })],
  ]

  for (const who of ['angler', 'anon'] as const) {
    for (const [name, call] of actions) {
      it(`${name} — ${who === 'anon' ? 'signed out' : 'signed-in angler'}: refused, nothing changes`, async () => {
        const before = await snapshot()
        h.as = who
        await expect(call()).rejects.toThrow(UnauthorizedError)
        h.as = 'admin'
        expect(await snapshot()).toBe(before)
        expect(await auditRows()).toHaveLength(0)
        expect(h.signedUploadCalls).toHaveLength(0)
        expect(h.updateTag).not.toHaveBeenCalled()
      })
    }
  }
})

describe('saveLandingPage', () => {
  it('a photo without alt text is refused with a message at that photo (red proof)', async () => {
    const before = await snapshot()
    const result = await saveLandingPage(pageId, pagePayload({ heroGallery: [photo('a'), photo('b', '   ')] }))
    expect(result).toMatchObject({ success: false, fieldErrors: { 'heroGallery.1.alt': 'Describe the photo (alt text) — it is required' } })
    expect(await snapshot()).toBe(before)
  })

  it('a photo from another page’s folder is refused (red proof)', async () => {
    const before = await snapshot()
    const result = await saveLandingPage(pageId, pagePayload({ heroGallery: [{ path: 'iceland/example/x.jpg', alt: 'x', focus: '50% 50%' }] }))
    expect(result).toMatchObject({ success: false, fieldErrors: { 'heroGallery.0': expect.stringMatching(/not in this page’s library/) } })
    expect(await snapshot()).toBe(before)
  })

  it('half a CTA and a too-long SEO title are refused at their fields (red proof)', async () => {
    const result = await saveLandingPage(pageId, pagePayload({ ctaLabel: 'Ask', metaTitle: 'x'.repeat(61) }))
    expect(result).toMatchObject({
      success: false,
      fieldErrors: { ctaHref: 'A button needs its link', metaTitle: 'SEO title: at most 60 characters' },
    })
  })

  it('a valid save updates the row, writes one audit row with the changed fields, and expires the cache', async () => {
    const result = await saveLandingPage(pageId, pagePayload({
      h1: 'New headline', heroDescription: 'Hero text.', heroGallery: [photo('hero')], ctaLabel: 'Send inquiry', ctaHref: '#inquiry',
    }))
    expect(result).toEqual({ success: true, changed: true })
    const row = await pageRow()
    expect(row).toMatchObject({ h1: 'New headline', hero_description: 'Hero text.', cta_label: 'Send inquiry', cta_href: '#inquiry' })
    expect(row.hero_gallery).toEqual([photo('hero')])

    const audit = (await auditRows()).filter(a => a.table_name === 'landing_pages')
    expect(audit).toHaveLength(1)
    expect(audit[0]).toMatchObject({ operation: 'UPDATE', record_id: pageId, changed_by: ADMIN_ID })
    expect(Object.keys(audit[0]!.new_data as object).sort()).toEqual(['cta_href', 'cta_label', 'h1', 'hero_description', 'hero_gallery', 'meta_description', 'meta_title'])

    expect(h.updateTag).toHaveBeenCalledWith('landing')
    expect(h.revalidatePath).toHaveBeenCalledWith(`/${HUB}/${SLUG}`)
    expect(h.revalidatePath).toHaveBeenCalledWith(`/${HUB}/${SLUG}/preview`)
  })

  it('the same save again changes nothing and writes no audit row', async () => {
    const before = (await auditRows()).length
    const result = await saveLandingPage(pageId, pagePayload({
      h1: 'New headline', heroDescription: 'Hero text.', heroGallery: [photo('hero')], ctaLabel: 'Send inquiry', ctaHref: '#inquiry',
    }))
    expect(result).toEqual({ success: true, changed: false })
    expect(await auditRows()).toHaveLength(before)
    expect(h.updateTag).not.toHaveBeenCalled()
  })

  it('a failed audit insert does not undo the save', async () => {
    h.failAudit = true
    const result = await saveLandingPage(pageId, pagePayload({ h1: 'Saved without audit' }))
    expect(result).toEqual({ success: true, changed: true })
    expect((await pageRow()).h1).toBe('Saved without audit')
  })
})

describe('saveLandingSection — content checked by the type schema', () => {
  it('items failing the type schema are refused with a field-level message (red proof)', async () => {
    const before = await snapshot()
    const result = await saveLandingSection(pageId, null, cardsSection([
      { title: 'Classic', price: 450, photo: photo('c1') },
      { title: '', price: 12.5, photo: photo('c2') },
    ]))
    expect(result).toMatchObject({
      success: false,
      fieldErrors: {
        'content.items.1.title': 'Each card needs a title',
        'content.items.1.price': expect.stringMatching(/int/i),
      },
    })
    expect(await snapshot()).toBe(before)
  })

  it('a photo inside an item without alt is refused at that photo (red proof)', async () => {
    const result = await saveLandingSection(pageId, null, cardsSection([{ title: 'Classic', price: null, photo: photo('c1', '') }]))
    expect(result).toMatchObject({ success: false, fieldErrors: { 'content.items.0.photo.alt': 'Describe the photo (alt text) — it is required' } })
  })

  it('a photo inside an item from another folder is refused (red proof)', async () => {
    const result = await saveLandingSection(pageId, null, cardsSection([{ title: 'Classic', price: null, photo: { path: 'norway/x/y.jpg', alt: 'y', focus: '50% 50%' } }]))
    expect(result).toMatchObject({ success: false, fieldErrors: { 'content.items.0.photo': expect.stringMatching(/not in this page’s library/) } })
  })

  it('rich_text without its text is refused at the field (red proof)', async () => {
    const result = await saveLandingSection(pageId, null, textSection('   '))
    expect(result).toMatchObject({ success: false, fieldErrors: { 'content.body': 'The text is required' } })
  })

  it('an unknown type, and a background off the list, are refused (red proof)', async () => {
    expect(await saveLandingSection(pageId, null, textSection('x', { type: 'carousel_3d' }))).toEqual({ success: false, error: 'Unknown section type "carousel_3d"' })
    const bg = await saveLandingSection(pageId, null, textSection('x', { background: 'neon' as 'cream' }))
    expect(bg).toMatchObject({ success: false, fieldErrors: { background: 'Pick a background from the list' } })
  })

  it('valid items are added at the end of the page, stored without stray keys, with one INSERT audit row', async () => {
    const result = await saveLandingSection(pageId, null, cardsSection([
      { title: 'Classic', price: 450, photo: { ...photo('c1'), url: 'https://evil.test/x.jpg' } },
    ]))
    expect(result).toMatchObject({ success: true, changed: true })
    const created = (await sectionRows()).at(-1)!
    expect(created).toMatchObject({ type: 'fa702_cards', position: 3, background: 'grain', heading: 'Cards', body: null })
    expect(created.items).toEqual([{ title: 'Classic', price: 450, photo: photo('c1') }])
    const audit = (await auditRows()).filter(a => a.record_id === created.id)
    expect(audit).toHaveLength(1)
    expect(audit[0]).toMatchObject({ table_name: 'landing_sections', operation: 'INSERT', changed_by: ADMIN_ID })
    expect(h.updateTag).toHaveBeenCalledWith('landing')
  })

  it('editing a section writes one UPDATE audit row with only the changed fields', async () => {
    const first = (await sectionRows())[0]!
    const result = await saveLandingSection(pageId, first.id, textSection('one', { background: 'salmon_band', content: { heading: 'First', body: 'one, edited' } }))
    expect(result).toMatchObject({ success: true, changed: true })
    const audit = (await auditRows()).filter(a => a.record_id === first.id)
    expect(audit).toHaveLength(1)
    expect(audit[0]!.new_data).toEqual({ background: 'salmon_band', body: 'one, edited' })
  })

  it('the type of an existing section cannot change (red proof)', async () => {
    const first = (await sectionRows())[0]!
    const result = await saveLandingSection(pageId, first.id, cardsSection([{ title: 'x', price: null, photo: photo('c1') }]))
    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/cannot change/) })
  })
})

describe('order, visibility, delete', () => {
  it('a reorder that drops a section is refused, and the order stays (red proof)', async () => {
    const before = await sectionRows()
    const result = await reorderLandingSections(pageId, before.slice(1).map(s => s.id))
    expect(result).toMatchObject({ success: false })
    expect((await sectionRows()).map(s => s.id)).toEqual(before.map(s => s.id))
  })

  it('a reorder writes the new positions in one go and one audit row on the page', async () => {
    const before = (await sectionRows()).map(s => s.id)
    const reversed = [...before].reverse()
    expect(await reorderLandingSections(pageId, reversed)).toEqual({ success: true, changed: true })
    const after = await sectionRows()
    expect(after.map(s => s.id)).toEqual(reversed)
    expect(after.map(s => s.position)).toEqual(reversed.map((_, i) => i))
    const audit = (await auditRows()).filter(a => a.record_id === pageId && JSON.stringify(a.new_data).includes('section_order'))
    expect(audit).toHaveLength(1)
    expect(audit[0]!.new_data).toEqual({ section_order: reversed })
    expect(h.updateTag).toHaveBeenCalledWith('landing')
  })

  it('hiding a section writes one audit row; hiding it again changes nothing', async () => {
    const target = (await sectionRows())[0]!
    expect(await setLandingSectionVisible(target.id, false)).toMatchObject({ success: true, changed: true })
    expect(await setLandingSectionVisible(target.id, false)).toMatchObject({ success: true, changed: false })
    const audit = (await auditRows()).filter(a => a.record_id === target.id && a.operation === 'UPDATE')
    expect(audit.at(-1)!.new_data).toEqual({ visible: false })
    expect(audit.filter(a => JSON.stringify(a.new_data) === '{"visible":false}')).toHaveLength(1)
  })

  it('deleting a section removes it and keeps the whole section in the audit row', async () => {
    const target = (await sectionRows())[1]!
    expect(await deleteLandingSection(target.id)).toEqual({ success: true, changed: true })
    expect((await sectionRows()).some(s => s.id === target.id)).toBe(false)
    const { data } = await svc().from('audit_log').select('*').eq('record_id', target.id).eq('operation', 'DELETE')
    expect(data).toHaveLength(1)
    expect(data![0]!.old_data).toMatchObject({ type: target.type, body: target.body, page_id: pageId })
  })
})

describe('requestLandingUploadUrl', () => {
  it('issues a URL for one server-chosen path in the page folder, never with upsert', async () => {
    const result = await requestLandingUploadUrl(pageId, { contentType: 'image/webp', size: 2_000_000 })
    expect(result).toMatchObject({ success: true, token: 'test-token' })
    expect(h.signedUploadCalls).toHaveLength(1)
    const call = h.signedUploadCalls[0]!
    expect(call.bucket).toBe('landing')
    expect(call.path).toMatch(new RegExp(`^${HUB}/${SLUG}/[0-9a-f-]{36}\\.webp$`))
    expect(call.options).toEqual({ upsert: false })
  })

  it('a plan\'s offer PDF gets a URL too, its path ending in .pdf (design pass 9)', async () => {
    const result = await requestLandingUploadUrl(pageId, { contentType: 'application/pdf', size: 500_000 })
    expect(result).toMatchObject({ success: true, token: 'test-token' })
    expect(h.signedUploadCalls[0]!.path).toMatch(new RegExp(`^${HUB}/${SLUG}/[0-9a-f-]{36}\\.pdf$`))
  })

  it('any other type, or a file over 10 MB, gets no URL (red proof)', async () => {
    expect(await requestLandingUploadUrl(pageId, { contentType: 'image/svg+xml', size: 1000 })).toEqual({ success: false, error: 'Use a JPG, PNG or WebP photo, or a PDF.' })
    expect(await requestLandingUploadUrl(pageId, { contentType: 'text/html', size: 1000 })).toEqual({ success: false, error: 'Use a JPG, PNG or WebP photo, or a PDF.' })
    expect(await requestLandingUploadUrl(pageId, { contentType: 'image/png', size: 10 * 1024 * 1024 + 1 })).toEqual({ success: false, error: 'The photo must be at most 10 MB.' })
    expect(await requestLandingUploadUrl(pageId, { contentType: 'application/pdf', size: 10 * 1024 * 1024 + 1 })).toEqual({ success: false, error: 'The PDF must be at most 10 MB.' })
    expect(h.signedUploadCalls).toHaveLength(0)
  })
})

// FA-7.04 (D8): the panel offers a list, but the ids come from the browser — the save checks each
// one against the database (exists and active; a guide also not hidden). Last in the file: the
// tests above count positions.
describe('saveLandingSection — guide and offer references (FA-7.04)', () => {
  const ACTIVE_OFFER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202'
  const DRAFT_OFFER = 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e303'
  const NO_SUCH = '00000000-0000-4000-8000-00000000f704'
  const ACTIVE_GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'

  const formSection = (items: unknown): LandingSectionPayload => ({
    type: 'inquiry_form',
    background: 'grain',
    visible: true,
    content: { eyebrow: 'Next step', heading: 'Send your inquiry', subtitle: null, body: null, photos: [], items },
  })
  const guidesSection = (items: unknown): LandingSectionPayload => ({
    type: 'guide_portraits',
    background: 'cream',
    visible: true,
    content: { eyebrow: null, heading: 'Your guides', subtitle: null, body: null, photos: [], items },
  })

  it('an offer that is not active, or does not exist, is refused at its field; nothing changes (red proof)', async () => {
    const before = await snapshot()
    const result = await saveLandingSection(pageId, null, formSection([
      { label: 'Classic', offer_id: ACTIVE_OFFER },
      { label: 'Draft', offer_id: DRAFT_OFFER },
      { label: 'Gone', offer_id: NO_SUCH },
    ]))
    expect(result).toEqual({
      success: false,
      error: 'Some fields need fixing.',
      fieldErrors: {
        'content.items.1.offer_id': 'This offer is not active — pick one from the list.',
        'content.items.2.offer_id': 'This offer is not active — pick one from the list.',
      },
    })
    expect(await snapshot()).toBe(before)
  })

  it('a guide that does not exist is refused at its field; nothing changes (red proof)', async () => {
    const before = await snapshot()
    const result = await saveLandingSection(pageId, null, guidesSection([
      { guide_id: ACTIVE_GUIDE },
      { guide_id: NO_SUCH },
    ]))
    expect(result).toEqual({
      success: false,
      error: 'Some fields need fixing.',
      fieldErrors: { 'content.items.1.guide_id': 'This guide is not active (or hidden) — pick one from the list.' },
    })
    expect(await snapshot()).toBe(before)
  })

  it('active references are saved as sent', async () => {
    const result = await saveLandingSection(pageId, null, formSection([{ label: 'Classic', offer_id: ACTIVE_OFFER }]))
    expect(result).toMatchObject({ success: true, changed: true })
    const created = (await sectionRows()).at(-1)!
    expect(created).toMatchObject({ type: 'inquiry_form', items: [{ label: 'Classic', offer_id: ACTIVE_OFFER }] })
  })
})

// FA-7.08: the pointers of a "Sample plans" section sit one level deeper (items.0.plans.N) — the
// same check reaches them. Appended last: the tests above count positions.
describe('saveLandingSection — sample_plans references (FA-7.08)', () => {
  const ACTIVE_OFFER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202'
  const DRAFT_OFFER = 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e303'
  const NO_SUCH = '00000000-0000-4000-8000-00000000f708'
  const ACTIVE_GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'

  const plan = (over: Record<string, unknown>) => ({
    kind: 'lodge', title: 'A lodge week', photo: null, days: 5, nights: 6, base_label: null,
    lines: [{ label: 'Base', text: 'a lodge by the river' }], price_from_cents: null, currency: 'EUR',
    guide_id: null, offer_id: null, visible: true, ...over,
  })
  const plansSection = (plans: unknown[]): LandingSectionPayload => ({
    type: 'sample_plans',
    background: 'cream',
    visible: true,
    content: {
      eyebrow: null, heading: 'Trips from this season', subtitle: null, body: null, photos: [],
      items: [{ all_label: 'All plans', filters: [{ kind: 'lodge', label: 'Lodge', tag: 'Lodge' }], plans }],
    },
  })

  it('a guide or an offer that does not exist or is not active is refused at its field; nothing changes (red proof)', async () => {
    const before = await snapshot()
    const result = await saveLandingSection(pageId, null, plansSection([
      plan({ guide_id: ACTIVE_GUIDE, offer_id: ACTIVE_OFFER }),
      plan({ guide_id: NO_SUCH }),
      plan({ guide_id: ACTIVE_GUIDE, offer_id: DRAFT_OFFER }),
    ]))
    expect(result).toMatchObject({ success: false, error: 'Some fields need fixing.' })
    const errors = (result as { fieldErrors: Record<string, string> }).fieldErrors
    expect(Object.keys(errors).sort()).toEqual(['content.items.0.plans.1.guide_id', 'content.items.0.plans.2.offer_id'])
    expect(await snapshot()).toBe(before)
  })

  it('a plan with no guide yet (the starter content) and active pointers are saved as sent', async () => {
    const result = await saveLandingSection(pageId, null, plansSection([plan({}), plan({ guide_id: ACTIVE_GUIDE, offer_id: ACTIVE_OFFER })]))
    expect(result).toMatchObject({ success: true, changed: true })
    const created = (await sectionRows()).at(-1)!
    expect(created).toMatchObject({ type: 'sample_plans' })
  })
})

describe('saveLandingSection — a form\'s question texts (design pass 2, batch 10)', () => {
  const planForm = (formTexts: unknown): LandingSectionPayload => ({
    type: 'plan_form',
    background: 'grain',
    visible: true,
    content: { eyebrow: null, heading: 'Plan your trip', subtitle: null, body: null, photos: [], items: [], form_texts: formTexts },
  })

  it('the texts typed are stored in form_texts; the empty ones are not (they are the defaults in code)', async () => {
    const result = await saveLandingSection(pageId, null, planForm({ wading_question: 'Wading — how much?', species_any: 'Surprise me', wading_easy: '' }))
    expect(result).toMatchObject({ success: true, changed: true })
    const created = (await sectionRows()).at(-1)!
    const { data } = await svc().from('landing_sections').select('form_texts').eq('id', created.id).single()
    expect(data!.form_texts).toEqual({ wading_question: 'Wading — how much?', species_any: 'Surprise me' })

    // Editing only a text is a change of its own: one UPDATE audit row with form_texts.
    const again = await saveLandingSection(pageId, created.id, planForm({ wading_question: 'Wading?', species_any: 'Surprise me' }))
    expect(again).toMatchObject({ success: true, changed: true })
    const audit = (await auditRows()).filter(a => a.record_id === created.id && a.operation === 'UPDATE')
    expect(audit.at(-1)!.new_data).toEqual({ form_texts: { wading_question: 'Wading?', species_any: 'Surprise me' } })
  })

  it('a text over its length is refused at its field; nothing is stored (red proof)', async () => {
    const before = await sectionRows()
    const long = await saveLandingSection(pageId, null, planForm({ species_any: 'x'.repeat(81) }))
    expect(long).toMatchObject({ success: false, fieldErrors: { 'content.form_texts.species_any': expect.stringMatching(/At most 80/) } })
    expect(await sectionRows()).toHaveLength(before.length)
  })

  it('a key the form does not have is dropped, not stored', async () => {
    const result = await saveLandingSection(pageId, null, planForm({ wading_question: 'ok', price_question: 'Budget?' }))
    expect(result).toMatchObject({ success: true })
    const created = (await sectionRows()).at(-1)!
    const { data } = await svc().from('landing_sections').select('form_texts').eq('id', created.id).single()
    expect(data!.form_texts).toEqual({ wading_question: 'ok' })
  })

  it('a section type with no form stores {} whatever is sent', async () => {
    const result = await saveLandingSection(pageId, null, { ...textSection('texts'), content: { ...textSection('texts').content, form_texts: { wading_question: 'x' } } })
    expect(result).toMatchObject({ success: true })
    const created = (await sectionRows()).at(-1)!
    const { data } = await svc().from('landing_sections').select('form_texts').eq('id', created.id).single()
    expect(data!.form_texts).toEqual({})
  })
})
