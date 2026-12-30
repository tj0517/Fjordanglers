/**
 * A guide's public profile in the new panel (FA-A.33, FA-A.45), against the real local Auth and database: who may
 * write it, what is refused without a write, whose id each write leaves, and that the profile and FA's own
 * fields about the guide do not touch each other. The fakes are Next's request scope and the site at `fetch`.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { env } from '@fa/db/env'
import { getGuideTrips, readGuideTripChoices } from '@fa/db/guide-trips'
import { createServiceClient } from '@fa/db/server'
import { createTestGuide, localPsql, type TestGuide } from '@fa/db/testing/guide-facts'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), unstable_cache: <T,>(fn: T) => fn }))
vi.mock('next/navigation', async orig => ({ ...await orig<typeof import('next/navigation')>(), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import { signIn } from '@/actions/auth'
import { decideField } from '@/actions/guides'
import * as actions from '@/actions/guide-profile'
import ProfilePage from '@/app/(panel)/guides/[id]/profile/page'
import NewGuidePage from '@/app/(panel)/guides/new/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const SITE = 'http://localhost:3998'
const realFetch = globalThis.fetch
let siteTold: unknown[] = []

const db = createServiceClient()
const tag = randomUUID().slice(0, 8)
const slugOf = (name: string) => `t-${name}-${tag}`
const sql = (q: string) => { const r = localPsql(q); if (!r.ok) throw new Error(r.err); return r.out }

let guideAccount: RoleTestUser
let guide: TestGuide
let offer: TestOfferPage | null = null
const created: string[] = []

const PROFILE = {
  full_name: 'Daryl Test', country: 'New Zealand', city: 'Turangi', bio: 'About', languages: ['English'], fish_expertise: ['Brown Trout'], years_experience: 5,
  avatar_url: null as string | null, cover_url: null, landscape_url: null, instagram_url: null, youtube_url: null,
}

/** The whole of what the profile screen sends. */
const SCREEN = { avatarUrl: null as string | null, backgroundUrl: null as string | null, bio: 'About the river', tripIds: [] as string[] }

beforeAll(async () => { guideAccount = await createRoleTestUser('guide') })
afterAll(async () => { await guideAccount.remove() })
beforeEach(async () => {
  jar.clear()
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = 'test-secret-for-the-guide-profile-01'
  env.PUBLIC_SITE_URL = SITE
  siteTold = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(SITE)) return realFetch(input, init)
    siteTold.push(JSON.parse(String(init?.body)))
    return Response.json({ ok: true })
  }))
  guide = await createTestGuide(`FA-A.33 guide ${tag}`)
  sql(`update public.guides set is_hidden = true where id = '${guide.id}'`)
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await offer?.remove()
  offer = null
  for (const id of created.splice(0)) sql(`delete from public.guides where id = '${id}'; delete from public.audit_log where record_id = '${id}'`)
  sql(`delete from public.audit_log where table_name = 'guide_photos' and coalesce(new_data, old_data)->>'guide_id' = '${guide.id}'`)
  sql(`delete from public.audit_log where table_name = 'guide_profile_pages' and record_id = '${guide.id}'`)
  await guide.remove()
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

/** One valid call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  createGuideProfile: () => actions.createGuideProfile({ profile: PROFILE, slug: slugOf('nobody') }),
  saveGuideProfile:   () => actions.saveGuideProfile({ guideId: guide.id, ...SCREEN }),
  showGuideOnSite:    () => actions.showGuideOnSite({ guideId: guide.id }),
  hideGuideFromSite:  () => actions.hideGuideFromSite({ guideId: guide.id, seenPages: [] }),
}

const row = () => sql(`select to_jsonb(g) from public.guides g where id = '${guide.id}'`)
/** Rows an action wrote: the trigger's own rows carry no person. */
const audited = (id = guide.id) => sql(`select string_agg(operation || ' ' || changed_by, ',' order by changed_at) from public.audit_log where table_name = 'guides' and record_id = '${id}' and changed_by is not null`)
const save = (over: object = {}) => actions.saveGuideProfile({ guideId: guide.id, ...SCREEN, ...over })
const attached = () => sql(`select string_agg(page_id::text, ',' order by position) from public.guide_profile_pages where guide_id = '${guide.id}'`)

