/**
 * FA-7.12 — shared sections, against the local Supabase stack (the landing-actions.test.ts harness).
 *
 * `createClient` (the cookie session) is a client signed in as a seed user, so the role check is the
 * real `requireAdmin`; the service client is the real one. Storage: CI runs the stack without
 * `storage-api`, so the `copy` calls of "Save as shared" / "Detach" are recorded and answered here —
 * what is proven is which file is copied where and that the page then points only at its own copies;
 * the copy against a real Storage is in landing-shared-storage.test.ts.
 *
 * Proven here, each through the public read (`getLandingPage`, the anon key — what the page renders):
 *   - a shared section on 2 of 3 pages: an edit changes those 2, the third is unchanged;
 *   - after "Detach" an edit of the shared section leaves the detached page alone, and deleting the
 *     shared section leaves it its own photos (copied into its own folder, nothing deleted);
 *   - red proofs: deleting a shared section in use, sharing an excluded type (create / save as shared /
 *     add / save), a photo outside shared/<id>/, a non-admin and a signed-out caller on every new action.
 * The test owns the pages iceland/fa712-a, -b, -c and deletes them, their shared sections and audit rows.
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@fa/db/database.types'

const h = vi.hoisted(() => ({
  as: 'admin' as 'admin' | 'angler' | 'anon',
  copies: [] as { from: string; to: string }[],
  signedUploads: [] as string[],
  revalidatePath: vi.fn(),
}))

vi.mock('next/cache', () => ({
  updateTag: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: h.revalidatePath,
  unstable_cache: <T,>(fn: T) => fn,
}))

const ACCOUNTS = {
  admin: { email: 'admin@seed.test', password: 'seed-admin-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const
const signedIn: Partial<Record<'admin' | 'angler', SupabaseClient<Database>>> = {}

async function sessionClient(who: 'admin' | 'angler' | 'anon'): Promise<SupabaseClient<Database>> {
  const client = createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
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
          if (prop === 'storage') {
            return {
              from: () => ({
                copy: async (from: string, to: string) => {
                  h.copies.push({ from, to })
                  return { data: { path: to }, error: null }
                },
                createSignedUploadUrl: async (path: string) => {
                  h.signedUploads.push(path)
                  return { data: { signedUrl: `http://storage.test/${path}`, path, token: 't' }, error: null }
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
  addSharedSectionToPage,
  createSharedSection,
  deleteLandingSection,
  deleteSharedSection,
  detachSharedSection,
  requestSharedSectionUploadUrl,
  saveLandingSection,
  saveSectionAsShared,
  saveSharedSection,
  saveSharedSectionPlacement,
  setLandingPageSeasonCalendar,
} from '@/actions/landing'
import { UnauthorizedError } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { getLandingPage } from '@fa/db/landing-queries'
import { NON_SHAREABLE_SECTION_TYPES } from '@fa/db/shared/landing/shared-section-types'

const HUB = 'iceland'
const SLUGS = ['fa712-a', 'fa712-b', 'fa712-c'] as const
const svc = () => createServiceClient()
const pageIds: Record<string, string> = {}
const sharedIds: string[] = []

const photo = (folder: string, name: string) => ({ path: `${folder}${name}.jpg`, alt: `Alt ${name}`, focus: '50% 50%' })

/** The page as the public sees it: its visible sections' heading, body and photo paths. */
async function publicSections(slug: string) {
  const page = await getLandingPage(HUB, slug)
  if (page == null) throw new Error(`page ${slug} not public`)
  return page.sections.map(s => ({ heading: s.heading, body: s.body, photos: s.photos.map(p => p.path) }))
}

async function cleanup() {
  const db = svc()
  const ids = Object.values(pageIds)
  const { data: pages } = await db.from('landing_pages').select('id').eq('hub_slug', HUB).in('slug', [...SLUGS])
  const allIds = [...new Set([...ids, ...(pages ?? []).map(p => p.id)])]
  if (allIds.length > 0) {
    const { data: sections } = await db.from('landing_sections').select('id, shared_section_id').in('page_id', allIds)
    for (const s of sections ?? []) if (s.shared_section_id != null) sharedIds.push(s.shared_section_id)
    await db.from('audit_log').delete().in('record_id', [...allIds, ...(sections ?? []).map(s => s.id)])
    await db.from('landing_sections').delete().in('page_id', allIds)
    await db.from('landing_pages').delete().in('id', allIds)
  }
  const { data: named } = await db.from('landing_shared_sections').select('id').like('name', 'FA-7.12 test%')
  const shared = [...new Set([...sharedIds, ...(named ?? []).map(s => s.id)])]
  if (shared.length > 0) {
    await db.from('audit_log').delete().in('record_id', shared)
    await db.from('landing_shared_sections').delete().in('id', shared)
  }
}

