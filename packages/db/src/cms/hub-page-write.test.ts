/**
 * FA-A.31 — pages at /<hub>/<slug>: create, publish, hide, delete, against the local stack. Who may call
 * is tested where the actions are (apps/admin/src/actions/pages-access.test.ts).
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '../server'
import type { CmsChange } from '../shared/cms/change'
import { createTestOfferPage, type TestOfferPage } from '../testing/offer-page'
import { createRoleTestUser, type RoleTestUser } from '../testing/role-user'
import { createBlankPage, createPageFromOffer, deletePage, duplicatePage, publishProblems, setPagePublic, type HubPageResult } from './hub-page-write'

const db = createServiceClient()
const SEED_GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'
const made: string[] = []
const heard: CmsChange[] = []
const tag = randomUUID().slice(0, 8)
const slug = (name: string) => `t-${name}-${tag}`

let staff: RoleTestUser
let patagonia: TestOfferPage
let second: TestOfferPage
let norway: TestOfferPage
const by = () => ({ userId: staff.id, changed: (c: CmsChange) => { heard.push(c) } })

async function ok(result: Promise<HubPageResult>): Promise<string> {
  const r = await result
  if (!r.success) throw new Error(JSON.stringify(r))
  if (!made.includes(r.pageId)) made.push(r.pageId)
  return r.pageId
}
const page = async (id: string) => (await db.from('landing_pages').select('*').eq('id', id).maybeSingle()).data
const sections = async (id: string) => (await db.from('landing_sections').select('*').eq('page_id', id).order('position')).data ?? []
const types = async (id: string) => (await sections(id)).map(s => s.type)
const audit = async (id: string) => (await db.from('audit_log').select('*').eq('record_id', id).order('changed_at')).data ?? []
const iceland = async () => (await db.from('landing_pages').select('id, h1').eq('hub_slug', 'iceland').eq('slug', 'day-trips').single()).data!
const count = async () => (await db.from('landing_pages').select('id', { count: 'exact', head: true })).count

beforeAll(async () => {
  staff = await createRoleTestUser('staff')
  patagonia = await createTestOfferPage({ title: `Offer one ${tag}`, location: 'From the page' })
  second = await createTestOfferPage({ title: `Offer two ${tag}` })
  norway = await createTestOfferPage({ title: `Offer NO ${tag}`, country: 'Norway', hubSlug: 'norway' })
})
afterAll(async () => {
  await db.from('landing_pages').delete().in('id', made)
  await db.from('landing_retired_addresses').delete().like('slug', `%${tag}`)
  await db.from('audit_log').delete().in('record_id', made)
  await Promise.all([patagonia, second, norway].map(o => o.remove()))
  await staff.remove()
})

describe('from an experience', () => {
  it('copies the offer’s page, hidden, linked, with the offer’s guides', async () => {
    const id = await ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('exp'), offerId: patagonia.offerId, location: ' Bariloche ' }))
    expect(await page(id)).toMatchObject({ kind: 'page', visible: false, experience_id: patagonia.offerId, location: 'Bariloche', first_published_at: null, h1: `Offer one ${tag}` })
    const own = await sections(id)
    expect(own.map(s => s.type)).toEqual(['guide_portraits', 'inquiry_form'])
    expect(own[0]?.items).toEqual([{ guide_id: SEED_GUIDE }])
    const [row] = await audit(id)
    expect(row).toMatchObject({ operation: 'INSERT', changed_by: staff.id, new_data: { copied_from: patagonia.pageId, sections: ['guide_portraits', 'inquiry_form'] } })
    expect(heard.at(-1)).toEqual({ type: 'pages', pages: [{ id, path: `/patagonia/${slug('exp')}` }] })
  })

  it('an offer with no page of its own: the default set', async () => {
    const { data: offer } = await db.from('experience_pages').select('id').eq('status', 'active').eq('country', 'Norway').neq('id', norway.offerId).limit(1).single()
    const id = await ok(createPageFromOffer(by(), { hubSlug: 'norway', slug: slug('default'), offerId: offer!.id, location: '' }))
    expect(await types(id)).toEqual(['offer_summary', 'guide_portraits', 'offer_prices', 'inquiry_form'])
    expect(await page(id)).toMatchObject({ location: null, back_href: '/norway', cta_href: '#zapytanie' })
  })

  it('RED: another country’s offer, an archived one, an unknown one', async () => {
    const before = await count()
    const from = (offerId: string) => createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('no'), offerId, location: '' })
    expect(await from(norway.offerId)).toMatchObject({ success: false, error: 'This offer belongs to another country.' })
    expect(await from(randomUUID())).toMatchObject({ success: false })
    await db.from('experience_pages').update({ status: 'archived' }).eq('id', second.offerId)
    expect(await from(second.offerId)).toMatchObject({ success: false, error: 'This offer is archived.' })
    await db.from('experience_pages').update({ status: 'active' }).eq('id', second.offerId)
    expect(await count()).toBe(before)
  })
})

describe('blank', () => {
  it('has its title from the address, a price list to fill in and no offer', async () => {
    const id = await ok(createBlankPage(by(), { hubSlug: 'finland', slug: slug('blank') }))
    expect(await page(id)).toMatchObject({ h1: `T blank ${tag}`, experience_id: null, visible: false })
    expect(await types(id)).toEqual(['offer_summary', 'guide_portraits', 'price_list', 'inquiry_form'])
  })

  it.each([['taken', 'patagonia'], ['preview', 'patagonia'], ['Bad Slug', 'patagonia'], ['fine', 'atlantis']])('RED: address “%s” under %s', async (name, hubSlug) => {
    if (name === 'taken') await ok(createBlankPage(by(), { hubSlug, slug: slug('taken') }))
    const before = await count()
    const result = await createBlankPage(by(), { hubSlug, slug: name === 'taken' ? slug('taken') : name })
    expect(result.success).toBe(false)
    if (name === 'taken') expect(result).toMatchObject({ fieldErrors: { slug: `There is already a page at /patagonia/${slug('taken')}.` } })
    expect(await count()).toBe(before)
  })
})

describe('duplicate', () => {
  const copy = async (name: string, link: Parameters<typeof duplicatePage>[1]['link'], hubSlug = 'patagonia', sourceId?: string) =>
    duplicatePage(by(), { hubSlug, slug: slug(name), sourceId: sourceId ?? (await iceland()).id, link })

  it('an Iceland page under Patagonia with another offer', async () => {
    const source = await iceland()
    const id = await ok(copy('other', { type: 'other', offerId: patagonia.offerId }))
    const copied = await types(id)
    expect(await page(id)).toMatchObject({ h1: source.h1, experience_id: patagonia.offerId, season_calendar_id: null, location: 'Test region', visible: false })
    expect(copied).not.toContain('price_list')
    if ((await types(source.id)).includes('price_list')) expect(copied.filter(t => t === 'offer_prices')).toHaveLength(1)
    for (const s of await sections(id)) expect(JSON.stringify(s.items)).not.toMatch(/"offer_id":\s*"/)
  })

  it('an Iceland page under Patagonia without an offer: the same sections, photos and waters', async () => {
    const source = await iceland()
    const id = await ok(copy('none', { type: 'none' }))
    expect(await types(id)).toEqual(await types(source.id))
    expect((await page(id))?.experience_id).toBeNull()
    expect((await sections(id)).map(s => [s.photos, s.shared_section_id])).toEqual((await sections(source.id)).map(s => [s.photos, s.shared_section_id]))
    const waters = async (p: string) => (await db.from('map_water_pages').select('water_id, position').eq('page_id', p).order('position')).data
    expect(await waters(id)).toEqual(await waters(source.id))
  })

  it('the same offer: only in its own country; its guides are written down', async () => {
    const id = await ok(copy('same', { type: 'same' }, 'patagonia', patagonia.pageId))
    expect(await page(id)).toMatchObject({ experience_id: patagonia.offerId, location: 'From the page' })
    expect((await sections(id))[0]?.items).toEqual([{ guide_id: SEED_GUIDE }])
    expect(await copy('same-no', { type: 'same' }, 'norway', patagonia.pageId)).toMatchObject({ success: false, error: 'This offer belongs to another country.' })
    expect(await copy('same-none', { type: 'same' })).toMatchObject({ success: false, error: 'The page to copy has no offer.' })
  })

  it('RED: an unknown page', async () => {
    expect(await copy('unknown', { type: 'none' }, 'patagonia', randomUUID())).toMatchObject({ success: false })
  })
})

describe('publish, hide, delete', () => {
  it('one public page per offer, with a message that names the other', async () => {
    const make = (name: string) => ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug(name), offerId: second.offerId, location: '' }))
    const [first, other] = [await make('pub-a'), await make('pub-b')]
    expect(await setPagePublic(by(), first, true)).toMatchObject({ success: true, changed: true })
    expect(await setPagePublic(by(), other, true)).toMatchObject({
      success: false, problems: [`This offer already has a public page: “Offer two ${tag}” (/patagonia/${slug('pub-a')}). Hide that one first.`],
    })
    expect(await deletePage(by(), first)).toMatchObject({ success: false, error: 'This page is public. Hide it first.' })
    expect(await setPagePublic(by(), first, false)).toMatchObject({ success: true, changed: true })
    expect(await setPagePublic(by(), other, true)).toMatchObject({ success: true, changed: true })
    expect((await audit(first)).slice(1).map(a => [a.old_data, a.new_data, a.changed_by])).toEqual([
      [{ visible: false }, { visible: true }, staff.id], [{ visible: true }, { visible: false }, staff.id],
    ])
    await setPagePublic(by(), other, false)
  })

  it('two people publishing at once: one page is public, the other gets the same message', async () => {
    const make = (name: string) => ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug(name), offerId: second.offerId, location: '' }))
    const ids = [await make('race-a'), await make('race-b')]
    const results = await Promise.all(ids.map(id => setPagePublic(by(), id, true)))
    expect(results.filter(r => r.success)).toHaveLength(1)
    expect(results.find(r => !r.success)).toMatchObject({ problems: [expect.stringContaining('already has a public page')] })
    for (const id of ids) await setPagePublic(by(), id, false)
  })

  it('RED: no form, an offer that is not active; a page without an offer needs neither', async () => {
    const id = await ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('refused'), offerId: second.offerId, location: '' }))
    await db.from('landing_sections').update({ visible: false }).eq('page_id', id).eq('type', 'inquiry_form')
    await db.from('experience_pages').update({ status: 'draft' }).eq('id', second.offerId)
    expect(await setPagePublic(by(), id, true)).toMatchObject({ success: false, problems: [expect.stringContaining('not active'), expect.stringContaining('no visible inquiry form')] })
    expect(await publishProblems(db, id)).toHaveLength(2)
    expect((await page(id))?.visible).toBe(false)
    await db.from('experience_pages').update({ status: 'active' }).eq('id', second.offerId)
    // The H1 cannot be emptied at all: the column refuses it.
    expect((await db.from('landing_pages').update({ h1: ' ' }).eq('id', id)).error?.message).toContain('landing_pages_h1_length')

    const blank = await ok(createBlankPage(by(), { hubSlug: 'sweden', slug: slug('free') }))
    expect(await setPagePublic(by(), blank, true)).toMatchObject({ success: true, changed: true })
  })

  it('deletes a hidden page and an offer’s hidden version, with the content in the audit row', async () => {
    const id = await ok(createBlankPage(by(), { hubSlug: 'patagonia', slug: slug('gone') }))
    await setPagePublic(by(), id, true)
    await setPagePublic(by(), id, false)
    expect(await deletePage(by(), id)).toMatchObject({ success: true, changed: true })
    expect(await page(id)).toBeNull()
    expect((await audit(id)).at(-1)).toMatchObject({ operation: 'DELETE', changed_by: staff.id, old_data: { slug: slug('gone'), sections: expect.arrayContaining([expect.objectContaining({ type: 'price_list' })]) } })
    const retired = async () => (await db.from('landing_retired_addresses').select('slug').eq('slug', slug('gone'))).data
    expect(await retired()).toHaveLength(1)
    await setPagePublic(by(), await ok(createBlankPage(by(), { hubSlug: 'patagonia', slug: slug('gone') })), true)
    expect(await retired()).toHaveLength(0)

    const version = await createTestOfferPage({ title: `Version ${tag}`, visible: true })
    expect(await deletePage(by(), version.pageId)).toMatchObject({ success: false, error: expect.stringContaining('Switch the offer back') })
    await db.from('landing_pages').update({ visible: false }).eq('id', version.pageId)
    expect(await deletePage(by(), version.pageId)).toMatchObject({ success: true })
    expect((await db.from('experience_pages').select('status').eq('id', version.offerId).single()).data?.status).toBe('active')
    await version.remove()
  })

  it('RED: a hub page is neither published nor deleted here', async () => {
    const { data: hub } = await db.from('landing_pages').select('id, visible').eq('kind', 'hub').eq('hub_slug', 'patagonia').single()
    expect(await deletePage(by(), hub!.id)).toMatchObject({ success: false, error: 'A country’s own page cannot be deleted.' })
    expect(await setPagePublic(by(), hub!.id, false)).toMatchObject({ success: false })
    expect((await page(hub!.id))?.visible).toBe(hub!.visible)
  })
})