describe('RED: refused, and nothing is written', () => {
  it.each(Object.keys(calls) as (keyof typeof calls)[])('%s without a session, as an angler and as a guide', async name => {
    const before = row()
    await expect(calls[name]()).rejects.toThrow('Not authenticated')
    for (const account of [ANGLER, guideAccount]) {
      await signInAs(account)
      await expect(calls[name]()).rejects.toThrow('staff role required')
    }
    expect(row()).toBe(before)
    expect(sql(`select count(*) from public.guides where slug = '${slugOf('nobody')}'`)).toBe('0')
    expect(siteTold).toEqual([])
  })

  it('both screens show nothing to anyone else', async () => {
    const open = async () => [await ProfilePage({ params: Promise.resolve({ id: guide.id }) }), await NewGuidePage({})]
    expect(await open()).toEqual([null, null])
    await signInAs(guideAccount)
    expect(await open()).toEqual([null, null])
  })

  describe('as staff', () => {
    beforeEach(() => signInAs(STAFF))

    it('showing a guide without a country, with what is missing', async () => {
      sql(`update public.guides set country = '' where id = '${guide.id}'`)
      const before = row()
      expect(await actions.showGuideOnSite({ guideId: guide.id })).toEqual({ ok: false, message: 'Not shown. Still missing: the country. Fill it in first.' })
      expect(row()).toBe(before)
      expect(siteTold).toEqual([])
    })

    it('a taken and a malformed address of a new guide', async () => {
      const before = row()
      const named = () => sql(`select count(*) from public.guides where full_name = '${PROFILE.full_name}'`)
      const guides = named()
      const taken = sql("select slug from public.guides where slug is not null and status = 'active' limit 1")
      for (const [slug, text] of [[taken, 'Another guide already has this address.'], ['Daryl Test', expect.stringContaining('lowercase')], ['a--b', expect.stringContaining('lowercase')]] as const) {
        const answer = { ok: false, message: 'Not saved: some fields need fixing.', fields: { slug: text } }
        expect(await actions.createGuideProfile({ profile: PROFILE, slug })).toEqual(answer)
      }
      expect(row()).toBe(before)
      expect(named()).toBe(guides)
    })

    it('a photo that is not this guide’s, another column, a page that cannot be a trip, an id that is not there', async () => {
      const before = row()
      for (const photo of ['avatarUrl', 'backgroundUrl']) {
        expect(await save({ [photo]: 'https://example.test/not-theirs.jpg' })).toMatchObject({ ok: false, message: expect.stringContaining('photo') })
      }
      expect(await save({ status: 'active' })).toMatchObject({ ok: false })
      expect(await save({ full_name: 'Someone else' })).toMatchObject({ ok: false })
      const country = sql("select id from public.landing_pages where kind = 'hub' and hub_slug = 'patagonia'")
      for (const id of [country, randomUUID()]) expect(await save({ tripIds: [id] })).toMatchObject({ ok: false, message: expect.stringContaining('trips') })
      expect(attached()).toBe('')
      const nobody = { guideId: randomUUID() }
      const gone = { ok: false, message: 'This guide is not here any more.' }
      expect(await actions.saveGuideProfile({ ...nobody, ...SCREEN })).toEqual(gone)
      expect(await actions.showGuideOnSite(nobody)).toEqual(gone)
      expect(await actions.hideGuideFromSite({ ...nobody, seenPages: [] })).toEqual(gone)
      expect(row()).toBe(before)
      expect(siteTold).toEqual([])
    })
  })
})

