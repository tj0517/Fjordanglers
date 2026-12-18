/**
 * FA-7.13 — an inquiry from an offer's CMS page (page_version 3) against the local stack.
 *
 *   ‣ The row carries the offer (`experience_page_id`), the offer's primary guide (`guide_id`), the
 *     offer's `trip_country`, `gclid`, `landing_path`, `selected_option` and `page_version = 3`, and
 *     the same `page_slug` v1/v2 send — the plain offer slug.
 *   ‣ The offer's data come from the server's read: `guide_id`, `trip_country` or a `page_slug` of
 *     another offer in the body change nothing (unknown keys are dropped, page_slug is the offer's).
 *   ‣ RED: the offer's min/max days hold in the API — a brief outside them → 400, nothing written.
 *     The same brief as page_version 2 is filed as before (v2 unchanged).
 *   ‣ Before FA-7.13 the API turned 3 into NULL — the first test is that red proof read the other way.
 *
 * Mail and the AI pipeline are mocked (fake: nothing is sent); one fixture offer, removed afterwards.
 */
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { createClient as createSupabase } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { resetAfterQueue } from './after-queue'

vi.mock('next/server', async (orig) => ({
  ...(await orig<typeof import('next/server')>()),
  after: (await import('./after-queue')).afterMock,
}))

const ai = vi.hoisted(() => ({ classify: vi.fn(), autoSend: vi.fn() }))
vi.mock('@/lib/ai/inquiry-agent', () => ({ classifyInquiry: ai.classify }))
vi.mock('@/lib/ai/auto-send', () => ({ autoSendReply: ai.autoSend, hasAgentAutoReply: vi.fn().mockResolvedValue(false) }))

const mail = vi.hoisted(() => ({ fa: vi.fn(), angler: vi.fn() }))
vi.mock('@/lib/email', () => ({
  sendInquiryReceivedFaEmail:     mail.fa,
  sendInquiryReceivedAnglerEmail: mail.angler,
}))

vi.mock('@/lib/rate-limit/inquiries', async (orig) => {
  const real = await orig<typeof import('@/lib/rate-limit/inquiries')>()
  return { ...real, checkIpLimit: async () => ({ blocked: false }), checkEmailLimit: async () => ({ blocked: false }) }
})

const db = createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const RUN = Date.now().toString(36)
const OFFER = { id: 'f7130000-7130-4713-8713-0000000000c1', slug: `fa713-api-${RUN}` }
const OTHER_SLUG = 'seed-salmon-week-iceland'
const PRIMARY = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'   // seed guide, primary on the fixture offer
const LEGACY = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04'    // seed guide, the offer's legacy guide_id column
const EMAIL_DOMAIN = `fa713-${RUN}.seed.test`

function brief(days: number) {
  const from = new Date(Date.now() + 30 * 86_400_000)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const to = new Date(from.getTime() + (days - 1) * 86_400_000)
  return {
    dates_mode: 'exact', date_from: iso(from), ...(days > 1 ? { date_to: iso(to) } : {}),
    days, anglers: 2, non_anglers: 0, skill_level: 3, priority: 'trophy', fitness: 'mid', wading_ok: true, budget_ack: true,
  }
}

/** What the CMS look's form sends: the v2 wizard's body, with the funnel's page_version 3 and slug. */
function body(email: string, over: Record<string, unknown> = {}) {
  return {
    experience_page_id: OFFER.id,
    angler_name: 'Cms Tester', angler_email: email, angler_country: 'pl', party_size: 2,
    message: null, selected_option: 'Classic',
    brief: brief(3),
    gclid: 'test-gclid-713', utm: { utm_source: 'google', utm_campaign: 'fa713' },
    page_version: 3, page_slug: OFFER.slug,
    landing_path: `/experiences/${OFFER.slug}`, first_referrer_host: 'www.google.com',
    trip_notes_extra: '', form_elapsed_ms: 9000,
    ...over,
  }
}

async function post(payload: Record<string, unknown>) {
  const { POST } = await import('@/app/api/inquiries/route')
  return POST(new NextRequest('http://localhost/api/inquiries', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.13' },
    body: JSON.stringify(payload),
  }))
}

