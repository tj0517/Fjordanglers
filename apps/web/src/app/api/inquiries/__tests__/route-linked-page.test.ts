/**
 * FA-A.31 — inquiries from pages at /<hub>/<slug> against the local stack: from a page linked to an
 * offer every form files the inquiry under that offer, from a page with none without one. The page's
 * name in the request is checked: another page's, or a hidden one's, is not stored.
 *
 * Mail and the AI pipeline are mocked (fake: nothing is sent).
 */
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { createPageFromOffer, setPagePublic } from '@fa/db/cms/hub-page-write'
import { createServiceClient } from '@fa/db/server'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'
import { createRoleTestUser } from '@fa/db/testing/role-user'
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

const db = createServiceClient()
const tag = randomUUID().slice(0, 8)
const DOMAIN = `fa31-${tag}.seed.test`
const LINKED = { id: randomUUID(), slug: `t-linked-${tag}` }
const PLAIN = { id: randomUUID(), slug: `t-plain-${tag}` }
let offer: TestOfferPage

beforeAll(async () => {
  resetAfterQueue()
  offer = await createTestOfferPage({ title: `Linked ${tag}`, country: 'Norway', hubSlug: 'norway' })
  const page = (p: typeof LINKED, experience_id: string | null) => ({ id: p.id, kind: 'page', hub_slug: 'norway', slug: p.slug, experience_id, visible: true, meta_title: 'T', meta_description: 'T', h1: `H1 ${p.slug}` })
  const pages = await db.from('landing_pages').insert([page(LINKED, offer.offerId), page(PLAIN, null)])
  if (pages.error != null) throw new Error(pages.error.message)
  const form = (id: string, type: string, position: number) => ({ page_id: id, type, position, visible: true, background: 'cream', items: [] })
  const sections = await db.from('landing_sections').insert([form(LINKED.id, 'inquiry_form', 0), form(LINKED.id, 'plan_form', 1), form(PLAIN.id, 'inquiry_form', 0)])
  if (sections.error != null) throw new Error(sections.error.message)
})
afterAll(async () => {
  const { data } = await db.from('inquiries').select('id').like('angler_email', `%@${DOMAIN}`)
  const ids = (data ?? []).map(r => r.id)
  await db.from('inquiry_events').delete().in('inquiry_id', ids)
  await db.from('inquiries').delete().in('id', ids)
  await db.from('landing_pages').delete().in('id', [LINKED.id, PLAIN.id])
  await db.from('landing_retired_addresses').delete().like('slug', `%${tag}`)
  await offer.remove()
})

async function file(name: string, over: Record<string, unknown>) {
  const { POST } = await import('@/app/api/inquiries/route')
  const email = `${name}@${DOMAIN}`
  const res = await POST(new NextRequest('http://localhost/api/inquiries', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.31' },
    body: JSON.stringify({ angler_name: 'Test Angler', angler_email: email, requested_dates: [], party_size: 2, trip_notes_extra: '', form_elapsed_ms: 9000, ...over }),
  }))
  const { data } = await db.from('inquiries').select('experience_page_id, page_slug, page_version, trip_country').eq('angler_email', email).maybeSingle()
  return { status: res.status, row: data }
}

