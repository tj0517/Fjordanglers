/**
 * FA-7.13 — the CMS page of an offer against the local Supabase stack.
 *
 *   ‣ create → hidden page with the starting layout; the address still draws the old page (routing
 *     cmsLive false); switch to new → cmsLive true and the public read returns the page; back to old.
 *   ‣ RED: switching to new is refused with a reason when the page has no visible form, or the offer is
 *     not active; a non-admin is refused in both actions and in the preview read.
 *   ‣ RED (tj 2026-12-16): `saveLandingPage` keeps an experience page's `visible` whatever the form
 *     sends (true on a hidden one, false on a live one); a `page` page still saves it as before.
 *   ‣ The "from" price on the CMS page = the hub card's, for a v2 fixed offer with a price list, a v2
 *     custom offer with a range, and a v1 offer; a change in `experience_prices` changes the page with
 *     no section edited.
 *
 *   ‣ RED (tj 2026-12-16): on a LIVE experience page the only visible inquiry form cannot be hidden
 *     (the switch or the section editor's "shown" box) or deleted; with a second form one may go;
 *     a hidden experience page and a `page` page behave as before.
 *
 * Fixture offers of this file only (Norway, fixed ids), removed afterwards.
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createAnonTestClient, type AnonTestClient } from '@fa/db/testing/anon-client'

vi.mock('next/cache', () => ({
  updateTag: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))

vi.mock('@fa/db/env', async orig => {
  const real = await orig<typeof import('@fa/db/env')>()
  return { ...real, env: { ...real.env, EXPERIENCE_V2_ENABLED: true } }
})

const who = vi.hoisted(() => ({ current: 'admin' as 'admin' | 'angler' }))
const clients: Partial<Record<'admin' | 'angler', AnonTestClient>> = {}
async function signedIn(role: 'admin' | 'angler'): Promise<AnonTestClient> {
  const cached = clients[role]
  if (cached != null) return cached
  const client = createAnonTestClient()
  const { error } = await client.auth.signInWithPassword({ email: `${role}@seed.test`, password: `seed-${role}-password-2026` })
  if (error != null) throw new Error(`seed ${role} sign-in failed: ${error.message}`)
  clients[role] = client
  return client
}

vi.mock('@fa/db/server', async importOriginal => {
  const original = await importOriginal<typeof import('@fa/db/server')>()
  return { ...original, createClient: () => signedIn(who.current) }
})

import { createServiceClient } from '@fa/db/server'
import { getDestinationHub, getExperienceRouting } from '@fa/db/queries'
import { getExperienceCmsAdmin, getExperienceCmsPage, getExperienceCmsPagePreview, getExperienceCmsStates } from '@fa/db/landing-experience'
import { createExperienceCmsPage, setExperienceCmsLive } from '@/actions/experience-cms'
import { LIVE_OFFER_FORM_REFUSAL } from '@fa/db/landing-experience'
import { deleteLandingSection, saveLandingPage, saveLandingSection, setLandingSectionVisible } from '@/actions/landing'
import { formatCents } from '@fa/db/shared/format-price'
import { offerSummarySchema } from '@fa/db/shared/landing/section-types'
import type { LandingPage } from '@fa/db/shared/landing/page'

const RUN = Date.now().toString(36)
const GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'   // seed: active, not hidden ("Jon Seed", Reykjavik)
const OFFERS = {
  fixed:  { id: 'f7130000-7130-4713-8713-0000000000a1', slug: `fa713-fixed-${RUN}` },
  custom: { id: 'f7130000-7130-4713-8713-0000000000a2', slug: `fa713-custom-${RUN}` },
  v1:     { id: 'f7130000-7130-4713-8713-0000000000a3', slug: `fa713-v1-${RUN}` },
  draft:  { id: 'f7130000-7130-4713-8713-0000000000a4', slug: `fa713-draft-${RUN}` },
} as const
const SIDE_PAGE = { id: 'f7130000-7130-4713-8713-0000000000b1', slug: `fa713-side-${RUN}` }
const ids = Object.values(OFFERS).map(o => o.id)
const must = (r: { error: { message: string } | null }) => { if (r.error != null) throw new Error(r.error.message) }

async function cleanUp(): Promise<void> {
  const db = createServiceClient()
  const { data: pages } = await db.from('landing_pages').select('id').in('experience_id', ids)
  const pageIds = [...(pages ?? []).map(p => p.id), SIDE_PAGE.id]
  await db.from('audit_log').delete().eq('table_name', 'landing_pages').in('record_id', pageIds)
  await db.from('landing_pages').delete().in('id', pageIds)   // sections cascade
  await db.from('experience_pages').delete().in('id', ids)    // prices and guide rows cascade
}

beforeAll(async () => {
  await cleanUp()
  const db = createServiceClient()
  const base = { country: 'Norway', region: 'Finnmark', currency: 'EUR', min_days: 1, max_days: 4, max_anglers_per_guide: 2 }
  must(await db.from('experience_pages').insert([
    { ...base, id: OFFERS.fixed.id, slug: OFFERS.fixed.slug, experience_name: 'FA-7.13 fixed', status: 'active', page_version: 2, offer_mode: 'fixed', price_from: 500, price_type: 'per_person' },
    { ...base, id: OFFERS.custom.id, slug: OFFERS.custom.slug, experience_name: 'FA-7.13 custom', status: 'active', page_version: 2, offer_mode: 'custom', price_from_cents: 45_050, price_to_cents: 320_000, price_from: 450.5, price_type: 'per_person' },
    { ...base, id: OFFERS.v1.id, slug: OFFERS.v1.slug, experience_name: 'FA-7.13 v1', status: 'active', page_version: 1, offer_mode: 'fixed', price_from: 650, price_type: 'per_person' },
    { ...base, id: OFFERS.draft.id, slug: OFFERS.draft.slug, experience_name: 'FA-7.13 draft', status: 'draft', page_version: 2, offer_mode: 'fixed', price_from: 500, price_type: 'per_person' },
  ]))
  must(await db.from('experience_prices').insert([
    { experience_id: OFFERS.fixed.id, days: 1, anglers: 2, guide_price_cents: 50_000, currency: 'EUR' },
    { experience_id: OFFERS.fixed.id, days: 2, anglers: 2, guide_price_cents: 90_000, currency: 'EUR' },
  ]))
  must(await db.from('experience_guides').insert(ids.map(id => ({ experience_id: id, guide_id: GUIDE, role: 'primary', status: 'active', show_on_page: true }))))
  must(await db.from('landing_pages').insert({
    id: SIDE_PAGE.id, kind: 'page', hub_slug: 'norway', slug: SIDE_PAGE.slug, meta_title: 'Side page', meta_description: 'Side page', h1: 'Side page', visible: false,
  }))
})

afterAll(cleanUp)
beforeEach(() => { who.current = 'admin' })

const summaryPrice = (page: LandingPage) => {
  const s = page.sections.find(x => x.type === 'offer_summary')
  return offerSummarySchema.parse({ photos: [], items: s?.items }).items[0] ?? null
}

describe('create → switch to new → back to old', () => {
  it('create: a hidden page with the starting layout; the address still draws the old page', async () => {
    expect(await createExperienceCmsPage(OFFERS.fixed.id)).toMatchObject({ success: true, changed: true })
    const state = await getExperienceCmsAdmin(OFFERS.fixed.id)
    expect(state?.page?.visible).toBe(false)
    expect(state?.problems).toEqual([])
    const { data: sections } = await createServiceClient().from('landing_sections').select('type, position').eq('page_id', state!.page!.id).order('position')
    expect(sections?.map(s => s.type)).toEqual(['offer_summary', 'guide_portraits', 'offer_prices', 'step_cards', 'faq', 'inquiry_form'])
    expect(await getExperienceRouting(OFFERS.fixed.slug)).toMatchObject({ cmsLive: false, experienceId: OFFERS.fixed.id })
    expect(await getExperienceCmsPage(OFFERS.fixed.slug, OFFERS.fixed.id)).toBeNull()
    expect((await getExperienceCmsStates())[OFFERS.fixed.id]).toBe('hidden')
    // A second page for the same offer is refused.
    expect(await createExperienceCmsPage(OFFERS.fixed.id)).toMatchObject({ success: false, error: 'This offer already has a CMS page.' })
  })

  it('switch to new: routing says live, the public read draws the page with the offer’s guide and price', async () => {
    expect(await setExperienceCmsLive(OFFERS.fixed.id, true)).toMatchObject({ success: true, changed: true })
    expect(await getExperienceRouting(OFFERS.fixed.slug)).toMatchObject({ cmsLive: true })
    const read = await getExperienceCmsPage(OFFERS.fixed.slug, OFFERS.fixed.id)
    expect(read?.page.sections.find(s => s.type === 'guide_portraits')?.items).toEqual([{ guide_id: GUIDE }])
    expect(read?.page.refs.guides[GUIDE]).toMatchObject({ firstName: 'Jon', base: 'Reykjavik' })
    expect(summaryPrice(read!.page)).toMatchObject({ price_from_cents: 60_000, currency: 'EUR' })
    expect((await getExperienceCmsStates())[OFFERS.fixed.id]).toBe('live')
  })

  it('back to old: routing says not live, the public read is gone; the audit has both switches', async () => {
    expect(await setExperienceCmsLive(OFFERS.fixed.id, false)).toMatchObject({ success: true, changed: true })
    expect(await getExperienceRouting(OFFERS.fixed.slug)).toMatchObject({ cmsLive: false })
    expect(await getExperienceCmsPage(OFFERS.fixed.slug, OFFERS.fixed.id)).toBeNull()
    const pageId = (await getExperienceCmsAdmin(OFFERS.fixed.id))!.page!.id
    const { data: audit } = await createServiceClient().from('audit_log').select('operation, new_data').eq('record_id', pageId).order('changed_at')
    expect(audit?.map(a => [a.operation, (a.new_data as { visible?: boolean }).visible])).toEqual([['INSERT', false], ['UPDATE', true], ['UPDATE', false]])
  })
})

describe('RED: switching to new is refused with a reason', () => {
  it('a page without a visible inquiry form', async () => {
    await createExperienceCmsPage(OFFERS.custom.id)
    const pageId = (await getExperienceCmsAdmin(OFFERS.custom.id))!.page!.id
    must(await createServiceClient().from('landing_sections').update({ visible: false }).eq('page_id', pageId).eq('type', 'inquiry_form'))
    const result = await setExperienceCmsLive(OFFERS.custom.id, true)
    expect(result).toEqual({ success: false, error: 'The new page cannot go live yet.', problems: ['The page has no visible inquiry form section, so visitors could not send an inquiry.'] })
    expect((await getExperienceCmsAdmin(OFFERS.custom.id))?.page?.visible).toBe(false)
    must(await createServiceClient().from('landing_sections').update({ visible: true }).eq('page_id', pageId).eq('type', 'inquiry_form'))
  })

  it('an offer that is not active', async () => {
    await createExperienceCmsPage(OFFERS.draft.id)
    const result = await setExperienceCmsLive(OFFERS.draft.id, true)
    expect(result).toMatchObject({ success: false, problems: [expect.stringMatching(/not active \(it is “draft”\)/)] })
    expect((await getExperienceCmsAdmin(OFFERS.draft.id))?.page?.visible).toBe(false)
  })

  it('a page without an H1: the database refuses an empty H1 at all (CHECK landing_pages_h1_length)', async () => {
    const pageId = (await getExperienceCmsAdmin(OFFERS.custom.id))!.page!.id
    const { error } = await createServiceClient().from('landing_pages').update({ h1: '  ' }).eq('id', pageId)
    expect(error?.message).toMatch(/landing_pages_h1_length/)
  })

  it('a non-admin: both actions and the preview read throw before anything is read or written', async () => {
    who.current = 'angler'
    await expect(createExperienceCmsPage(OFFERS.v1.id)).rejects.toThrow(/admin role required/)
    await expect(setExperienceCmsLive(OFFERS.custom.id, true)).rejects.toThrow(/admin role required/)
    await expect(getExperienceCmsPagePreview(OFFERS.custom.slug, OFFERS.custom.id)).rejects.toThrow(/admin role required/)
    who.current = 'admin'
    expect(await getExperienceCmsAdmin(OFFERS.v1.id)).toMatchObject({ page: null })
    expect((await getExperienceCmsAdmin(OFFERS.custom.id))?.page?.visible).toBe(false)
  })
})

describe('RED (FA-A.31): the switch while the offer’s address redirects to its page under a hub', () => {
  it('refused both ways with a readable message, nothing written; works again once that page is hidden', async () => {
    const db = createServiceClient()
    const pageId = (await getExperienceCmsAdmin(OFFERS.fixed.id))!.page!.id
    const before = (await db.from('landing_pages').select('visible, updated_at').eq('id', pageId).single()).data!
    const audits = async () => (await db.from('audit_log').select('id').eq('record_id', pageId)).data!.length
    const written = await audits()
    must(await db.from('landing_pages').update({ experience_id: OFFERS.fixed.id, visible: true }).eq('id', SIDE_PAGE.id))
    try {
      for (const live of [true, false]) {
        expect(await setExperienceCmsLive(OFFERS.fixed.id, live)).toEqual({
          success: false, error: `This address now redirects to /norway/${SIDE_PAGE.slug}. Hide that page first, then switch the version.`,
        })
      }
      expect((await db.from('landing_pages').select('visible, updated_at').eq('id', pageId).single()).data).toEqual(before)
      expect(await audits()).toBe(written)
    } finally {
      must(await db.from('landing_pages').update({ visible: false }).eq('id', SIDE_PAGE.id))
    }
    expect(await setExperienceCmsLive(OFFERS.fixed.id, true)).toMatchObject({ success: true, changed: true })
    expect(await setExperienceCmsLive(OFFERS.fixed.id, false)).toMatchObject({ success: true, changed: true })
    must(await db.from('landing_pages').update({ experience_id: null }).eq('id', SIDE_PAGE.id))
  })
})

describe('RED (tj 2026-12-16): saveLandingPage keeps an experience page’s visible', () => {
  const payload = (visible: boolean, h1: string) => ({
    metaTitle: 'FA-7.13 SEO', metaDescription: 'FA-7.13 SEO description', h1, heroDescription: '', heroGallery: [],
    ctaLabel: '', ctaHref: '', visible,
  })
  const visibleOf = async (id: string) => (await createServiceClient().from('landing_pages').select('visible, h1').eq('id', id).single()).data

  it('visible = true sent for a hidden experience page → it stays hidden; the H1 still saves', async () => {
    const pageId = (await getExperienceCmsAdmin(OFFERS.custom.id))!.page!.id
    expect(await saveLandingPage(pageId, payload(true, 'Edited while hidden'))).toMatchObject({ success: true })
    expect(await visibleOf(pageId)).toEqual({ visible: false, h1: 'Edited while hidden' })
  })

  it('visible = false sent for a live experience page → it stays live; the H1 still saves', async () => {
    expect(await setExperienceCmsLive(OFFERS.custom.id, true)).toMatchObject({ success: true })
    const pageId = (await getExperienceCmsAdmin(OFFERS.custom.id))!.page!.id
    expect(await saveLandingPage(pageId, payload(false, 'Edited while live'))).toMatchObject({ success: true })
    expect(await visibleOf(pageId)).toEqual({ visible: true, h1: 'Edited while live' })
    await setExperienceCmsLive(OFFERS.custom.id, false)
  })

  it('a page of kind "page" saves visible as before', async () => {
    expect(await saveLandingPage(SIDE_PAGE.id, payload(true, 'Side page'))).toMatchObject({ success: true, changed: true })
    expect((await visibleOf(SIDE_PAGE.id))?.visible).toBe(true)
  })
})

describe('the "from" price = the hub card’s', () => {
  async function both(offer: { id: string; slug: string }) {
    await createExperienceCmsPage(offer.id)
    const page = (await getExperienceCmsPagePreview(offer.slug, offer.id))!.page
    const card = (await getDestinationHub('norway'))!.offers.find(o => o.id === offer.id)!
    return { summary: summaryPrice(page)!, card: card.priceText }
  }

  it.each([
    ['a v2 fixed offer with a price list', OFFERS.fixed, 'from €600 · 1–2 anglers per guide', 60_000],
    ['a v2 custom offer with a range', OFFERS.custom, '€450.50–€3,200 · indicative', 45_050],
    ['a v1 offer', OFFERS.v1, 'from €650 / person', 65_000],
  ])('%s', async (_, offer, cardText, cents) => {
    const { summary, card } = await both(offer)
    expect(card).toBe(cardText)
    expect(summary.price_from_cents).toBe(cents)
    expect(card).toContain(formatCents(summary.price_from_cents!, summary.currency))
  })

  it('a change in experience_prices changes the page, no section edited', async () => {
    const db = createServiceClient()
    const pageId = (await getExperienceCmsAdmin(OFFERS.fixed.id))!.page!.id
    const before = (await db.from('landing_sections').select('updated_at, items').eq('page_id', pageId).order('position')).data
    must(await db.from('experience_prices').update({ guide_price_cents: 40_000 }).eq('experience_id', OFFERS.fixed.id).eq('days', 1))
    const page = (await getExperienceCmsPagePreview(OFFERS.fixed.slug, OFFERS.fixed.id))!.page
    expect(summaryPrice(page)?.price_from_cents).toBe(48_000)
    expect(page.sections.find(s => s.type === 'offer_prices')?.items).toEqual([
      { days: 1, anglers: 2, total_cents: 48_000, currency: 'EUR' },
      { days: 2, anglers: 2, total_cents: 108_000, currency: 'EUR' },
    ])
    expect((await getDestinationHub('norway'))!.offers.find(o => o.id === OFFERS.fixed.id)!.priceText).toBe('from €480 · 1–2 anglers per guide')
    expect((await db.from('landing_sections').select('updated_at, items').eq('page_id', pageId).order('position')).data).toEqual(before)
  })
})

describe('RED (tj 2026-12-16): a live offer page keeps its inquiry form', () => {
  const db = () => createServiceClient()
  let pageId = ''
  let formId = ''
  const formPayload = (visible: boolean) => ({ type: 'inquiry_form', background: 'cream' as const, visible, content: { items: [] } })
  const formRow = async (id: string) => (await db().from('landing_sections').select('id, visible').eq('id', id).maybeSingle()).data

  beforeAll(async () => {
    pageId = (await getExperienceCmsAdmin(OFFERS.fixed.id))!.page!.id
    const { data } = await db().from('landing_sections').select('id').eq('page_id', pageId).eq('type', 'inquiry_form').single()
    formId = data!.id
    expect(await setExperienceCmsLive(OFFERS.fixed.id, true)).toMatchObject({ success: true })
  })

  it('hide (switch) → refused with the reason; the form stays shown', async () => {
    expect(await setLandingSectionVisible(formId, false)).toEqual({ success: false, error: LIVE_OFFER_FORM_REFUSAL })
    expect(await formRow(formId)).toEqual({ id: formId, visible: true })
  })

  it('hide (the section editor’s "shown" box) → refused; the form stays shown', async () => {
    expect(await saveLandingSection(pageId, formId, formPayload(false))).toEqual({ success: false, error: LIVE_OFFER_FORM_REFUSAL })
    expect(await formRow(formId)).toEqual({ id: formId, visible: true })
  })

  it('delete → refused; the form is still there', async () => {
    expect(await deleteLandingSection(formId)).toEqual({ success: false, error: LIVE_OFFER_FORM_REFUSAL })
    expect(await formRow(formId)).toEqual({ id: formId, visible: true })
  })

  it('another section of the live page can still be hidden', async () => {
    const { data } = await db().from('landing_sections').select('id').eq('page_id', pageId).eq('type', 'offer_prices').single()
    expect(await setLandingSectionVisible(data!.id, false)).toMatchObject({ success: true, changed: true })
    expect(await setLandingSectionVisible(data!.id, true)).toMatchObject({ success: true, changed: true })
  })

  it('control: with a second visible form, one may be hidden and deleted — the last one may not', async () => {
    const { data: second } = await db().from('landing_sections')
      .insert({ page_id: pageId, type: 'inquiry_form', position: 50, visible: true, background: 'cream', items: [] }).select('id').single()
    expect(await setLandingSectionVisible(second!.id, false)).toMatchObject({ success: true, changed: true })
    expect(await setLandingSectionVisible(second!.id, true)).toMatchObject({ success: true, changed: true })
    expect(await deleteLandingSection(formId)).toMatchObject({ success: true, changed: true })
    expect(await formRow(formId)).toBeNull()
    expect(await deleteLandingSection(second!.id)).toEqual({ success: false, error: LIVE_OFFER_FORM_REFUSAL })
    formId = second!.id
  })

  it('a hidden experience page: the form may be hidden and deleted as before', async () => {
    expect(await setExperienceCmsLive(OFFERS.fixed.id, false)).toMatchObject({ success: true })
    expect(await setLandingSectionVisible(formId, false)).toMatchObject({ success: true, changed: true })
    expect(await saveLandingSection(pageId, formId, formPayload(true))).toMatchObject({ success: true, changed: true })
    expect(await deleteLandingSection(formId)).toMatchObject({ success: true, changed: true })
  })

  it('a page of kind "page" (visible): its only inquiry form may be hidden and deleted as before', async () => {
    expect((await db().from('landing_pages').select('visible').eq('id', SIDE_PAGE.id).single()).data?.visible).toBe(true)
    const { data: form } = await db().from('landing_sections')
      .insert({ page_id: SIDE_PAGE.id, type: 'inquiry_form', position: 0, visible: true, background: 'cream', items: [] }).select('id').single()
    expect(await setLandingSectionVisible(form!.id, false)).toMatchObject({ success: true, changed: true })
    expect(await setLandingSectionVisible(form!.id, true)).toMatchObject({ success: true, changed: true })
    expect(await deleteLandingSection(form!.id)).toMatchObject({ success: true, changed: true })
  })
})