async function inquiriesOf(email: string) {
  const { data, error } = await db.from('inquiries').select('*').eq('angler_email', email)
  if (error != null) throw new Error(error.message)
  return data ?? []
}

async function cleanUp() {
  const { data } = await db.from('inquiries').select('id').like('angler_email', `%@${EMAIL_DOMAIN}`)
  const inquiryIds = (data ?? []).map(r => r.id)
  if (inquiryIds.length > 0) {
    await db.from('inquiry_events').delete().in('inquiry_id', inquiryIds)
    await db.from('inquiries').delete().in('id', inquiryIds)
  }
  await db.from('experience_pages').delete().eq('id', OFFER.id)
}

beforeAll(async () => {
  resetAfterQueue()
  await cleanUp()
  const { error } = await db.from('experience_pages').insert({
    id: OFFER.id, slug: OFFER.slug, experience_name: 'FA-7.13 API offer', country: 'Norway', region: 'Finnmark', status: 'active',
    page_version: 2, offer_mode: 'fixed', currency: 'EUR', min_days: 2, max_days: 4, max_anglers_per_guide: 2, guide_id: LEGACY,
  })
  if (error != null) throw new Error(`fixture offer: ${error.message}`)
  // A trigger makes the legacy guide_id the primary row; here the primary is another guide, so the
  // test tells the offer's primary (what the inquiry must carry) from the legacy column.
  await db.from('experience_guides').delete().eq('experience_id', OFFER.id)
  const g = await db.from('experience_guides').insert([
    { experience_id: OFFER.id, guide_id: PRIMARY, role: 'primary', status: 'active', show_on_page: true },
    { experience_id: OFFER.id, guide_id: LEGACY, role: 'backup', status: 'active', show_on_page: false },
  ])
  if (g.error != null) throw new Error(`fixture guide: ${g.error.message}`)
})

afterAll(cleanUp)

describe('an inquiry from the CMS look', () => {
  it('has the offer, its primary guide, its country, gclid, landing_path, the option and page_version 3 under the plain slug', async () => {
    const email = `ok@${EMAIL_DOMAIN}`
    expect((await post(body(email))).status).toBe(201)
    const [row] = await inquiriesOf(email)
    expect(row).toMatchObject({
      experience_page_id: OFFER.id,
      guide_id: PRIMARY,
      trip_country: 'Norway',
      gclid: 'test-gclid-713',
      landing_path: `/experiences/${OFFER.slug}`,
      selected_option: 'Classic',
      page_version: 3,
      page_slug: OFFER.slug,
    })
  })

  it('a guide, a country and another offer’s page_slug in the body change nothing', async () => {
    const email = `swap@${EMAIL_DOMAIN}`
    const res = await post(body(email, { guide_id: LEGACY, trip_country: 'Iceland', page_slug: OTHER_SLUG }))
    expect(res.status).toBe(201)
    const [row] = await inquiriesOf(email)
    expect(row).toMatchObject({ experience_page_id: OFFER.id, guide_id: PRIMARY, trip_country: 'Norway', page_slug: OFFER.slug, page_version: 3 })
  })

  it.each([[1], [5]])('RED: %s day(s) on a 2–4 day offer → 400, nothing written', async days => {
    const email = `days${days}@${EMAIL_DOMAIN}`
    const res = await post(body(email, { brief: brief(days) }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Invalid input', details: { brief: ['This trip takes 2–4 days'] } })
    expect(await inquiriesOf(email)).toEqual([])
    expect(mail.fa).not.toHaveBeenCalledWith(expect.objectContaining({ anglerEmail: email }))
  })

  it('control: the same 1-day brief as page_version 2 is filed as before (v2 unchanged)', async () => {
    const email = `v2@${EMAIL_DOMAIN}`
    expect((await post(body(email, { brief: brief(1), page_version: 2 }))).status).toBe(201)
    const [row] = await inquiriesOf(email)
    expect(row).toMatchObject({ page_version: 2, page_slug: OFFER.slug })
  })
})
