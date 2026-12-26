/**
 * Who may see and save the Pages section (FA-A.30), against the real local Auth and database. The fakes
 * are Next's request scope (a cookie jar, the cache) and the public site's refresh route.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'

const h = vi.hoisted(() => ({ jar: new Map<string, string>(), site: vi.fn() }))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...h.jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { h.jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: <T,>(fn: T) => fn }))
vi.mock('@fa/db/landing-admin', async (original) => {
  const real = await original<typeof import('@fa/db/landing-admin')>()
  return { ...real, listLandingPagesForAdmin: vi.fn(real.listLandingPagesForAdmin), getLandingPageForAdmin: vi.fn(real.getLandingPageForAdmin) }
})

import { env } from '@fa/db/env'
import { getLandingPageForAdmin, listLandingPagesForAdmin, sectionsWithNoGuide } from '@fa/db/landing-admin'
import { createServiceClient } from '@fa/db/server'
import { verifyPreviewToken } from '@fa/db/cms/preview-link'
import { cmsRefreshSchema } from '@fa/db/shared/cms/change'
import { signIn } from '@/actions/auth'
import * as actions from '@/actions/pages'
import PanelLayout from '@/app/(panel)/layout'
import PagesPage from '@/app/(panel)/pages/page'
import EditPage from '@/app/(panel)/pages/[id]/page'
import { GET as openPreview } from '@/app/(panel)/pages/[id]/preview/route'
import { GET as openPreviewAt } from '@/app/(panel)/pages/preview/route'
import SectionPage from '@/app/(panel)/pages/[id]/sections/[sectionId]/page'
import NewSectionPage from '@/app/(panel)/pages/[id]/sections/new/page'
import WatersPage from '@/app/(panel)/pages/[id]/waters/page'
import WaterPage from '@/app/(panel)/pages/[id]/waters/[waterId]/page'
import SharedPage from '@/app/(panel)/pages/shared/page'
import SharedSectionPage from '@/app/(panel)/pages/shared/[id]/page'
import CalendarPage from '@/app/(panel)/pages/shared/calendars/[id]/page'
import CountryPage from '@/app/(panel)/pages/countries/[slug]/page'
import NewPage from '@/app/(panel)/pages/countries/[slug]/new/page'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const SECRET = 'test-secret-shared-with-the-site-00001'
const ID = 'a1300000-0000-4000-8000-000000000001'

let offer: TestOfferPage
beforeEach(async () => {
  h.jar.clear()
  vi.clearAllMocks()
  h.site.mockImplementation(async () => Response.json({ ok: true }))
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).startsWith('http://localhost:3999') ? h.site(String(input), init) : realFetch(input, init))
  env.PANEL_SITE_SECRET = SECRET
  env.PUBLIC_SITE_URL = 'http://localhost:3999'
  offer = await createTestOfferPage({ title: 'FA-A.30 access page' })
})
afterEach(async () => { await offer.remove() })
beforeAll(async () => {
  const { error } = await createServiceClient().from('landing_pages').insert({ ...hidden, kind: 'page', hub_slug: 'finland', h1: 'Hidden', meta_title: 'Hidden', meta_description: 'Hidden' })
  if (error != null) throw new Error(error.message)
})
afterAll(async () => { await createServiceClient().from('landing_pages').delete().eq('id', hidden.id) })
const realFetch = globalThis.fetch
afterAll(() => { vi.unstubAllGlobals() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

const params = <T,>(value: T) => ({ params: Promise.resolve(value) })
const preview = (id: string) => openPreview(new Request(`http://localhost:3420/pages/${id}/preview`), params({ id }))
const previewAt = (path: string) => openPreviewAt(new Request(`http://localhost:3420/pages/preview?path=${encodeURIComponent(path)}`))
const told = () => h.site.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string) as unknown)

const NOTHING = {} as never
/** Nobody makes a page at this address; `hidden` is a blank page somebody could publish or delete. */
const NEW_SLUG = 'a31-should-not-exist'
const hidden = { id: randomUUID(), slug: `a31-hidden-${randomUUID().slice(0, 8)}` }
const hubPages = async () => (await createServiceClient().from('landing_pages').select('id, slug, visible').in('slug', [NEW_SLUG, hidden.slug])).data
/** A call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  createPageFromOffer:          () => actions.createPageFromOffer({ hubSlug: 'patagonia', slug: NEW_SLUG, offerId: offer.offerId }),
  createBlankPage:              () => actions.createBlankPage({ hubSlug: 'patagonia', slug: NEW_SLUG }),
  duplicatePage:                () => actions.duplicatePage({ hubSlug: 'patagonia', slug: NEW_SLUG, sourceId: offer.pageId }),
  changePageAddress:            () => actions.changePageAddress(hidden.id, 'never-written'),
  setPagePublic:                () => actions.setPagePublic(hidden.id, true),
  deletePage:                   () => actions.deletePage(hidden.id),
  saveLandingPage:              () => actions.saveLandingPage(offer.pageId, NOTHING),
  saveLandingSection:           () => actions.saveLandingSection(offer.pageId, null, { type: 'guide_portraits', background: 'cream', visible: true, content: {} }),
  setLandingSectionVisible:     async () => actions.setLandingSectionVisible((await offer.sectionIds())[0]!, false),
  reorderLandingSections:       async () => actions.reorderLandingSections(offer.pageId, (await offer.sectionIds()).reverse()),
  deleteLandingSection:         async () => actions.deleteLandingSection((await offer.sectionIds())[0]!),
  createSharedSection:          () => actions.createSharedSection({ type: 'rich_text', name: 'Should not exist' }),
  saveSharedSection:            () => actions.saveSharedSection(ID, NOTHING),
  deleteSharedSection:          () => actions.deleteSharedSection(ID),
  addSharedSectionToPage:       () => actions.addSharedSectionToPage(offer.pageId, ID),
  saveSectionAsShared:          async () => actions.saveSectionAsShared((await offer.sectionIds())[0]!, 'Should not exist'),
  detachSharedSection:          async () => actions.detachSharedSection((await offer.sectionIds())[0]!),
  saveSharedSectionPlacement:   async () => actions.saveSharedSectionPlacement((await offer.sectionIds())[0]!, { background: 'grain', visible: false }),
  setLandingPageSeasonCalendar: () => actions.setLandingPageSeasonCalendar(offer.pageId, null),
  requestLandingUploadUrl:      () => actions.requestLandingUploadUrl(offer.pageId, { contentType: 'image/jpeg', size: 1000 }),
  requestHubCalendarUploadUrl:  () => actions.requestHubCalendarUploadUrl('patagonia', { contentType: 'image/jpeg', size: 1000 }),
  requestSharedSectionUploadUrl: () => actions.requestSharedSectionUploadUrl(ID, { contentType: 'image/jpeg', size: 1000 }),
  createSeasonCalendar:         () => actions.createSeasonCalendar('sweden', 'Should not exist'),
  saveSeasonCalendar:           () => actions.saveSeasonCalendar(ID, NOTHING),
  setDefaultSeasonCalendar:     () => actions.setDefaultSeasonCalendar(ID, true),
  deleteSeasonCalendar:         () => actions.deleteSeasonCalendar(ID),
  searchWaterCatalog:           () => actions.searchWaterCatalog(offer.pageId, 'Ranga'),
  addWaterToPage:               () => actions.addWaterToPage(offer.pageId, 'way/1'),
  removeWaterFromPage:          () => actions.removeWaterFromPage(offer.pageId, ID),
  moveWaterOnPage:              () => actions.moveWaterOnPage(offer.pageId, ID, 'up'),
  saveMapWater:                 () => actions.saveMapWater(offer.pageId, ID, NOTHING),
  listPickerBuckets:            () => actions.listPickerBuckets(),
  listStorageFolder:            () => actions.listStorageFolder('landing', '', 0),
  copyStoragePhoto:             () => actions.copyStoragePhoto(offer.pageId, 'landing', 'x.jpg'),
  copyStoragePhotoToHub:        () => actions.copyStoragePhotoToHub('patagonia', 'landing', 'x.jpg'),
  saveHubFields:                () => actions.saveHubFields('patagonia', NOTHING),
  setExperienceCmsLive:         () => actions.setExperienceCmsLive(offer.offerId, true),
}

const screens: Record<string, () => ReactNode | Promise<ReactNode>> = {
  list: () => PagesPage({}),
  page: () => EditPage(params({ id: offer.pageId })),
  section: async () => SectionPage({ ...params({ id: offer.pageId, sectionId: (await offer.sectionIds())[0]! }), searchParams: Promise.resolve({}) }),
  'new section': () => NewSectionPage({ ...params({ id: offer.pageId }), searchParams: Promise.resolve({ type: 'rich_text' }) }),
  waters: () => WatersPage(params({ id: offer.pageId })),
  water: () => WaterPage(params({ id: offer.pageId, waterId: ID })),
  shared: () => SharedPage({}),
  'shared section': () => SharedSectionPage(params({ id: ID })),
  calendar: () => CalendarPage(params({ id: ID })),
  country: () => CountryPage(params({ slug: 'patagonia' })),
  'new page': () => NewPage(params({ slug: 'patagonia' })),
}

describe('RED: an account that is neither admin nor staff', () => {
  it('every Pages screen is empty under "No access", and no page is read', async () => {
    await signInAs(ANGLER)
    for (const [name, open] of Object.entries(screens)) {
      const content = await open()
      expect(content, name).toBeNull()
      const screen = renderToStaticMarkup(await PanelLayout({ children: content }))
      expect(screen).toContain('No access')
      expect(screen).not.toContain('Pages')
    }
    expect(listLandingPagesForAdmin).not.toHaveBeenCalled()
    expect(getLandingPageForAdmin).not.toHaveBeenCalled()
  })

  it.each(Object.keys(calls) as (keyof typeof calls)[])('%s is refused, with no session and as an angler; nothing is written or sent', async (name) => {
    const state = async () => [await offer.row(), await offer.sectionIds(), await offer.audit(), await hubPages()]
    const before = await state()
    expect(before[3]).toEqual([{ ...hidden, visible: false }])
    await expect(calls[name]()).rejects.toThrow('Not authenticated')
    await signInAs(ANGLER)
    await expect(calls[name]()).rejects.toThrow('staff role required')
    expect(await state()).toEqual(before)
    expect(h.site).not.toHaveBeenCalled()
  })

  it('gets no preview link: back to the list, which says why', async () => {
    for (const open of [() => preview(offer.pageId), () => previewAt(`/finland/${hidden.slug}`), async () => { await signInAs(ANGLER); return preview(offer.pageId) }]) {
      expect((await open()).headers.get('location')).toBe('http://localhost:3420/pages')
    }
    expect(getLandingPageForAdmin).not.toHaveBeenCalled()
  })
})

describe('staff', () => {
  beforeEach(() => signInAs(STAFF))

  it('changes a section: audited as that person, the site told by page id', async () => {
    const [section] = await offer.sectionIds()
    expect(await actions.setLandingSectionVisible(section!, false)).toMatchObject({ success: true, changed: true })
    const { data: audit } = await createServiceClient().from('audit_log').select('changed_by, new_data').eq('record_id', section!)
    expect(audit).toEqual([{ changed_by: STAFF.id, new_data: expect.objectContaining({ visible: false }) }])
    const [address, init] = h.site.mock.calls[0]!
    expect(address).toBe('http://localhost:3999/api/cms-refresh')
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual', headers: { authorization: `Bearer ${SECRET}` } })
    expect(told()).toEqual([{ type: 'pages', pageIds: [offer.pageId] }])
  })

  it('knows a “Your guides” that shows visitors nobody, and says nothing about one that shows somebody (FA-A.33)', async () => {
    const db = createServiceClient()
    const JON = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'
    const hiddenGuide = { id: randomUUID(), full_name: 'Hidden Fixture', country: 'Argentina', is_hidden: true }
    expect((await db.from('guides').insert(hiddenGuide)).error).toBeNull()
    const [section] = await offer.sectionIds()
    const choose = (...ids: string[]) => db.from('landing_sections').update({ items: ids.map(guide_id => ({ guide_id })) }).eq('id', section!)
    const offerShows = (show_on_page: boolean) => db.from('experience_guides').update({ show_on_page }).eq('experience_id', offer.offerId)
    const flagged = async () => sectionsWithNoGuide((await getLandingPageForAdmin(offer.pageId))!)
    try {
      expect(await flagged()).toEqual([])            // nobody chosen, the offer has Jon
      await offerShows(false)
      expect(await flagged()).toEqual([section])     // nobody chosen, the offer has nobody
      await choose(hiddenGuide.id)
      expect(await flagged()).toEqual([section])     // only a hidden guide
      await choose(hiddenGuide.id, JON)
      expect(await flagged()).toEqual([])
      await choose(hiddenGuide.id)
      await offerShows(true)
      expect(await flagged()).toEqual([section])     // the choice wins, so the offer's Jon does not help
      await db.from('landing_sections').update({ visible: false }).eq('id', section!)
      expect(await flagged()).toEqual([])            // switched off: nothing to say
    } finally {
      await db.from('guides').delete().eq('id', hiddenGuide.id)
      await db.from('audit_log').delete().eq('record_id', hiddenGuide.id)
    }
  })

  it('publishes a ready offer page and switches it back', async () => {
    for (const live of [true, false]) {
      expect(await actions.setExperienceCmsLive(offer.offerId, live)).toMatchObject({ success: true, changed: true })
      expect((await offer.row()).visible).toBe(live)
      expect((await offer.audit()).at(-1)).toEqual({ changed_by: STAFF.id, old_data: { visible: !live }, new_data: { visible: live } })
    }
    expect(told()).toHaveLength(2)
  })

  it('RED: an unready offer page is refused with the reasons, and the old version stays', async () => {
    const unready = await createTestOfferPage({ title: 'FA-A.30 unready page', ready: false })
    try {
      expect(await actions.setExperienceCmsLive(unready.offerId, true)).toEqual({
        success: false, error: 'The new page cannot go live yet.',
        problems: ['The page has no visible inquiry form section, so visitors could not send an inquiry.'],
      })
      expect((await unready.row()).visible).toBe(false)
      expect(told()).toEqual([])
    } finally {
      await unready.remove()
    }
  })

  it('makes, publishes, hides and deletes a page under a country: audited as that person, the site told each time', async () => {
    const db = createServiceClient()
    // Norway: the web suite runs beside this one and names every page of Patagonia.
    const slug = `a31-staff-${randomUUID().slice(0, 8)}`
    const norway = await createTestOfferPage({ title: 'FA-A.31 made by staff', country: 'Norway', hubSlug: 'norway' })
    const made = await actions.createPageFromOffer({ hubSlug: 'norway', slug, offerId: norway.offerId })
    if (!made.success) {
      await norway.remove()
      throw new Error(made.error)
    }
    try {
      // Linked to its offer, as pages were before FA-A.33.
      await db.from('landing_pages').update({ experience_id: norway.offerId }).eq('id', made.pageId)
      expect(await actions.setPagePublic(made.pageId, true)).toMatchObject({ success: true, changed: true })
      // RED: the offer's address redirects now, so its version switch is refused and nothing is written.
      expect(await actions.setExperienceCmsLive(norway.offerId, true)).toEqual({
        success: false, error: `This address now redirects to /norway/${slug}. Hide that page first, then switch the version.`,
      })
      expect([(await norway.row()).visible, await norway.audit()]).toEqual([false, []])
      expect(await actions.deletePage(made.pageId)).toEqual({ success: false, error: 'This page is public. Hide it first.' })
      expect(await actions.setPagePublic(made.pageId, false)).toMatchObject({ success: true, changed: true })
      expect(await actions.deletePage(made.pageId)).toMatchObject({ success: true })
      const { data: audit } = await db.from('audit_log').select('operation, changed_by').eq('record_id', made.pageId).order('changed_at')
      expect(audit).toEqual(['INSERT', 'UPDATE', 'UPDATE', 'DELETE'].map(operation => ({ operation, changed_by: STAFF.id })))
      expect(told()).toEqual(Array(4).fill({ type: 'pages', pageIds: [made.pageId] }))
    } finally {
      await db.from('landing_pages').delete().eq('id', made.pageId)
      await db.from('audit_log').delete().eq('record_id', made.pageId)
      await db.from('landing_retired_addresses').delete().eq('slug', slug)
      await norway.remove()
    }
  })

  it('saves a country’s settings: audited as that person, the site told', async () => {
    const db = createServiceClient()
    const read = async () => (await db.from('destination_hubs').select('h1, season_months, peak_months, species').eq('slug', 'finland').single()).data!
    const before = await read()
    const payload = (h1: string) => ({ h1, seasonMonths: before.season_months, peakMonths: before.peak_months, species: before.species })
    const since = new Date().toISOString()
    try {
      expect(await actions.saveHubFields('finland', payload('Finland by staff'))).toMatchObject({ success: true })
      expect((await read()).h1).toBe('Finland by staff')
      const { data: audit } = await db.from('audit_log').select('changed_by, new_data').eq('table_name', 'destination_hubs').eq('changed_by', STAFF.id).gte('changed_at', since)
      expect(audit).toHaveLength(1)
      expect(JSON.stringify(audit![0]!.new_data)).toContain('Finland by staff')
      expect(told()).toEqual([{ type: 'hubs' }])
    } finally {
      await actions.saveHubFields('finland', payload(before.h1))
      await db.from('audit_log').delete().eq('table_name', 'destination_hubs').eq('changed_by', STAFF.id).gte('changed_at', since)
    }
  })

  it.each<[string, () => void]>([
    ['the site answers 500', () => h.site.mockImplementation(async () => new Response(null, { status: 500 }))],
    ['the site is down', () => h.site.mockRejectedValue(new Error('ECONNREFUSED'))],
    ['the site redirects', () => h.site.mockImplementation(async () => new Response(null, { status: 308, headers: { location: 'https://elsewhere.test' } }))],
    ['there is no secret', () => { env.PANEL_SITE_SECRET = undefined }],
  ])('when %s, the save stands and the failure is logged, without the secret', async (_name, breakSite) => {
    breakSite()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const [section] = await offer.sectionIds()
    expect(await actions.setLandingSectionVisible(section!, false)).toMatchObject({ success: true, changed: true })
    expect((await getLandingPageForAdmin(offer.pageId))!.sections.find(s => s.id === section)!.visible).toBe(false)
    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls.flat().join(' ')).toContain('the public site was not refreshed')
    expect(log.mock.calls.flat().join(' ')).not.toContain(SECRET)
    log.mockRestore()
  })

  it('every message the panel sends is one the site accepts', async () => {
    await actions.setLandingSectionVisible((await offer.sectionIds())[0]!, false)
    expect(told()).toHaveLength(1)
    for (const message of told()) expect(cmsRefreshSchema.safeParse(message).success).toBe(true)
  })

  it('a preview by address, from a card of another preview: to that page\'s own preview link, hidden or not', async () => {
    const answer = await previewAt(`/finland/${hidden.slug}`)
    expect([answer.status, answer.headers.get('location')]).toEqual([307, `http://localhost:3420/pages/${hidden.id}/preview`])
    // Red: an address with no page, and one that is not an address of ours, lead nowhere.
    for (const path of ['/finland/no-such-page', 'https://example.com', '']) expect((await previewAt(path)).status, path).toBe(404)
  })

  it('one click on a preview: a link for that page on the site, never stored', async () => {
    const answer = await preview(offer.pageId)
    const url = new URL(answer.headers.get('location')!)
    expect([answer.status, url.origin, url.pathname]).toEqual([307, 'http://localhost:3999', `${offer.path}/preview`])
    expect(verifyPreviewToken(SECRET, url.searchParams.get('link'))?.pageId).toBe(offer.pageId)
    expect(answer.headers.get('cache-control')).toContain('no-store')
    expect((await preview(ID)).status).toBe(404)
    env.PANEL_SITE_SECRET = undefined
    expect((await preview(offer.pageId)).status).toBe(503)
  })
})