beforeAll(async () => {
  await cleanup()
  for (const slug of SLUGS) {
    const { data, error } = await svc().from('landing_pages').insert({
      hub_slug: HUB, slug, meta_title: `FA-7.12 ${slug}`, meta_description: 'A page the FA-7.12 tests own.', h1: `Page ${slug}`, visible: true,
    }).select('id').single()
    if (error != null) throw new Error(`insert ${slug}: ${error.message}`)
    pageIds[slug] = data.id
    const { error: sErr } = await svc().from('landing_sections').insert({
      page_id: data.id, type: 'rich_text', position: 0, heading: `Own text of ${slug}`, body: 'Only here.',
    })
    if (sErr != null) throw new Error(`insert section ${slug}: ${sErr.message}`)
  }
})

afterAll(cleanup)

beforeEach(() => {
  h.as = 'admin'
  h.copies.length = 0
  h.signedUploads.length = 0
})

describe('a shared section on 2 of 3 pages', () => {
  let sharedId = ''
  const sectionOn: Record<string, string> = {}

  it('is created empty, filled in, and inserted on pages a and b (hidden until shown)', async () => {
    const created = await createSharedSection({ name: 'FA-7.12 test — How booking works', type: 'rich_text' })
    expect(created).toMatchObject({ success: true, changed: true })
    sharedId = (created as { sharedSectionId: string }).sharedSectionId
    sharedIds.push(sharedId)

    const folder = `shared/${sharedId}/`
    const saved = await saveSharedSection(sharedId, {
      name: 'FA-7.12 test — How booking works',
      content: { heading: 'How booking works', body: 'Step one.', photos: [photo(folder, 'one')], items: [] },
    })
    expect(saved).toEqual({ success: true, changed: true, sharedSectionId: sharedId })

    for (const slug of ['fa712-a', 'fa712-b']) {
      const added = await addSharedSectionToPage(pageIds[slug]!, sharedId)
      expect(added).toMatchObject({ success: true, changed: true, sharedSectionId: sharedId })
      sectionOn[slug] = (added as { sectionId: string }).sectionId
      // Hidden like any new section: the page does not show it yet.
      expect((await publicSections(slug)).map(s => s.heading)).not.toContain('How booking works')
      const shown = await saveSharedSectionPlacement(sectionOn[slug]!, { background: 'grain', visible: true })
      expect(shown).toMatchObject({ success: true, changed: true })
    }

    // The reference row holds no content of its own; the public read gets the shared content.
    const { data: rows } = await svc().from('landing_sections').select('shared_section_id, heading, body, photos, background').in('id', Object.values(sectionOn))
    for (const r of rows ?? []) expect(r).toEqual({ shared_section_id: sharedId, heading: null, body: null, photos: [], background: 'grain' })
    expect(await publicSections('fa712-a')).toContainEqual({ heading: 'How booking works', body: 'Step one.', photos: [`${folder}one.jpg`] })
    expect(await publicSections('fa712-b')).toContainEqual({ heading: 'How booking works', body: 'Step one.', photos: [`${folder}one.jpg`] })
  })

  it('an edit changes pages a and b; page c is unchanged; one audit row names both pages; all their caches expire', async () => {
    const cBefore = await publicSections('fa712-c')
    h.revalidatePath.mockClear()

    const saved = await saveSharedSection(sharedId, {
      name: 'FA-7.12 test — How booking works',
      content: { heading: 'How booking works — new', body: 'Step one, edited once.', photos: [photo(`shared/${sharedId}/`, 'one')], items: [] },
    })
    expect(saved).toMatchObject({ success: true, changed: true })

    for (const slug of ['fa712-a', 'fa712-b']) {
      const sections = await publicSections(slug)
      expect(sections).toContainEqual({ heading: 'How booking works — new', body: 'Step one, edited once.', photos: [`shared/${sharedId}/one.jpg`] })
      expect(sections.map(s => s.heading)).not.toContain('How booking works')
    }
    expect(await publicSections('fa712-c')).toEqual(cBefore)

    const paths = h.revalidatePath.mock.calls.map(c => c[0])
    expect(paths).toEqual(expect.arrayContaining(['/iceland/fa712-a', '/iceland/fa712-b', '/admin/pages/shared']))
    expect(paths).not.toContain('/iceland/fa712-c')

    const { data: audit } = await svc().from('audit_log').select('operation, old_data, new_data').eq('record_id', sharedId).eq('operation', 'UPDATE').order('changed_at', { ascending: false }).limit(1).single()
    expect(audit?.old_data).toMatchObject({ heading: 'How booking works', pages: ['/iceland/fa712-a', '/iceland/fa712-b'] })
    expect(audit?.new_data).toMatchObject({ heading: 'How booking works — new' })
  })

  it('red proof: a photo outside shared/<id>/ is refused at its field, nothing changes', async () => {
    const r = await saveSharedSection(sharedId, {
      name: 'FA-7.12 test — How booking works',
      content: { heading: 'Sneaky', body: 'x', photos: [photo(`${HUB}/fa712-c/`, 'theirs')], items: [] },
    })
    expect(r).toMatchObject({ success: false, fieldErrors: { 'content.photos.0': expect.stringContaining('not in this shared section’s library') } })
    expect((await publicSections('fa712-a')).map(s => s.heading)).toContain('How booking works — new')
  })

  it('red proof: the page cannot save content into a reference row', async () => {
    const r = await saveLandingSection(pageIds['fa712-a']!, sectionOn['fa712-a']!, {
      type: 'rich_text', background: 'cream', visible: true, content: { heading: 'Own now?', body: 'no', photos: [], items: [] },
    })
    expect(r).toMatchObject({ success: false, error: expect.stringContaining('This section is shared') })
  })

  it('red proof: deleting a shared section in use is refused with the pages named', async () => {
    const r = await deleteSharedSection(sharedId)
    expect(r).toEqual({ success: false, error: 'It is used on 2 pages: /iceland/fa712-a, /iceland/fa712-b. Remove it from those pages or detach it there first.' })
    const { data } = await svc().from('landing_shared_sections').select('id').eq('id', sharedId)
    expect(data).toHaveLength(1)
  })

  it('"Detach" gives page b its own copy, photos copied into its own folder; later edits leave b alone', async () => {
    const detached = await detachSharedSection(sectionOn['fa712-b']!)
    expect(detached).toMatchObject({ success: true, changed: true })
    expect(h.copies).toHaveLength(1)
    expect(h.copies[0]!.from).toBe(`shared/${sharedId}/one.jpg`)
    expect(h.copies[0]!.to).toMatch(/^iceland\/fa712-b\/[0-9a-f-]{36}\.jpg$/)
    const ownPhoto = h.copies[0]!.to

    const { data: row } = await svc().from('landing_sections').select('shared_section_id, heading, photos, background, visible').eq('id', sectionOn['fa712-b']!).single()
    expect(row).toMatchObject({ shared_section_id: null, heading: 'How booking works — new', background: 'grain', visible: true })
    expect((row?.photos as { path: string }[]).map(p => p.path)).toEqual([ownPhoto])

    await saveSharedSection(sharedId, {
      name: 'FA-7.12 test — How booking works',
      content: { heading: 'After detach', body: 'Only a sees this.', photos: [photo(`shared/${sharedId}/`, 'one')], items: [] },
    })
    expect((await publicSections('fa712-a')).map(s => s.heading)).toContain('After detach')
    expect(await publicSections('fa712-b')).toContainEqual({ heading: 'How booking works — new', body: 'Step one, edited once.', photos: [ownPhoto] })
  })

  it('once no page uses it, it can be deleted — the detached page keeps its content and its own photos', async () => {
    expect(await deleteLandingSection(sectionOn['fa712-a']!)).toMatchObject({ success: true })
    const bBefore = await publicSections('fa712-b')
    expect(await deleteSharedSection(sharedId)).toEqual({ success: true, changed: true })
    expect(await publicSections('fa712-b')).toEqual(bBefore)
    expect(bBefore.flatMap(s => s.photos).every(p => p.startsWith('iceland/fa712-b/'))).toBe(true)
    const { data: audit } = await svc().from('audit_log').select('operation').eq('record_id', sharedId).eq('operation', 'DELETE')
    expect(audit).toHaveLength(1)
  })
})

