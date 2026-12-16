/**
 * FA-7.11 — the CMS foundation against the local Supabase stack (migration 20261215010000).
 *
 *   ‣ One shared section on two pages: both pages draw the same content — on the page, in the forms'
 *     species and in the FAQ JSON-LD — and the guide it names counts on both pages for guide profiles.
 *   ‣ Pages by kind: an offer's page and a hub's page are read by offer and by hub, public (visible only)
 *     and preview (admin, hidden too); they are not at /<hub>/<slug> and not in the sitemap list.
 *   ‣ Calendar: a page draws the calendar it chose, otherwise its hub's default; with two calendars on
 *     one hub, /admin/hubs reads and saves the default (tj 2026-12-15, addition 3).
 *
 * Fixtures live under hubs no seeded page uses (finland, new-zealand) and are removed afterwards; the
 * new-zealand hub page is the FA-7.14 migration's, hidden for the run and shown again after.
 */
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

vi.mock('next/cache', () => ({
  updateTag: vi.fn(),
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
import {
  getExperienceLandingPage,
  getExperienceLandingPagePreview,
  getGuideLandingPages,
  getHubLandingPage,
  getHubLandingPagePreview,
  getLandingPage,
  getLandingPagePreview,
  getVisibleLandingPages,
} from './landing-queries'
import { getHubSeasonCalendarForAdmin } from './hubs-admin'
import { saveHubSeasonCalendar } from '@/actions/hub-season-calendar'
import { saveLandingSection } from '@/actions/landing'
import { buildLandingJsonLd } from '@/lib/seo/landing-jsonld'
import { landingPagePath } from '@/lib/landing/page'

const HUB = 'finland'
const PAGE_A = 'f7110000-0000-4000-8000-0000000000a1'
const PAGE_B = 'f7110000-0000-4000-8000-0000000000b1'
const SHARED_SPECIES = 'f7110000-0000-4000-8000-0000000000c1'
const SHARED_FAQ = 'f7110000-0000-4000-8000-0000000000c2'
const SHARED_GUIDES = 'f7110000-0000-4000-8000-0000000000c3'
const CAL_DEFAULT = 'f7110000-0000-4000-8000-0000000000d1'
const CAL_OTHER = 'f7110000-0000-4000-8000-0000000000d2'
const EXP_PAGE = 'f7110000-0000-4000-8000-0000000000e1'
/** FA-7.14: the hub page is the migration's own (one per hub); the test hides it and shows it again after. */
let HUB_PAGE = ''
const OFFER = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101'          // seed: active, slug seed-backcountry-day-nz
const OFFER_SLUG = 'seed-backcountry-day-nz'
const GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'          // seed: active, not hidden

const FAQ = [{ question: 'Do I need a licence?', answer: 'Your guide arranges it.' }]
const months = (month: number) => [{ month, note: null, link_label: null, link_href: null }]
const pageRow = (id: string, slug: string) => ({
  id, kind: 'page', hub_slug: HUB, slug, meta_title: `CMS ${slug}`, meta_description: 'Test page', h1: `CMS ${slug}`, visible: true,
})

async function cleanUp(): Promise<void> {
  const db = createServiceClient()
  await db.from('landing_pages').delete().in('id', [PAGE_A, PAGE_B, EXP_PAGE])   // sections cascade
  await db.from('landing_shared_sections').delete().in('id', [SHARED_SPECIES, SHARED_FAQ, SHARED_GUIDES])
  await db.from('hub_season_calendars').delete().in('hub_slug', [HUB])
  await db.from('audit_log').delete().eq('table_name', 'hub_season_calendars').in('record_id', [CAL_DEFAULT, CAL_OTHER])
}

beforeAll(async () => {
  await cleanUp()
  const db = createServiceClient()
  const must = (r: { error: { message: string } | null }) => { if (r.error != null) throw new Error(r.error.message) }

  must(await db.from('hub_season_calendars').insert([
    // A multi-row insert sends NULL, not the column default, for a key one row lacks: both say it.
    { id: CAL_DEFAULT, hub_slug: HUB, name: 'Default', is_default: true, months: months(6), species: [] },
    { id: CAL_OTHER, hub_slug: HUB, name: 'Lapland', is_default: false, months: months(8), species: [] },
  ]))
  must(await db.from('landing_shared_sections').insert([
    { id: SHARED_SPECIES, name: 'Finnish species', type: 'species_cards', heading: 'What you fish for', items: [{ name: 'Grayling', photos: [] }, { name: 'Pike', photos: [] }] },
    { id: SHARED_FAQ, name: 'Licence FAQ', type: 'faq', heading: 'Questions', items: FAQ },
    { id: SHARED_GUIDES, name: 'Our guide', type: 'guide_portraits', heading: 'Your guides', items: [{ guide_id: GUIDE }] },
  ]))
  must(await db.from('landing_pages').insert([
    pageRow(PAGE_A, 'cms-a'),
    { ...pageRow(PAGE_B, 'cms-b'), season_calendar_id: CAL_OTHER },
  ]))
  for (const page of [PAGE_A, PAGE_B]) {
    must(await db.from('landing_sections').insert([
      { page_id: page, type: 'where_when', position: 0 },
      { page_id: page, type: 'species_cards', position: 1, shared_section_id: SHARED_SPECIES },
      { page_id: page, type: 'faq', position: 2, shared_section_id: SHARED_FAQ },
      { page_id: page, type: 'guide_portraits', position: 3, shared_section_id: SHARED_GUIDES },
      { page_id: page, type: 'inquiry_form', position: 4 },
    ]))
  }
  must(await db.from('landing_pages').insert([
    { id: EXP_PAGE, kind: 'experience', hub_slug: 'new-zealand', experience_id: OFFER, meta_title: 'Backcountry', meta_description: 'Offer page', h1: 'Backcountry day', visible: false },
  ]))
  const hubPage = await db.from('landing_pages').select('id').eq('kind', 'hub').eq('hub_slug', 'new-zealand').single()
  if (hubPage.error != null) throw new Error(hubPage.error.message)
  HUB_PAGE = hubPage.data.id
  must(await db.from('landing_pages').update({ visible: false }).eq('id', HUB_PAGE))
})

afterAll(async () => {
  await cleanUp()
  await createServiceClient().from('landing_pages').update({ visible: true }).eq('id', HUB_PAGE)
})

describe('a shared section on two pages', () => {
  it('both pages draw the same content: the page, the forms’ species and the FAQ JSON-LD', async () => {
    const a = await getLandingPage(HUB, 'cms-a')
    const b = await getLandingPage(HUB, 'cms-b')
    if (a == null || b == null) throw new Error('both test pages must be visible')

    const shared = (page: typeof a, type: string) => page.sections.find(s => s.type === type)
    for (const type of ['species_cards', 'faq']) {
      expect(shared(a, type)?.items).toEqual(shared(b, type)?.items)
      expect(shared(a, type)?.heading).toBe(shared(b, type)?.heading)
    }
    expect(shared(a, 'faq')?.items).toEqual(FAQ)
    expect(shared(a, 'faq')?.sharedSectionId).toBe(SHARED_FAQ)

    expect(a.refs.species).toEqual(['Grayling', 'Pike'])
    expect(b.refs.species).toEqual(a.refs.species)

    const faqA = buildLandingJsonLd(a, 'https://x.test').faq
    expect(faqA).not.toBeNull()
    expect(buildLandingJsonLd(b, 'https://x.test').faq).toEqual(faqA)
    expect(JSON.stringify(faqA)).toContain('Do I need a licence?')
  })

  it('the guide a shared section names counts on both pages for the guide’s profile', async () => {
    const pages = (await getGuideLandingPages())[GUIDE] ?? []
    expect(pages.map(p => landingPagePath(p))).toEqual(expect.arrayContaining(['/finland/cms-a', '/finland/cms-b']))
  })

  it('a change to the shared section changes both pages', async () => {
    await createServiceClient().from('landing_shared_sections').update({ heading: 'Licences, simply' }).eq('id', SHARED_FAQ)
    const [a, b] = await Promise.all([getLandingPage(HUB, 'cms-a'), getLandingPage(HUB, 'cms-b')])
    expect(a?.sections.find(s => s.type === 'faq')?.heading).toBe('Licences, simply')
    expect(b?.sections.find(s => s.type === 'faq')?.heading).toBe('Licences, simply')
  })
})

describe('pages by kind', () => {
  it('an offer’s page: hidden → no public read, the preview has it at /experiences/<offer slug>', async () => {
    expect(await getExperienceLandingPage(OFFER)).toBeNull()
    const preview = await getExperienceLandingPagePreview(OFFER)
    expect(preview?.kind).toBe('experience')
    expect(preview?.experienceSlug).toBe(OFFER_SLUG)
    expect(preview != null ? landingPagePath(preview) : null).toBe(`/experiences/${OFFER_SLUG}`)
  })

  it('a hub’s page: hidden → no public read, the preview has it at /<hub>', async () => {
    expect(await getHubLandingPage('new-zealand')).toBeNull()
    const preview = await getHubLandingPagePreview('new-zealand')
    expect(preview?.kind).toBe('hub')
    expect(preview != null ? landingPagePath(preview) : null).toBe('/new-zealand')
  })

  it('visible, both read publicly — and neither is at /<hub>/<slug> nor in the sitemap list', async () => {
    await createServiceClient().from('landing_pages').update({ visible: true }).in('id', [EXP_PAGE, HUB_PAGE])
    try {
      expect((await getExperienceLandingPage(OFFER))?.id).toBe(EXP_PAGE)
      expect((await getHubLandingPage('new-zealand'))?.id).toBe(HUB_PAGE)
      const listed = (await getVisibleLandingPages()).map(p => `${p.hubSlug}/${p.slug}`)
      expect(listed).toContain('finland/cms-a')
      expect(listed.some(p => p.startsWith('new-zealand'))).toBe(false)
      expect(await getLandingPagePreview('new-zealand', 'null')).toBeNull()
    } finally {
      await createServiceClient().from('landing_pages').update({ visible: false }).in('id', [EXP_PAGE, HUB_PAGE])
    }
  })
})

describe('season calendars: the page’s choice, else the hub’s default', () => {
  it('a page that chose a calendar draws it; a page that chose none draws the default', async () => {
    expect((await getLandingPage(HUB, 'cms-a'))?.refs.seasonCalendar?.months.map(m => m.month)).toEqual([6])
    expect((await getLandingPage(HUB, 'cms-b'))?.refs.seasonCalendar?.months.map(m => m.month)).toEqual([8])
  })

  it('two calendars on one hub: /admin/hubs reads the default and lists only the pages that draw it', async () => {
    const calendar = await getHubSeasonCalendarForAdmin(HUB)
    expect(calendar?.months).toEqual(months(6))
    expect(calendar?.pages).toEqual(['/finland/cms-a'])
  })

  it('two calendars on one hub: saving in /admin/hubs changes the default and leaves the other alone', async () => {
    const result = await saveHubSeasonCalendar(HUB, { months: months(5), species: [] } as never)
    expect(result).toEqual({ success: true, changed: true })
    const { data } = await createServiceClient().from('hub_season_calendars').select('id, months').eq('hub_slug', HUB).order('name')
    expect(data).toEqual([
      { id: CAL_DEFAULT, months: months(5) },
      { id: CAL_OTHER, months: months(8) },
    ])
  })
})

describe('"Your guides" with no guides: the panel save by page kind (tj 2026-12-15)', () => {
  const empty = {
    type: 'guide_portraits', background: 'grain' as const, visible: true,
    content: { eyebrow: null, heading: 'Your guides', subtitle: null, body: null, photos: [], items: [] },
  }

  it('red: on a page page the panel refuses it at the guide list; nothing is added', async () => {
    const before = await createServiceClient().from('landing_sections').select('id').eq('page_id', PAGE_A)
    const result = await saveLandingSection(PAGE_A, null, empty)
    expect(result).toEqual({ success: false, error: 'Some fields need fixing.', fieldErrors: { 'content.items': 'Add at least one guide' } })
    const after = await createServiceClient().from('landing_sections').select('id').eq('page_id', PAGE_A)
    expect(after.data?.length).toBe(before.data?.length)
  })

  it('on an experience page it saves, and the stored list is empty', async () => {
    const result = await saveLandingSection(EXP_PAGE, null, empty)
    if (!result.success || !('sectionId' in result)) throw new Error(`save failed: ${JSON.stringify(result)}`)
    const { data } = await createServiceClient().from('landing_sections').select('type, items').eq('id', String(result.sectionId)).single()
    expect(data).toEqual({ type: 'guide_portraits', items: [] })
  })
})
