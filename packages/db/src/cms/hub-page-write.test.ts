/**
 * FA-A.31 — pages at /<hub>/<slug>: create, publish, hide, delete, against the local stack. Who may call
 * is tested where the actions are (apps/admin/src/tests/pages-access.test.tsx).
 */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '../server'
import type { CmsChange } from '../shared/cms/change'
import { createTestOfferPage, type TestOfferPage } from '../testing/offer-page'
import { createRoleTestUser, type RoleTestUser } from '../testing/role-user'
import { changePageAddress, createBlankPage, createPageFromOffer, deletePage, duplicatePage, publishProblems, setPagePublic, type HubPageResult } from './hub-page-write'

const db = createServiceClient()
const SEED_GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'
const OTHER_GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04'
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
const guides = async (id: string) => (await sections(id)).filter(s => s.type === 'guide_portraits').map(s => (s.items as { guide_id: string }[]).map(i => i.guide_id))
const choose = async (pageId: string, ids: string[]) => {
  const { error } = await db.from('landing_sections').update({ items: ids.map(guide_id => ({ guide_id })) }).eq('page_id', pageId).eq('type', 'guide_portraits')
  if (error != null) throw new Error(error.message)
}
const types = async (id: string) => (await sections(id)).map(s => s.type)
const audit = async (id: string) => (await db.from('audit_log').select('*').eq('record_id', id).order('changed_at')).data ?? []
const iceland = async () => (await db.from('landing_pages').select('id, h1').eq('hub_slug', 'iceland').eq('slug', 'day-trips').single()).data!
const count = async () => (await db.from('landing_pages').select('id', { count: 'exact', head: true }).like('slug', `%${tag}`)).count