describe('"Save as shared"', () => {
  it('turns a page section into a shared one, photos copied into shared/<id>/; the page looks the same', async () => {
    const pageId = pageIds['fa712-c']!
    const { data: own, error } = await svc().from('landing_sections').insert({
      page_id: pageId, type: 'rich_text', position: 5, heading: 'Included', body: 'Boat and lunch.', photos: [photo(`${HUB}/fa712-c/`, 'boat')],
    }).select('id').single()
    if (error != null) throw new Error(error.message)
    const before = await publicSections('fa712-c')

    const r = await saveSectionAsShared(own.id, 'FA-7.12 test — Included')
    expect(r).toMatchObject({ success: true, changed: true, sectionId: own.id })
    const sharedId = (r as { sharedSectionId: string }).sharedSectionId
    sharedIds.push(sharedId)

    expect(h.copies).toEqual([{ from: `${HUB}/fa712-c/boat.jpg`, to: expect.stringMatching(new RegExp(`^shared/${sharedId}/[0-9a-f-]{36}\\.jpg$`)) }])
    const { data: shared } = await svc().from('landing_shared_sections').select('name, type, heading, photos').eq('id', sharedId).single()
    expect(shared).toMatchObject({ name: 'FA-7.12 test — Included', type: 'rich_text', heading: 'Included' })
    expect((shared?.photos as { path: string }[])[0]!.path).toBe(h.copies[0]!.to)

    const after = await publicSections('fa712-c')
    expect(after.map(s => [s.heading, s.body])).toEqual(before.map(s => [s.heading, s.body]))
    const { data: row } = await svc().from('landing_sections').select('shared_section_id, heading').eq('id', own.id).single()
    expect(row).toEqual({ shared_section_id: sharedId, heading: null })

    expect(await saveSectionAsShared(own.id, 'again')).toEqual({ success: false, error: 'This section is already shared.' })
  })
})

