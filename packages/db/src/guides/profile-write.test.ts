/**
 * FA-A.33 — writes of a guide's public profile that meet another write, and which pages hiding a guide
 * names, against the local stack. Who may call is tested in apps/admin/src/tests/guide-profile-access.test.tsx.
 */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '../server'
import type { GuideProfile } from '../shared/guides/profile'
import { createTestGuide, localPsql, type TestGuide } from '../testing/guide-facts'
import { createTestOfferPage, type TestOfferPage } from '../testing/offer-page'
import { hideGuide, saveGuide } from './profile-write'
import { sitePagesOfGuide } from './site-pages'

const db = createServiceClient()
const tag = randomUUID().slice(0, 8)
const slugOf = (name: string) => `t-${name}-${tag}`
const by = { userId: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03', changed: () => {} }
const sql = (q: string) => { const r = localPsql(q); if (!r.ok) throw new Error(r.err); return r.out }
const profile = (full_name: string): GuideProfile => ({
  full_name, country: 'Norway', city: null, bio: null, languages: [], fish_expertise: [], years_experience: null,
  avatar_url: null, cover_url: null, landscape_url: null, instagram_url: null, youtube_url: null,
})

/** Runs `statement` in a transaction that stays open for a moment; resolves once it is written, not yet committed. */
async function uncommitted(statement: string) {
  const psql = spawn('psql', [process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'])
  const closed = new Promise<number | null>(resolve => { psql.on('close', resolve) })
  const written = new Promise<void>(resolve => { psql.stdout.once('data', () => resolve()) })
  psql.stdin.end(`begin; ${statement} returning 'written'; select pg_sleep(1.5); commit;`)
  await written
  return { closed }
}

let one: TestGuide
let two: TestGuide
beforeAll(async () => {
  one = await createTestGuide(`Race one ${tag}`)
  two = await createTestGuide(`Race two ${tag}`)
  sql(`update public.guides set status = 'pending', is_hidden = true where id in ('${one.id}', '${two.id}')`)
})
afterAll(async () => { await one.remove(); await two.remove() })
const slugIn = (id: string) => sql(`select coalesce(slug, '-') from public.guides where id = '${id}'`)

describe('RED: two people at once', () => {
  it('the address is not changed when the profile is shown on the site in the meantime', async () => {
    sql(`update public.guides set slug = '${slugOf('shown')}' where id = '${one.id}'`)
    const { closed } = await uncommitted(`update public.guides set status = 'active', is_hidden = false where id = '${one.id}'`)
    expect(sql(`select status from public.guides where id = '${one.id}'`)).toBe('pending')
    expect(await saveGuide(by, one.id, profile(`Race one ${tag}`), { slug: slugOf('moved') })).toEqual({ ok: false, refusal: 'changed' })
    expect(await closed).toBe(0)
    expect(sql(`select status || ' ' || slug from public.guides where id = '${one.id}'`)).toBe(`active ${slugOf('shown')}`)
  })

  it('two guides saved with the same address: one gets it, the other is told it is taken', async () => {
    const { closed } = await uncommitted(`update public.guides set slug = '${slugOf('same')}' where id = '${one.id}'`)
    expect(await saveGuide(by, two.id, profile(`Race two ${tag}`), { slug: slugOf('same') })).toEqual({ ok: false, refusal: 'slug_taken' })
    expect(await closed).toBe(0)
    expect([slugIn(one.id), slugIn(two.id)]).toEqual([slugOf('same'), '-'])
  })
})

describe('the pages hiding a guide names', () => {
  let offer: TestOfferPage
  let guide: TestGuide
  let linkedId = ''
  const paths = async () => (await sitePagesOfGuide(guide.id)).map(p => p.path)

  beforeAll(async () => {
    guide = await createTestGuide(`On pages ${tag}`)
    sql(`update public.guides set status = 'active', is_hidden = false, slug = '${slugOf('pages')}' where id = '${guide.id}'`)
    offer = await createTestOfferPage({ title: `Pages ${tag}`, country: 'Norway', hubSlug: 'norway' })
    const { data, error } = await db.from('landing_pages').insert({
      kind: 'page', hub_slug: 'norway', slug: slugOf('linked'), experience_id: offer.offerId, visible: true, meta_title: 't', meta_description: 't', h1: 't',
    }).select('id').single()
    if (error != null) throw new Error(error.message)
    linkedId = data.id
    const { error: failed } = await db.from('landing_sections').insert({ page_id: linkedId, type: 'guide_portraits', position: 0, visible: true, items: [] })
    if (failed != null) throw new Error(failed.message)
  })
  afterAll(async () => {
    await db.from('landing_pages').delete().eq('id', linkedId)
    await db.from('landing_retired_addresses').delete().eq('slug', slugOf('linked'))
    await offer.remove()
    await guide.remove()
  })

  it('the country’s page, while it draws the guides of its offers by itself', async () => {
    expect(await paths()).not.toContain('/norway')
    sql(`update public.experience_guides set guide_id = '${guide.id}' where experience_id = '${offer.offerId}'`)
    expect(await paths()).toContain('/norway')
    expect(await hideGuide(by, guide.id, [])).toMatchObject({ refusal: 'confirm', pages: expect.arrayContaining([expect.objectContaining({ path: '/norway' })]) })
    sql(`update public.experience_guides set show_on_page = false where experience_id = '${offer.offerId}'`)
    expect(await paths()).not.toContain('/norway')
    sql(`update public.experience_guides set show_on_page = true where experience_id = '${offer.offerId}'`)
  })

  it('not a page under a country with nobody chosen: it draws nobody, whatever its offer', async () => {
    expect(await paths()).not.toContain(`/norway/${slugOf('linked')}`)
    sql(`update public.landing_sections set items = '[{"guide_id":"${guide.id}"}]' where page_id = '${linkedId}'`)
    expect(await paths()).toContain(`/norway/${slugOf('linked')}`)
  })
})
