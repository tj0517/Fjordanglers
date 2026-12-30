/**
 * FA-A.31 — where an offer lives, on the local stack: the address links lead to, the proxy's redirect
 * targets, and what a linked page takes from its offer (the price, never the guides).
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ unstable_cache: <T,>(fn: T) => fn }))

import { createServiceClient } from './server'
import { createPageFromOffer, createBlankPage, deletePage, setPagePublic } from './cms/hub-page-write'
import { getLinkedPageOffer } from './landing-experience'
import { getLandingPage, getVisibleLandingPages } from './landing-queries'
import { getOfferAddresses, getOfferRedirect, isRetiredPageAddress } from './queries'
import { offerPath } from './shared/offer-path'
import { createAnonTestClient, type AnonTestClient } from './testing/anon-client'
import { createTestOfferPage, type TestOfferPage } from './testing/offer-page'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'

const db = createServiceClient()
const tag = randomUUID().slice(0, 8)
const slug = `t-addr-${tag}`
const path = `/patagonia/${slug}`
const alias = `t-old-${tag}`
const OTHER_GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04'

let staff: RoleTestUser
let offer: TestOfferPage
let pageId = ''
let anon: AnonTestClient
const by = () => ({ userId: staff.id, changed: () => {} })
const publish = (visible: boolean) => setPagePublic(by(), pageId, visible)

beforeAll(async () => {
  anon = createAnonTestClient()
  staff = await createRoleTestUser('staff')
  offer = await createTestOfferPage({ title: `Address ${tag}` })
  const { error } = await db.from('experience_slug_aliases').insert({ slug: alias, experience_id: offer.offerId })
  if (error != null) throw new Error(error.message)
  const made = await createPageFromOffer(by(), { hubSlug: 'patagonia', slug, offerId: offer.offerId })
  if (!made.success) throw new Error(made.error)
  pageId = made.pageId
  // The panel links no page to an offer (FA-A.33); a page linked before still behaves as below.
  const linked = await db.from('landing_pages').update({ experience_id: offer.offerId }).eq('id', pageId)
  if (linked.error != null) throw new Error(linked.error.message)
})
afterAll(async () => {
  await db.from('landing_pages').delete().like('slug', `%${tag}`)
  await db.from('landing_retired_addresses').delete().like('slug', `%${tag}`)
  await db.from('experience_slug_aliases').delete().eq('slug', alias)
  await offer.remove()
  await staff.remove()
})

const current = async () => offerPath(offer.slug, await getOfferAddresses())

describe('the offer’s address', () => {
  it('its own while the page is hidden; the page’s while it is public; its own again when hidden', async () => {
    expect(await current()).toBe(offer.path)
    expect(await getOfferRedirect(anon, offer.slug)).toBeNull()

    expect(await publish(true)).toMatchObject({ success: true })
    expect(await current()).toBe(path)
    expect(await getOfferRedirect(anon, offer.slug)).toBe(path)
    expect(await getOfferRedirect(anon, alias)).toBe(path)
    expect((await getVisibleLandingPages()).map(p => `/${p.hubSlug}/${p.slug}`)).toContain(path)

    expect(await publish(false)).toMatchObject({ success: true })
    expect(await current()).toBe(offer.path)
    expect(await getOfferRedirect(anon, offer.slug)).toBeNull()
    expect(await getOfferRedirect(anon, alias)).toBe(offer.path)
  })

  it('an archived offer whose slug is an alias of another offer leads there; while it is active it stays put', async () => {
    const old = await createTestOfferPage({ title: `Archived ${tag}` })
    try {
      const { error } = await db.from('experience_slug_aliases').insert({ slug: old.slug, experience_id: offer.offerId })
      expect(error).toBeNull()
      expect(await getOfferRedirect(anon, old.slug)).toBeNull()
      await db.from('experience_pages').update({ status: 'archived' }).eq('id', old.offerId)
      expect(await getOfferRedirect(anon, old.slug)).toBe(offer.path)
    } finally {
      await db.from('experience_slug_aliases').delete().eq('slug', old.slug)
      await old.remove()
    }
  })

  it('RED: never to a hidden page, nor for an archived offer, even for a client that reads every row', async () => {
    expect(await getOfferRedirect(db, offer.slug)).toBeNull()
    await publish(true)
    await db.from('experience_pages').update({ status: 'archived' }).eq('id', offer.offerId)
    expect(await getOfferRedirect(db, offer.slug)).toBeNull()
    expect(await getOfferRedirect(db, alias)).toBeNull()
    expect(await current()).toBe(offer.path)
    expect(await getLandingPage('patagonia', slug)).toBeNull()
    await db.from('experience_pages').update({ status: 'active' }).eq('id', offer.offerId)
    expect(await getOfferRedirect(db, offer.slug)).toBe(path)
  })

  it('an unknown slug, and one that is a property of every object', async () => {
    expect(await getOfferRedirect(anon, `no-such-${tag}`)).toBeNull()
    expect(offerPath('constructor', {})).toBe('/experiences/constructor')
  })
})

describe('a page made from the offer in the panel (FA-A.33)', () => {
  it('public, it leaves the offer’s address alone', async () => {
    const other = await createTestOfferPage({ title: `Unlinked ${tag}` })
    try {
      for (const name of ['one', 'two']) {
        const made = await createPageFromOffer(by(), { hubSlug: 'patagonia', slug: `t-${name}-${tag}`, offerId: other.offerId })
        if (!made.success) throw new Error(made.error)
        expect(await setPagePublic(by(), made.pageId, true)).toMatchObject({ success: true, changed: true })
        expect(await getLandingPage('patagonia', `t-${name}-${tag}`)).not.toBeNull()
        expect(await getOfferRedirect(anon, other.slug)).toBeNull()
        expect(offerPath(other.slug, await getOfferAddresses())).toBe(other.path)
      }
    } finally {
      await db.from('landing_pages').delete().in('slug', [`t-one-${tag}`, `t-two-${tag}`])
      await other.remove()
    }
  })
})

describe('a linked page and its offer', () => {
  const drawn = async () => {
    const page = await getLandingPage('patagonia', slug)
    const read = page == null ? null : await getLinkedPageOffer(page)
    if (read == null) throw new Error('no page')
    const guides = read.page.sections.find(s => s.type === 'guide_portraits')?.items
    return { price: read.offer.priceFromCents, guides }
  }

  it('the offer’s new price shows on the page; the offer’s new guides do not', async () => {
    const before = await drawn()
    expect(before.price).toBe(50_000)
    expect(before.guides).toHaveLength(1)

    await db.from('experience_pages').update({ price_from_cents: 72_500 }).eq('id', offer.offerId)
    const added = await db.from('experience_guides').insert({ experience_id: offer.offerId, guide_id: OTHER_GUIDE, role: 'backup', status: 'active', show_on_page: true })
    expect(added.error).toBeNull()

    const after = await drawn()
    expect(after.price).toBe(72_500)
    expect(after.guides).toEqual(before.guides)
  })
})

describe('a deleted page that had been public', () => {
  it('its address is kept until a new page is published there', async () => {
    expect(await isRetiredPageAddress(anon, 'patagonia', slug)).toBe(false)
    await publish(false)
    expect(await deletePage(by(), pageId)).toMatchObject({ success: true })
    expect(await isRetiredPageAddress(anon, 'patagonia', slug)).toBe(true)

    const next = await createBlankPage(by(), { hubSlug: 'patagonia', slug })
    if (!next.success) throw new Error(next.error)
    expect(await isRetiredPageAddress(anon, 'patagonia', slug)).toBe(true)
    expect(await setPagePublic(by(), next.pageId, true)).toMatchObject({ success: true })
    expect(await isRetiredPageAddress(anon, 'patagonia', slug)).toBe(false)
    expect(await getLandingPage('patagonia', slug)).not.toBeNull()
  })
})