beforeAll(async () => {
  staff = await createRoleTestUser('staff')
  patagonia = await createTestOfferPage({ title: `Offer one ${tag}` })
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
    const id = await ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('exp'), offerId: patagonia.offerId }))
    expect(await page(id)).toMatchObject({ kind: 'page', visible: false, experience_id: patagonia.offerId, location: null, first_published_at: null, h1: `Offer one ${tag}` })
    const own = await sections(id)
    expect(own.map(s => s.type)).toEqual(['guide_portraits', 'inquiry_form'])
    expect(own[0]?.items).toEqual([{ guide_id: SEED_GUIDE }])
    const [row] = await audit(id)
    expect(row).toMatchObject({ operation: 'INSERT', changed_by: staff.id, new_data: { copied_from: patagonia.pageId, sections: ['guide_portraits', 'inquiry_form'] } })
    expect(heard.at(-1)).toEqual({ type: 'pages', pages: [{ id, path: `/patagonia/${slug('exp')}` }] })
  })

  it('keeps the guides chosen on the offer’s page, in their order; a section with nobody chosen gets the offer’s (FA-A.33)', async () => {
    await choose(patagonia.pageId, [OTHER_GUIDE, SEED_GUIDE])
    const { error } = await db.from('landing_sections').insert({ page_id: patagonia.pageId, type: 'guide_portraits', position: 9, visible: true, background: 'cream', items: [] })
    expect(error).toBeNull()
    try {
      const id = await ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('kept'), offerId: patagonia.offerId }))
      expect(await guides(id)).toEqual([[OTHER_GUIDE, SEED_GUIDE], [SEED_GUIDE]])
    } finally {
      await db.from('landing_sections').delete().eq('page_id', patagonia.pageId).eq('position', 9)
      await choose(patagonia.pageId, [])
    }
  })

  it('keeps them when the offer has no guides at all', async () => {
    const offer = await createTestOfferPage({ title: `No guides ${tag}` })
    try {
      await db.from('experience_guides').delete().eq('experience_id', offer.offerId)
      await choose(offer.pageId, [OTHER_GUIDE])
      const id = await ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('only-page'), offerId: offer.offerId }))
      expect(await guides(id)).toEqual([[OTHER_GUIDE]])
      for (const [name, link] of [['copy-same', { type: 'same' }], ['copy-none', { type: 'none' }]] as const) {
        expect(await guides(await ok(duplicatePage(by(), { hubSlug: 'patagonia', slug: slug(name), sourceId: offer.pageId, link })))).toEqual([[OTHER_GUIDE]])
      }
      // tj, 2026-12-19: a copy that gets another offer starts with that offer's guides.
      const other = await ok(duplicatePage(by(), { hubSlug: 'patagonia', slug: slug('copy-other'), sourceId: offer.pageId, link: { type: 'other', offerId: patagonia.offerId } }))
      expect(await guides(other)).toEqual([[SEED_GUIDE]])
      await db.from('landing_pages').delete().in('id', made).eq('experience_id', offer.offerId)
    } finally {
      await offer.remove()
    }
  })

  it('a shared “Your guides” with people in it stays shared; an empty one becomes the copy’s own, with the offer’s guides', async () => {
    const shared = randomUUID()
    const { error } = await db.from('landing_shared_sections').insert({ id: shared, name: `Guides ${tag}`, type: 'guide_portraits', heading: 'Shared words', items: [{ guide_id: OTHER_GUIDE }] })
    expect(error).toBeNull()
    const own = db.from('landing_sections')
    try {
      await own.update({ shared_section_id: shared }).eq('page_id', patagonia.pageId).eq('type', 'guide_portraits')
      const kept = await ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('shared'), offerId: patagonia.offerId }))
      expect((await sections(kept))[0]).toMatchObject({ shared_section_id: shared, items: [] })
      await db.from('landing_shared_sections').update({ items: [] }).eq('id', shared)
      const filled = await ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('unshared'), offerId: patagonia.offerId }))
      expect((await sections(filled))[0]).toMatchObject({ shared_section_id: null, heading: 'Shared words', items: [{ guide_id: SEED_GUIDE }] })
      await db.from('landing_pages').delete().eq('id', kept)
    } finally {
      await db.from('landing_sections').update({ shared_section_id: null }).eq('page_id', patagonia.pageId).eq('type', 'guide_portraits')
      await db.from('landing_shared_sections').delete().eq('id', shared)
    }
  })

  it('an offer with no page of its own: the default set', async () => {
    const { data: offer } = await db.from('experience_pages').select('id').eq('status', 'active').eq('country', 'Norway').neq('id', norway.offerId).limit(1).single()
    const id = await ok(createPageFromOffer(by(), { hubSlug: 'norway', slug: slug('default'), offerId: offer!.id }))
    expect(await types(id)).toEqual(['offer_summary', 'guide_portraits', 'offer_prices', 'inquiry_form'])
    expect(await page(id)).toMatchObject({ location: null, back_href: '/norway', cta_href: '#zapytanie' })
  })

  it('RED: another country’s offer, an archived one, an unknown one', async () => {
    const before = await count()
    const from = (offerId: string) => createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('no'), offerId })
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
    expect(await page(id)).toMatchObject({ h1: source.h1, experience_id: patagonia.offerId, season_calendar_id: null, location: null, visible: false })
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
    expect(await page(id)).toMatchObject({ experience_id: patagonia.offerId, location: null })
    expect((await sections(id))[0]?.items).toEqual([{ guide_id: SEED_GUIDE }])
    expect(await copy('same-no', { type: 'same' }, 'norway', patagonia.pageId)).toMatchObject({ success: false, error: 'This offer belongs to another country.' })
    expect(await copy('same-none', { type: 'same' })).toMatchObject({ success: false, error: 'The page to copy has no offer.' })
  })

  it('RED: an unknown page', async () => {
    expect(await copy('unknown', { type: 'none' }, 'patagonia', randomUUID())).toMatchObject({ success: false })
  })
})