describe.each([['staff', STAFF], ['admin', ADMIN]])('%s', (_role, account) => {
  beforeEach(() => signInAs(account))

  it('makes a guide from a name and a country alone: off the site, with that person’s id', async () => {
    const empty = { ...PROFILE, city: null, bio: null, languages: [], fish_expertise: [], years_experience: null }
    const result = await actions.createGuideProfile({ profile: empty, slug: '' })
    if (!result.ok) throw new Error(result.message)
    created.push(result.guideId)
    expect(sql(`select status || ' ' || is_hidden || ' ' || (slug is null) || ' ' || (verified_at is null) from public.guides where id = '${result.guideId}'`)).toBe('pending true true true')
    expect(audited(result.guideId)).toBe(`INSERT ${account.id}`)
  })

  it('saves, shows and hides; each write names the person and tells the site which guide', async () => {
    sql(`insert into public.guide_photos (guide_id, url) values ('${guide.id}', 'https://example.test/${tag}.jpg')`)
    expect(await save({ avatarUrl: `https://example.test/${tag}.jpg` })).toEqual({ ok: true, guideId: guide.id })
    expect(await actions.showGuideOnSite({ guideId: guide.id })).toEqual({ ok: true, guideId: guide.id })
    expect(sql(`select status || ' ' || is_hidden || ' ' || (slug <> '') || ' ' || (verified_at is not null) || ' ' || avatar_url from public.guides where id = '${guide.id}'`))
      .toBe(`active false true true https://example.test/${tag}.jpg`)
    expect(await actions.hideGuideFromSite({ guideId: guide.id, seenPages: [] })).toEqual({ ok: true, guideId: guide.id })
    expect(sql(`select status || ' ' || is_hidden from public.guides where id = '${guide.id}'`)).toBe('active true')
    expect(audited()).toBe(Array(3).fill(`UPDATE ${account.id}`).join(','))
    expect(siteTold).toEqual(Array(3).fill({ type: 'guide', guideId: guide.id }))
    // The same again changes nothing and leaves no row.
    await save({ avatarUrl: `https://example.test/${tag}.jpg` })
    expect(audited()).toBe(Array(3).fill(`UPDATE ${account.id}`).join(','))
  })

  it('touches only the photos and the description; the background is the cover too', async () => {
    const photo = `https://example.test/${tag}-river.jpg`
    sql(`insert into public.guide_photos (guide_id, url) values ('${guide.id}', '${photo}')`)
    const rest = () => sql(`select (to_jsonb(g) - 'bio' - 'cover_url' - 'landscape_url' - 'updated_at')::text from public.guides g where id = '${guide.id}'`)
    const before = rest()
    expect(await save({ backgroundUrl: photo })).toEqual({ ok: true, guideId: guide.id })
    expect(rest()).toBe(before)
    expect(sql(`select bio || ' ' || (cover_url = '${photo}') || ' ' || (landscape_url = '${photo}') from public.guides where id = '${guide.id}'`)).toBe('About the river true true')
  })

  it('attaches a trip that does not name the guide, says who did it, and gives the choice back to the site', async () => {
    offer = await createTestOfferPage({ title: `FA-A.45 trip ${tag}`, visible: true })
    expect((await readGuideTripChoices(guide.id)).current).toEqual([])
    expect(await save({ tripIds: [offer.pageId] })).toEqual({ ok: true, guideId: guide.id })
    expect(attached()).toBe(offer.pageId)
    expect((await getGuideTrips())[guide.id]).toMatchObject([{ id: offer.pageId, path: offer.path, title: `FA-A.45 trip ${tag}` }])
    expect(await save({ tripIds: [] })).toMatchObject({ ok: true })
    expect(attached()).toBe('')
    expect(sql(`select string_agg(changed_by::text, ',') from public.audit_log where table_name = 'guide_profile_pages' and record_id = '${guide.id}'`)).toBe(`${account.id},${account.id}`)
  })

  it('a page that names the guide is their trip by itself, and saving the screen does not store it', async () => {
    offer = await createTestOfferPage({ title: `FA-A.45 own ${tag}`, visible: true })
    const { error } = await db.from('landing_sections').update({ items: [{ guide_id: guide.id }] }).eq('page_id', offer.pageId).eq('type', 'guide_portraits')
    expect(error).toBeNull()
    expect((await readGuideTripChoices(guide.id)).current).toEqual([offer.pageId])
    expect(await save({ tripIds: [offer.pageId] })).toMatchObject({ ok: true })
    expect(attached()).toBe('')
    expect((await getGuideTrips())[guide.id]).toHaveLength(1)
  })

  it('shows a guide who is active and hidden, as some on prod are', async () => {
    sql(`update public.guides set status = 'active', is_hidden = true, slug = '${slugOf('hidden')}' where id = '${guide.id}'`)
    expect(await actions.showGuideOnSite({ guideId: guide.id })).toEqual({ ok: true, guideId: guide.id })
    expect(sql(`select status || ' ' || is_hidden from public.guides where id = '${guide.id}'`)).toBe('active false')
  })

  it('hiding lists the visible pages that show the guide and waits for a yes to exactly those', async () => {
    await save()
    await actions.showGuideOnSite({ guideId: guide.id })
    offer = await createTestOfferPage({ title: `FA-A.33 hide ${tag}`, visible: true })
    // The country's page draws the guides of its offers by itself.
    const country = { id: sql("select id from public.landing_pages where kind = 'hub' and hub_slug = 'patagonia'"), path: '/patagonia', title: expect.any(String) }
    const listed = { id: offer.pageId, path: offer.path, title: `FA-A.33 hide ${tag}` }

    // Chosen in the section, then only through the offer with nobody chosen.
    const chosen = async (items: { guide_id: string }[]) => {
      const { error } = await db.from('landing_sections').update({ items }).eq('page_id', listed.id).eq('type', 'guide_portraits')
      if (error != null) throw new Error(error.message)
    }
    await chosen([{ guide_id: guide.id }])
    expect(await actions.hideGuideFromSite({ guideId: guide.id, seenPages: [] })).toEqual({ ok: false, confirm: [listed] })
    await chosen([])
    expect(await actions.hideGuideFromSite({ guideId: guide.id, seenPages: [] })).toMatchObject({ ok: true })
    await actions.showGuideOnSite({ guideId: guide.id })
    sql(`update public.experience_guides set guide_id = '${guide.id}' where experience_id = '${offer.offerId}'`)
    expect(await actions.hideGuideFromSite({ guideId: guide.id, seenPages: [randomUUID()] })).toEqual({ ok: false, confirm: [listed, country] })
    expect(sql(`select is_hidden from public.guides where id = '${guide.id}'`)).toBe('f')

    expect(await actions.hideGuideFromSite({ guideId: guide.id, seenPages: [country.id, listed.id] })).toMatchObject({ ok: true })
    expect(sql(`select is_hidden from public.guides where id = '${guide.id}'`)).toBe('t')
  })

  it('the profile and FA’s own fields are separate, both ways', async () => {
    const valueId = await guide.propose('base', 'Taupō')
    const fields = () => sql(`select string_agg(to_jsonb(v)::text, ',' order by id) from public.guide_field_values v where guide_id = '${guide.id}'`)
    const before = fields()
    await save({ bio: 'Rotorua' })
    await actions.showGuideOnSite({ guideId: guide.id })
    expect(fields()).toBe(before)

    const profile = row()
    expect(await decideField({ guideId: guide.id, key: 'base', valueId, decision: { kind: 'confirm' } })).toEqual({ ok: true })
    expect(fields()).not.toBe(before)
    expect(row()).toBe(profile)
  })

  it('sees the profile with its state, and the form of a new guide', async () => {
    const html = renderToStaticMarkup(await ProfilePage({ params: Promise.resolve({ id: guide.id }) }))
    for (const text of ['Public profile', 'Not on the site', 'Show on the site', 'Profile photo', 'Background photo', 'Description', 'Attach a trip', `href="/guides/${guide.id}"`]) expect(html).toContain(text)
    const fresh = renderToStaticMarkup(await NewGuidePage({}))
    expect(fresh).toContain('Create guide')
    expect(fresh).not.toContain('Background photo')
  })
})