describe('from a page linked to an offer', () => {
  it('its offer form: the offer’s id, and the page the visitor was on', async () => {
    const { status, row } = await file('offer-form', { experience_page_id: offer.offerId, page_version: 3, page_slug: `norway/${LINKED.slug}` })
    expect(status).toBe(201)
    expect(row).toEqual({ experience_page_id: offer.offerId, page_slug: `norway/${LINKED.slug}`, page_version: 3, trip_country: 'Norway' })
  })

  it('a form that names no offer: the page’s offer all the same', async () => {
    for (const form_type of ['plan_form', 'inquiry_form']) {
      const { status, row } = await file(`no-offer-${form_type}`, { form_type, page_slug: `norway/${LINKED.slug}` })
      expect(status, form_type).toBe(201)
      expect(row, form_type).toMatchObject({ experience_page_id: offer.offerId, page_slug: `norway/${LINKED.slug}`, trip_country: 'Norway' })
    }
  })

  it('RED: another page’s name is not stored; nor is the page’s once it is hidden', async () => {
    const sent = (page_slug: string) => ({ experience_page_id: offer.offerId, page_version: 3, page_slug })
    expect((await file('other', sent(`norway/${PLAIN.slug}`))).row).toMatchObject({ experience_page_id: offer.offerId, page_slug: offer.slug })
    await db.from('landing_pages').update({ visible: false }).eq('id', LINKED.id)
    expect((await file('hidden', sent(`norway/${LINKED.slug}`))).row).toMatchObject({ experience_page_id: offer.offerId, page_slug: offer.slug })
    await db.from('landing_pages').update({ visible: true }).eq('id', LINKED.id)
  })

  it('RED: the offer is archived → refused, nothing written', async () => {
    await db.from('experience_pages').update({ status: 'archived' }).eq('id', offer.offerId)
    const { status, row } = await file('archived', { form_type: 'plan_form', page_slug: `norway/${LINKED.slug}` })
    await db.from('experience_pages').update({ status: 'active' }).eq('id', offer.offerId)
    expect(status).toBe(404)
    expect(row).toBeNull()
  })
})

describe('from a page with no offer', () => {
  it('no offer on the inquiry', async () => {
    const { status, row } = await file('plain', { form_type: 'inquiry_form', page_slug: `norway/${PLAIN.slug}` })
    expect(status).toBe(201)
    expect(row).toMatchObject({ experience_page_id: null, page_slug: `norway/${PLAIN.slug}` })
  })
})

describe('from pages made in the panel (FA-A.33)', () => {
  const PAGES = [`t-made-a-${tag}`, `t-made-b-${tag}`]
  const inquiries = (form_type: string) => Promise.all(PAGES.map(slug => file(`${form_type}-${slug}`, { form_type, page_slug: `norway/${slug}` })))
  const filed = PAGES.map(slug => ({ status: 201, row: expect.objectContaining({ experience_page_id: null, page_slug: `norway/${slug}`, trip_country: 'Norway' }) }))
  let staff: Awaited<ReturnType<typeof createRoleTestUser>>
  const ids: string[] = []

  beforeAll(async () => {
    staff = await createRoleTestUser('staff')
    const by = { userId: staff.id, changed: () => {} }
    for (const slug of PAGES) {
      const made = await createPageFromOffer(by, { hubSlug: 'norway', slug, offerId: offer.offerId })
      if (!made.success) throw new Error(made.error)
      ids.push(made.pageId)
      // Beside LINKED, which is public and linked to the same offer.
      expect(await setPagePublic(by, made.pageId, true)).toMatchObject({ success: true, changed: true })
    }
  })
  afterAll(async () => {
    await db.from('landing_pages').delete().in('id', ids)
    await db.from('audit_log').delete().in('record_id', ids)
    await staff.remove()
  })

  it('two public pages of one offer: each inquiry has its own page and no offer', async () => {
    expect(await inquiries('inquiry_form')).toEqual(filed)
  })

  it('one shared suggestion form on both: each inquiry has the page it was sent from', async () => {
    const shared = randomUUID()
    const made = await db.from('landing_shared_sections').insert({ id: shared, name: `Suggestion ${tag}`, type: 'suggestion' })
    if (made.error != null) throw new Error(made.error.message)
    try {
      const put = await db.from('landing_sections').insert(ids.map(page_id => ({ page_id, type: 'suggestion', position: 9, visible: true, background: 'cream', shared_section_id: shared })))
      if (put.error != null) throw new Error(put.error.message)
      expect(await inquiries('suggestion')).toEqual(filed)
    } finally {
      await db.from('landing_sections').delete().eq('shared_section_id', shared)
      await db.from('landing_shared_sections').delete().eq('id', shared)
    }
  })
})