describe('the address of a page never public (FA-A.33)', () => {
  const taken = (at: string) => ({ success: false, fieldErrors: { slug: `There is already a page at /patagonia/${at}.` } })

  it('changes, is audited with the person, and the site hears of the new one; the same again writes nothing', async () => {
    const id = await ok(createBlankPage(by(), { hubSlug: 'patagonia', slug: slug('addr') }))
    heard.length = 0
    expect(await changePageAddress(by(), id, ` ${slug('addr-new')} `)).toEqual({ success: true, changed: true, pageId: id })
    expect(await page(id)).toMatchObject({ slug: slug('addr-new'), visible: false, h1: expect.any(String) })
    expect((await audit(id)).at(-1)).toMatchObject({ operation: 'UPDATE', changed_by: staff.id, old_data: { slug: slug('addr') }, new_data: { slug: slug('addr-new') } })
    expect(heard).toEqual([{ type: 'pages', pages: [{ id, path: `/patagonia/${slug('addr-new')}` }] }])
    expect(await changePageAddress(by(), id, slug('addr-new'))).toMatchObject({ success: true, changed: false })
    expect(heard).toHaveLength(1)
  })

  it('RED: a page that was public once, also when hidden again; a country’s and an offer’s page; an unknown one', async () => {
    const id = await ok(createBlankPage(by(), { hubSlug: 'patagonia', slug: slug('once') }))
    await ok(setPagePublic(by(), id, true))
    const once = { success: false, error: expect.stringContaining('has been public') }
    expect(await changePageAddress(by(), id, slug('once-new'))).toMatchObject(once)
    await ok(setPagePublic(by(), id, false))
    expect(await changePageAddress(by(), id, slug('once-new'))).toMatchObject(once)
    expect((await page(id))?.slug).toBe(slug('once'))

    const { data: hub } = await db.from('landing_pages').select('id, slug').eq('kind', 'hub').eq('hub_slug', 'sweden').single()
    for (const other of [hub!.id, patagonia.pageId]) {
      const before = await page(other)
      expect(await changePageAddress(by(), other, slug('other'))).toMatchObject({ success: false, error: expect.stringContaining('Only the address of a page under a country') })
      expect(await page(other)).toEqual(before)
    }
    expect(await changePageAddress(by(), randomUUID(), slug('other'))).toMatchObject({ success: false, error: expect.stringContaining('not found') })
  })

  it('RED: a taken, a reserved and a malformed address', async () => {
    const id = await ok(createBlankPage(by(), { hubSlug: 'patagonia', slug: slug('red') }))
    await ok(createBlankPage(by(), { hubSlug: 'patagonia', slug: slug('red-taken') }))
    expect(await changePageAddress(by(), id, slug('red-taken'))).toMatchObject(taken(slug('red-taken')))
    for (const bad of ['preview', 'Trout Week', 'a--b', '', 'x'.repeat(61)]) {
      expect(await changePageAddress(by(), id, bad), bad).toMatchObject({ success: false, fieldErrors: { slug: expect.any(String) } })
    }
    expect((await page(id))?.slug).toBe(slug('red'))
    expect(await audit(id)).toHaveLength(1)
  })

  it('RED: the page is published while its address is being changed', async () => {
    const id = await ok(createBlankPage(by(), { hubSlug: 'patagonia', slug: slug('race') }))
    // A publication that is written but not committed: the change reads the page as never public, then waits.
    const url = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'
    const publishing = spawn('psql', [url, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'])
    const closed = new Promise<number | null>(resolve => { publishing.on('close', resolve) })
    const written = new Promise<void>(resolve => { publishing.stdout.once('data', () => resolve()) })
    publishing.stdin.end(`begin; update public.landing_pages set visible = true where id = '${id}' returning 'written'; select pg_sleep(1.5); commit;`)
    await written
    expect((await page(id))?.first_published_at).toBeNull()
    expect(await changePageAddress(by(), id, slug('race-new'))).toMatchObject({ success: false, error: expect.stringContaining('has been public') })
    expect(await closed).toBe(0)
    expect(await page(id)).toMatchObject({ slug: slug('race'), visible: true })
  })
})

describe('publish, hide, delete', () => {
  it('one public page per offer, with a message that names the other', async () => {
    const make = (name: string) => ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug(name), offerId: second.offerId }))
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
    const make = (name: string) => ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug(name), offerId: second.offerId }))
    const ids = [await make('race-a'), await make('race-b')]
    const results = await Promise.all(ids.map(id => setPagePublic(by(), id, true)))
    expect(results.filter(r => r.success)).toHaveLength(1)
    expect(results.find(r => !r.success)).toMatchObject({ problems: [expect.stringContaining('already has a public page')] })
    for (const id of ids) await setPagePublic(by(), id, false)
  })

  it('RED: no form, an offer that is not active; a page without an offer needs neither', async () => {
    const id = await ok(createPageFromOffer(by(), { hubSlug: 'patagonia', slug: slug('refused'), offerId: second.offerId }))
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