describe('the suggestion form (FA-A.33)', () => {
  it('is saved as shared and added to another page', async () => {
    const { data: own, error } = await svc().from('landing_sections').insert({ page_id: pageIds['fa712-c']!, type: 'suggestion', position: 30, heading: 'Let a local guide pick' }).select('id').single()
    if (error != null) throw new Error(error.message)
    const shared = await saveSectionAsShared(own.id, 'FA-7.12 test — Suggestion')
    expect(shared).toMatchObject({ success: true, changed: true })
    const sharedId = (shared as { sharedSectionId: string }).sharedSectionId
    sharedIds.push(sharedId)
    expect(await addSharedSectionToPage(pageIds['fa712-b']!, sharedId)).toMatchObject({ success: true })
    const { data: rows } = await svc().from('landing_sections_resolved').select('page_id, heading').eq('shared_section_id', sharedId)
    expect(rows).toHaveLength(2)
    expect(rows).toEqual(expect.arrayContaining(['fa712-b', 'fa712-c'].map(s => ({ page_id: pageIds[s]!, heading: 'Let a local guide pick' }))))
  })
})

describe('a page\'s own questions on a shared section (FA-7.25)', () => {
  const q = (question: string) => ({ question, answer: `Answer to ${question}` })
  const questions = async (slug: string) => {
    const page = await getLandingPage(HUB, slug)
    const faq = page?.sections.find(s => s.type === 'faq')
    return { heading: faq?.heading, list: ((faq?.items ?? []) as { question: string }[]).map(i => i.question) }
  }
  let sharedId = ''
  const on: Record<string, string> = {}

  it('each page shows its own questions first, then the shared ones; the heading is shared', async () => {
    const created = await createSharedSection({ name: 'FA-7.12 test — Good to know', type: 'faq' })
    sharedId = (created as { sharedSectionId: string }).sharedSectionId
    sharedIds.push(sharedId)
    expect(await saveSharedSection(sharedId, { name: 'FA-7.12 test — Good to know', content: { heading: 'Good to know', photos: [], items: [q('Is it free?')] } })).toMatchObject({ success: true })
    for (const slug of ['fa712-a', 'fa712-b']) {
      const added = await addSharedSectionToPage(pageIds[slug]!, sharedId)
      on[slug] = (added as { sectionId: string }).sectionId
      expect(await saveSharedSectionPlacement(on[slug]!, { background: 'cream', visible: true, items: [q(`Only on ${slug}?`)] })).toMatchObject({ success: true, changed: true })
    }
    expect(await questions('fa712-a')).toEqual({ heading: 'Good to know', list: ['Only on fa712-a?', 'Is it free?'] })
    expect(await questions('fa712-b')).toEqual({ heading: 'Good to know', list: ['Only on fa712-b?', 'Is it free?'] })
  })

  it('an edit of the shared section reaches both pages and leaves their own questions', async () => {
    await saveSharedSection(sharedId, { name: 'FA-7.12 test — Good to know', content: { heading: 'Good to know, edited', photos: [], items: [q('Is it free now?')] } })
    expect(await questions('fa712-a')).toEqual({ heading: 'Good to know, edited', list: ['Only on fa712-a?', 'Is it free now?'] })
    expect(await questions('fa712-b')).toEqual({ heading: 'Good to know, edited', list: ['Only on fa712-b?', 'Is it free now?'] })
  })

  it('saving only the background keeps the page\'s questions', async () => {
    expect(await saveSharedSectionPlacement(on['fa712-a']!, { background: 'grain', visible: true })).toMatchObject({ success: true, changed: true })
    expect((await questions('fa712-a')).list).toEqual(['Only on fa712-a?', 'Is it free now?'])
  })

  it('red proof: a question without an answer is refused at its field, nothing changes', async () => {
    const r = await saveSharedSectionPlacement(on['fa712-a']!, { background: 'grain', visible: true, items: [{ question: 'No answer?', answer: '' }] })
    expect(r).toMatchObject({ success: false, fieldErrors: { 'content.items.0.answer': expect.any(String) } })
    expect((await questions('fa712-a')).list).toEqual(['Only on fa712-a?', 'Is it free now?'])
  })

  it('red proof: a type without own lists takes none', async () => {
    const created = await createSharedSection({ name: 'FA-7.12 test — text only', type: 'rich_text' })
    const id = (created as { sharedSectionId: string }).sharedSectionId
    sharedIds.push(id)
    const added = await addSharedSectionToPage(pageIds['fa712-c']!, id)
    const r = await saveSharedSectionPlacement((added as { sectionId: string }).sectionId, { background: 'cream', visible: false, items: [q('Sneaky?')] })
    expect(r).toEqual({ success: false, error: 'This shared section has no list of its own on a page.' })
  })

  it('"Detach" keeps what the page showed: its own questions, then the shared ones', async () => {
    const before = await questions('fa712-b')
    expect(await detachSharedSection(on['fa712-b']!)).toMatchObject({ success: true, changed: true })
    expect(await questions('fa712-b')).toEqual(before)
    await saveSharedSection(sharedId, { name: 'FA-7.12 test — Good to know', content: { heading: 'Later', photos: [], items: [q('Later?')] } })
    expect(await questions('fa712-b')).toEqual(before)
  })
})

