/**
 * FA-A.33 part G — "Get my suggestion" on a country's page (`iceland`) and on an offer's page
 * (`experiences/<slug>`), against the local stack: the inquiry is filed with the page's own address,
 * under the offer when the page is an offer's. A page under a country is route-suggestion.test.ts.
 *
 * Mail and the AI pipeline are mocked (nothing is sent). The country's page is Iceland's, which has none
 * of its own in the seed, so no other test reads it.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { getLandingPageTitle } from '@fa/db/landing-queries'
import { createServiceClient } from '@fa/db/server'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'
import { resetAfterQueue } from './after-queue'

vi.mock('next/server', async (orig) => ({
  ...(await orig<typeof import('next/server')>()),
  after: (await import('./after-queue')).afterMock,
}))
vi.mock('@fa/core/ai/inquiry-agent', () => ({ classifyInquiry: vi.fn() }))
vi.mock('@fa/core/ai/auto-send', () => ({ autoSendReply: vi.fn() }))
vi.mock('@/lib/email', () => ({ sendInquiryReceivedFaEmail: vi.fn(), sendInquiryReceivedAnglerEmail: vi.fn() }))
vi.mock('@/lib/rate-limit/inquiries', async (orig) => ({
  ...(await orig<typeof import('@/lib/rate-limit/inquiries')>()),
  checkIpLimit: async () => ({ blocked: false }),
  checkEmailLimit: async () => ({ blocked: false }),
}))

import { suggestionBody } from '@/components/landing/sections/suggestion-form'
import { NO_PHONE } from '@/lib/forms/phone'

const db = createServiceClient()
const tag = randomUUID().slice(0, 8)
const DOMAIN = `fa33-${tag}.seed.test`
const HUB_PAGE = randomUUID()
const SHARED = randomUUID()
let offer: TestOfferPage
let sent = 0

const must = ({ error }: { error: { message: string } | null }) => { if (error != null) throw new Error(error.message) }
const show = async (pageId: string, visible: boolean) => must(await db.from('landing_pages').update({ visible }).eq('id', pageId))
const showForm = async (pageId: string, visible: boolean) => must(await db.from('landing_sections').update({ visible }).eq('page_id', pageId).eq('type', 'suggestion'))

beforeAll(async () => {
  resetAfterQueue()
  offer = await createTestOfferPage({ title: `Suggest ${tag}`, country: 'Norway', hubSlug: 'norway', visible: true })
  must(await db.from('landing_pages').insert({ id: HUB_PAGE, kind: 'hub', hub_slug: 'iceland', visible: true, meta_title: 'T', meta_description: 'T', h1: `Iceland ${tag}` }))
  must(await db.from('landing_shared_sections').insert({ id: SHARED, name: `Suggestion ${tag}`, type: 'suggestion' }))
  const form = { type: 'suggestion', position: 9, visible: true, background: 'cream' }
  must(await db.from('landing_sections').insert([{ ...form, page_id: HUB_PAGE }, { ...form, page_id: offer.pageId, shared_section_id: SHARED }]))
})
afterAll(async () => {
  const { data } = await db.from('inquiries').select('id').like('angler_email', `%@${DOMAIN}`)
  const ids = (data ?? []).map(r => r.id)
  await db.from('inquiry_events').delete().in('inquiry_id', ids)
  await db.from('inquiries').delete().in('id', ids)
  await db.from('landing_pages').delete().eq('id', HUB_PAGE)
  await offer.remove()
  await db.from('landing_shared_sections').delete().eq('id', SHARED)
})

/** The form's own body, as the page at `pageSlug` sends it. */
async function suggest(pageSlug: string, over: Record<string, unknown> = {}) {
  const { POST } = await import('@/app/api/inquiries/route')
  const email = `n${sent++}@${DOMAIN}`
  const res = await POST(new NextRequest('http://localhost/api/inquiries', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.33' },
    body: JSON.stringify({
      ...suggestionBody({
        when: 'July', days: '4-7', experience: 'Some experience', wading: null, wadingNote: '', species: [], speciesAny: true,
        anglers: '2', name: 'Suggest Tester', email, ...NO_PHONE, phone: '+49 151 000 000', country: 'DE', newsletter: false,
      }, pageSlug),
      trip_notes_extra: '', form_elapsed_ms: 9000, ...over,
    }),
  }))
  const { data } = await db.from('inquiries').select('experience_page_id, page_slug, trip_country').eq('angler_email', email).maybeSingle()
  return { status: res.status, row: data }
}
const REFUSED = { status: 404, row: null }

describe('"Get my suggestion" on a country’s page', () => {
  it('is filed with the page’s address, no offer, and the hub’s one country', async () => {
    expect(await suggest('iceland')).toEqual({ status: 201, row: { experience_page_id: null, page_slug: 'iceland', trip_country: 'Iceland' } })
    expect(await getLandingPageTitle(db, 'iceland')).toBe(`Iceland ${tag}`)
  })

  it('RED: a hidden page, a hidden form, another form’s type → refused, nothing written', async () => {
    expect(await suggest('iceland', { form_type: 'plan_form' })).toEqual(REFUSED)
    await showForm(HUB_PAGE, false)
    expect(await suggest('iceland')).toEqual(REFUSED)
    await showForm(HUB_PAGE, true)
    await show(HUB_PAGE, false)
    expect(await suggest('iceland')).toEqual(REFUSED)
    await show(HUB_PAGE, true)
  })
})

describe('"Get my suggestion" on an offer’s page (here a shared section)', () => {
  it('is filed under the offer, with the page’s address', async () => {
    const address = `experiences/${offer.slug}`
    expect(await suggest(address)).toEqual({ status: 201, row: { experience_page_id: offer.offerId, page_slug: address, trip_country: 'Norway' } })
    expect(await getLandingPageTitle(db, address)).toBe(`Suggest ${tag}`)
  })

  it('RED: a hidden page, a hidden form, another form’s type, an offer that is not active → refused, nothing written', async () => {
    const address = `experiences/${offer.slug}`
    expect(await suggest(address, { form_type: 'plan_form' })).toEqual(REFUSED)
    await showForm(offer.pageId, false)
    expect(await suggest(address)).toEqual(REFUSED)
    await showForm(offer.pageId, true)
    await show(offer.pageId, false)
    expect(await suggest(address)).toEqual(REFUSED)
    await show(offer.pageId, true)
    must(await db.from('experience_pages').update({ status: 'archived' }).eq('id', offer.offerId))
    expect(await suggest(address)).toEqual(REFUSED)
    must(await db.from('experience_pages').update({ status: 'active' }).eq('id', offer.offerId))
  })
})

it.each(['atlantis', 'experiences', 'experiences/no-such-offer', 'iceland/no-such-page', 'iceland/a/b'])('RED: “%s” names no page → refused', async address => {
  expect(await suggest(address)).toEqual(REFUSED)
  expect(await getLandingPageTitle(db, address)).toBeNull()
})
