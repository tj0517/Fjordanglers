/**
 * FA-A.33 — who an offer's page (/experiences/<slug>) draws in "Your guides", from the database to the
 * HTML a visitor gets: the guides chosen in the section, in their order; the offer's when none is chosen;
 * never one that is not active or is hidden.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: <T,>(fn: T) => fn }))
vi.mock('@fa/db/env', async orig => {
  const real = await orig<typeof import('@fa/db/env')>()
  return { ...real, env: { ...real.env, EXPERIENCE_V2_ENABLED: true } }
})
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import { getExperienceCmsPage } from '@fa/db/landing-experience'
import { hideGuide, showGuide } from '@fa/db/guides/profile-write'
import { createServiceClient } from '@fa/db/server'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'
import LandingPageView from '@/components/landing/landing-page-view'

const db = createServiceClient()
const guide = (firstName: string, over: { status?: 'active' | 'pending'; is_hidden?: boolean } = {}) => {
  const id = randomUUID()
  return { id, slug: `t-${id.slice(0, 8)}`, full_name: `${firstName} Fixture`, country: 'Argentina', city: 'Bariloche', status: 'active' as const, is_hidden: false, ...over }
}
const ASTRID = guide('Astrid')
const BRUNO = guide('Bruno')
const HIDDEN = guide('Hiddenguide', { is_hidden: true })
const PENDING = guide('Pendingguide', { status: 'pending' })
const all = [ASTRID, BRUNO, HIDDEN, PENDING]
/** The offer's own guide (createTestOfferPage): Jon Seed. */
const JON = 'Jon'

let offer: TestOfferPage
const must = (r: { error: { message: string } | null }) => { if (r.error != null) throw new Error(r.error.message) }

beforeAll(async () => {
  must(await db.from('guides').insert(all))
  offer = await createTestOfferPage({ title: 'FA-A.33 guides', visible: true })
})
afterAll(async () => {
  await offer.remove()
  await db.from('guides').delete().in('id', all.map(g => g.id))
  await db.from('audit_log').delete().in('record_id', all.map(g => g.id))
})
beforeEach(async () => {
  must(await db.from('experience_guides').update({ show_on_page: true }).eq('experience_id', offer.offerId))
})

const choose = async (...guides: { id: string }[]) =>
  must(await db.from('landing_sections').update({ items: guides.map(g => ({ guide_id: g.id })) }).eq('page_id', offer.pageId).eq('type', 'guide_portraits'))
const offerHasNone = async () => must(await db.from('experience_guides').update({ show_on_page: false }).eq('experience_id', offer.offerId))

/** The names in the page's "Your guides", in the order of the HTML; null when the section is not there. */
async function drawn(): Promise<string[] | null> {
  const read = await getExperienceCmsPage(offer.slug, offer.offerId)
  if (read == null) throw new Error('no page')
  const html = renderToStaticMarkup(<LandingPageView page={read.page} />)
  const at = html.indexOf('data-section-type="guide_portraits"')
  if (at < 0) return null
  const section = html.slice(at, html.indexOf('</section>', at))
  const names = ['Astrid', 'Bruno', 'Hiddenguide', 'Pendingguide', JON]
  return names.filter(n => section.includes(n)).sort((a, b) => section.indexOf(a) - section.indexOf(b))
}

describe('“Your guides” on an offer’s page', () => {
  it('the offer has no guides: the chosen ones are drawn, in the section’s order', async () => {
    await offerHasNone()
    await choose(BRUNO, ASTRID)
    expect(await drawn()).toEqual(['Bruno', 'Astrid'])
    await choose(ASTRID, BRUNO)
    expect(await drawn()).toEqual(['Astrid', 'Bruno'])
  })

  it('both have guides: the section wins', async () => {
    await choose(ASTRID)
    expect(await drawn()).toEqual(['Astrid'])
  })

  it('nobody chosen: the offer’s guides', async () => {
    await choose()
    expect(await drawn()).toEqual([JON])
  })

  it('RED: a chosen guide who is not active or is hidden is not drawn', async () => {
    await choose(HIDDEN, ASTRID, PENDING)
    expect(await drawn()).toEqual(['Astrid'])
    await choose(HIDDEN, PENDING)
    expect(await drawn()).toBeNull()
  })

  it('hiding a guide in the panel names the page and takes them off it; showing them puts them back', async () => {
    const by = { userId: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03', changed: () => {} }
    await choose(BRUNO, ASTRID)
    expect(await hideGuide(by, BRUNO.id, [])).toMatchObject({ refusal: 'confirm', pages: [{ id: offer.pageId, path: offer.path }] })
    expect(await drawn()).toEqual(['Bruno', 'Astrid'])
    expect(await hideGuide(by, BRUNO.id, [offer.pageId])).toMatchObject({ ok: true })
    expect(await drawn()).toEqual(['Astrid'])
    expect(await showGuide(by, BRUNO.id)).toMatchObject({ ok: true })
    expect(await drawn()).toEqual(['Bruno', 'Astrid'])
  })
})