describe('red proofs: types that cannot be shared', () => {
  it('the exclusion list is the approved one (tj 2026-12-16; without `suggestion`, FA-A.33)', () => {
    expect([...NON_SHAREABLE_SECTION_TYPES.keys()].sort()).toEqual(['hub_articles', 'hub_guides', 'hub_season', 'inquiry_form', 'offer_prices', 'offer_summary', 'plan_form'])
  })

  it.each(['inquiry_form', 'plan_form', 'offer_summary', 'hub_season', 'hub_guides', 'hub_articles'])('%s: create and save-as-shared refused with the reason', async type => {
    const created = await createSharedSection({ name: 'FA-7.12 test — excluded', type })
    expect(created).toEqual({ success: false, error: `This type cannot be shared. ${NON_SHAREABLE_SECTION_TYPES.get(type)}` })

    const { data: own, error } = await svc().from('landing_sections').insert({ page_id: pageIds['fa712-c']!, type, position: 20 }).select('id').single()
    if (error != null) throw new Error(error.message)
    const asShared = await saveSectionAsShared(own.id, 'FA-7.12 test — excluded')
    expect(asShared).toEqual({ success: false, error: `This type cannot be shared. ${NON_SHAREABLE_SECTION_TYPES.get(type)}` })
    const { data: row } = await svc().from('landing_sections').select('shared_section_id').eq('id', own.id).single()
    expect(row?.shared_section_id).toBeNull()
    await svc().from('landing_sections').delete().eq('id', own.id)

    const { data: none } = await svc().from('landing_shared_sections').select('id').eq('type', type)
    expect(none).toEqual([])
  })

  it('a row of an excluded type put in by hand is refused by save and add too', async () => {
    const { data: rogue, error } = await svc().from('landing_shared_sections').insert({ name: 'FA-7.12 test — rogue form', type: 'inquiry_form' }).select('id').single()
    if (error != null) throw new Error(error.message)
    sharedIds.push(rogue.id)
    const reason = `This type cannot be shared. ${NON_SHAREABLE_SECTION_TYPES.get('inquiry_form')}`
    expect(await saveSharedSection(rogue.id, { name: 'x', content: {} })).toEqual({ success: false, error: reason })
    expect(await addSharedSectionToPage(pageIds['fa712-a']!, rogue.id)).toEqual({ success: false, error: reason })
  })

  it('offer_prices (lane B) is refused by name before it exists', async () => {
    const r = await createSharedSection({ name: 'FA-7.12 test — prices', type: 'offer_prices' })
    // Unknown to the registry until FA-7.13 lands: refused either way, never created.
    expect(r.success).toBe(false)
  })
})

describe('only an admin calls the new actions (red proofs)', () => {
  const UUID = '00000000-0000-4000-8000-000000000712'
  const calls: [string, () => Promise<unknown>][] = [
    ['createSharedSection', () => createSharedSection({ name: 'FA-7.12 test — x', type: 'rich_text' })],
    ['saveSharedSection', () => saveSharedSection(UUID, { name: 'x', content: {} })],
    ['deleteSharedSection', () => deleteSharedSection(UUID)],
    ['addSharedSectionToPage', () => addSharedSectionToPage(UUID, UUID)],
    ['saveSectionAsShared', () => saveSectionAsShared(UUID, 'x')],
    ['detachSharedSection', () => detachSharedSection(UUID)],
    ['saveSharedSectionPlacement', () => saveSharedSectionPlacement(UUID, { background: 'cream', visible: true })],
    ['requestSharedSectionUploadUrl', () => requestSharedSectionUploadUrl(UUID, { contentType: 'image/jpeg', size: 100 })],
    ['setLandingPageSeasonCalendar', () => setLandingPageSeasonCalendar(UUID, null)],
  ]
  for (const who of ['angler', 'anon'] as const) {
    it.each(calls)(`${who === 'anon' ? 'signed out' : 'a signed-in angler'}: %s refused`, async (_name, call) => {
      h.as = who
      await expect(call()).rejects.toBeInstanceOf(UnauthorizedError)
      expect(h.copies).toHaveLength(0)
      expect(h.signedUploads).toHaveLength(0)
    })
  }

  it('nothing was written by the refused calls', async () => {
    const { data } = await svc().from('landing_shared_sections').select('id').eq('name', 'FA-7.12 test — x')
    expect(data).toEqual([])
  })
})

describe('requestSharedSectionUploadUrl', () => {
  it('signs one new object under shared/<id>/', async () => {
    const created = await createSharedSection({ name: 'FA-7.12 test — upload', type: 'rich_text' })
    const id = (created as { sharedSectionId: string }).sharedSectionId
    sharedIds.push(id)
    const r = await requestSharedSectionUploadUrl(id, { contentType: 'image/webp', size: 1000 })
    expect(r).toMatchObject({ success: true, path: expect.stringMatching(new RegExp(`^shared/${id}/[0-9a-f-]{36}\\.webp$`)) })
    expect(await requestSharedSectionUploadUrl(id, { contentType: 'text/html', size: 10 })).toMatchObject({ success: false })
    expect(await requestSharedSectionUploadUrl(id, { contentType: 'image/jpeg', size: 11 * 1024 * 1024 })).toMatchObject({ success: false })
  })
})
