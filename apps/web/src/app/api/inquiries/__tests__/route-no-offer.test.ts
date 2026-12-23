/**
 * FA-7.08 — an inquiry with no offer, from a page's "Plan your trip" form (tj 2026-12-08, option A
 * and decisions 4–6). Integration test against the LOCAL database (the setup's fuse refuses any
 * other URL): the real route, the real createInquiry and its events. Mocked: the two e-mails, the
 * AI calls (nothing reaches Anthropic or Resend), the rate limiter (switchable) and `after()` (a
 * queue the test flushes).
 *
 *   ‣ page_slug names a visible page with a visible `plan_form` section → 201; the row has no offer and no
 *     guide, trip_country = 'Iceland' (the hub's country, the column's existing format — never the
 *     body's), page_slug / landing_path / party_size / message as sent; `inquiry.created` written.
 *   ‣ FA-7.18 (tj 2026-12-16, reversing decision 4): qualification and the AI auto-reply both run,
 *     as for an inquiry with an offer; the route writes no skip event. A repeat and a suspicious
 *     inquiry with no offer still get no auto-reply.
 *   ‣ the admin inbox counts it as waiting on FA: in the lead tab and in the "needs attention / no
 *     offer" (SLA) filter, the same rule as any inquiry.
 *   ‣ design pass 2 (tj 2026-12-09): a page whose only form is the "Inquiry form" (`inquiry_form`,
 *     day-trips / salmon-day / multi-day) takes one too — the picked option in `selected_option`,
 *     page_slug and UTM as sent, no offer; the receipt goes to the angler.
 *   ‣ RED: an unknown slug, a page with no form that takes an inquiry (trip cards only), a hidden
 *     plan form, and a hidden page with a visible plan form → 404 and nothing written.
 *   ‣ design pass 2 (tj 2026-12-09, second pass) — no day minimum on any form, nor the offer's:
 *     the day-trip form files ONE day (red proof of the day-trips bug) and two separate days exactly;
 *     "Plan your trip" (multi-day) files 1 day, and no days at all; an inquiry pinned to an offer
 *     whose min_days is 3 files 1 day; no form_type with no offer → 400; a form_type the page does
 *     not carry → 404.
 *   ‣ the honeypot and the rate limit hold for this path as for any other.
 */

import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { createClient as createSupabase } from '@supabase/supabase-js'
import type { Database } from '@fa/db/database.types'
import { flushAfter, resetAfterQueue } from './after-queue'

vi.mock('next/server', async (orig) => ({
  ...(await orig<typeof import('next/server')>()),
  after: (await import('./after-queue')).afterMock,
}))

// The real env from .env.test, with the AI flag on: the test shows what the route does when the
// pipeline is live, while the pipeline itself is mocked (fake flags — nothing is called for real).
vi.mock('@/lib/env', async (orig) => {
  const real = await orig<typeof import('@/lib/env')>()
  return { ...real, env: { ...real.env, AI_AUTO_REPLY_ENABLED: true, NEXT_PUBLIC_APP_URL: 'http://localhost:3001' } }
})

const ai = vi.hoisted(() => ({ classify: vi.fn(), autoSend: vi.fn() }))
vi.mock('@fa/core/ai/inquiry-agent', () => ({ classifyInquiry: ai.classify }))
vi.mock('@fa/core/ai/auto-send', () => ({ autoSendReply: (params: unknown) => ai.autoSend(params) }))

const mail = vi.hoisted(() => ({ fa: vi.fn(), angler: vi.fn() }))
vi.mock('@/lib/email', () => ({
  sendInquiryReceivedFaEmail:     mail.fa,
  sendInquiryReceivedAnglerEmail: mail.angler,
}))

const limit = vi.hoisted(() => ({ ipBlocked: false }))
vi.mock('@/lib/rate-limit/inquiries', async (orig) => {
  const real = await orig<typeof import('@/lib/rate-limit/inquiries')>()
  return {
    ...real,
    checkIpLimit:    async () => (limit.ipBlocked ? { blocked: true, retryAfterSec: 60 } : { blocked: false }),
    checkEmailLimit: async () => ({ blocked: false }),
  }
})

import { applyBaseFilters, type BaseFilterParams, type InquiryRow } from '@/app/admin/inquiries/InquiriesClient'
import { REPEAT_SKIP_REASON } from '@fa/core/ai/auto-send-guards'
import { planFormBody } from '@/components/landing/sections/plan-form'
import { suggestionBody } from '@/components/landing/sections/suggestion-form'
import { NO_PHONE } from '@/lib/forms/phone'

const db = createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

// Fixture pages of this file only (fixed ids, removed afterwards): visible pages with a plan form,
// with a hidden plan form, with an inquiry_form only, with trip cards only; and a hidden page with a
// visible plan form (the migration's state before the page is shown).
const RUN = Date.now().toString(36)
const PAGES = {
  plan:       { id: 'f7080000-7080-4708-8708-0000000000a1', slug: `fa708-plan-${RUN}` },
  hiddenForm: { id: 'f7080000-7080-4708-8708-0000000000a2', slug: `fa708-hidden-${RUN}` },
  inquiryForm: { id: 'f7080000-7080-4708-8708-0000000000a3', slug: `fa708-offer-${RUN}` },
  noForm:     { id: 'f7080000-7080-4708-8708-0000000000a5', slug: `fa708-noform-${RUN}` },
  hiddenPage: { id: 'f7080000-7080-4708-8708-0000000000a4', slug: `fa708-hiddenpage-${RUN}` },
  suggestion: { id: 'f7080000-7080-4708-8708-0000000000a6', slug: `fa718-suggest-${RUN}` },
} as const
const EMAIL_DOMAIN = `fa708-${RUN}.seed.test`

/** What the "Plan your trip" form sends (its own body builder), plus what the browser adds. */
function body(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...planFormBody({
      name: 'Plan Tester', email: `plan@${EMAIL_DOMAIN}`, country: 'PL', dateWindow: 'mid-June, 5–7 days',
      days: '4-7', anglers: '2', nonAnglers: '1', experience: 'Some experience',
      wading: 'some', wadingNote: '', species: ['Brown trout', 'Arctic char'], speciesAny: false,
      stay: 'Lodge, arranged by the guide', ...NO_PHONE, phone: '+48 600 000 000', newsletter: false,
    }, null, `iceland/${PAGES.plan.slug}`),
    landing_path:     `/iceland/${PAGES.plan.slug}`,
    trip_notes_extra: '',
    form_elapsed_ms:  9000,
    ...over,
  }
}

async function post(payload: Record<string, unknown>) {
  const { POST } = await import('@/app/api/inquiries/route')
  return POST(new NextRequest('http://localhost/api/inquiries', {
    method:  'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.8' },
    body:    JSON.stringify(payload),
  }))
}

async function inquiriesOf(email: string) {
  const { data, error } = await db.from('inquiries').select('*').eq('angler_email', email)
  if (error != null) throw new Error(error.message)
  return data ?? []
}

async function eventsOf(inquiryId: string) {
  const { data, error } = await db.from('inquiry_events').select('type, payload, actor_kind').eq('inquiry_id', inquiryId).order('occurred_at')
  if (error != null) throw new Error(error.message)
  return data ?? []
}

beforeAll(async () => {
  for (const p of Object.values(PAGES)) {
    const { error } = await db.from('landing_pages').insert({
      id: p.id, hub_slug: 'iceland', slug: p.slug, meta_title: 'FA-7.08 test page', meta_description: 'FA-7.08 test page',
      h1: 'Multi-day test trips in Iceland', hero_gallery: [], visible: p.id !== PAGES.hiddenPage.id,
    })
    if (error != null) throw new Error(`fixture page: ${error.message}`)
  }
  const sections: Database['public']['Tables']['landing_sections']['Insert'][] = [
    { page_id: PAGES.plan.id, type: 'plan_form', position: 0, visible: true, background: 'grain', items: [] },
    { page_id: PAGES.hiddenForm.id, type: 'plan_form', position: 0, visible: false, background: 'grain', items: [] },
    { page_id: PAGES.inquiryForm.id, type: 'inquiry_form', position: 0, visible: true, background: 'grain', items: [{ label: 'Big fish', offer_id: null }] },
    { page_id: PAGES.noForm.id, type: 'trip_cards', position: 0, visible: true, background: 'cream', items: [] },
    { page_id: PAGES.hiddenPage.id, type: 'plan_form', position: 0, visible: true, background: 'grain', items: [] },
    { page_id: PAGES.suggestion.id, type: 'suggestion', position: 0, visible: true, background: 'grain', items: [] },
  ]
  const { error } = await db.from('landing_sections').insert(sections)
  if (error != null) throw new Error(`fixture sections: ${error.message}`)
})

afterAll(async () => {
  // The fixture pages go; the test inquiries stay (inquiry_events are append-only) — they are
  // recognisable by the e-mail domain fa708-<run>.seed.test on the local stack only.
  await db.from('landing_pages').delete().in('id', Object.values(PAGES).map(p => p.id))
})

beforeEach(() => {
  vi.clearAllMocks()
  resetAfterQueue()
  limit.ipBlocked = false
  mail.fa.mockResolvedValue(undefined)
  mail.angler.mockResolvedValue(undefined)
  ai.classify.mockResolvedValue(undefined)
  ai.autoSend.mockResolvedValue(null)
})

describe('POST /api/inquiries — no offer, from a page with a "Plan your trip" form', () => {
  it('creates the inquiry with its event: no offer, no guide, trip_country Iceland from the hub', async () => {
    const email = `ok@${EMAIL_DOMAIN}`
    // The body's country claims are ignored: trip_country is the server's.
    const response = await post(body({ angler_email: email, trip_country: 'Norway', country: 'Norway' }))
    expect(response.status).toBe(201)

    const [row] = await inquiriesOf(email)
    expect(row).toMatchObject({
      experience_page_id: null,
      trip_id:            null,
      guide_id:           null,
      trip_country:       'Iceland',
      page_slug:          `iceland/${PAGES.plan.slug}`,
      landing_path:       `/iceland/${PAGES.plan.slug}`,
      party_size:         2,
      angler_phone:       '+48600000000', // normalised by createInquiry
      angler_country:     'PL',
      status:             'new',
      source:             'web_form',
      brief:              null,
    })
    // Decision 6: no brief; one labelled message with every answer that is not a column.
    expect(row!.message).toBe([
      'Date window: mid-June, 5–7 days',
      'Days of fishing: 4–7 days',
      'Not fishing: 1',
      'Experience: Some experience',
      'Wading: some wading fine',
      'Species: Brown trout, Arctic char',
      'Where to stay: Lodge, arranged by the guide',
    ].join('\n'))
    expect(JSON.stringify(row)).not.toMatch(/budget/i)

    const events = await eventsOf(row!.id)
    expect(events.map(e => e.type)).toEqual(['inquiry.created'])
  })

  it('FA-7.18: qualification and the auto-reply both run; the route writes no skip event; the receipt goes out', async () => {
    const email = `ai@${EMAIL_DOMAIN}`
    expect((await post(body({ angler_email: email }))).status).toBe(201)
    await flushAfter()

    const [row] = await inquiriesOf(email)
    expect((await eventsOf(row!.id)).filter(e => e.type === 'agent.auto_send_decided')).toEqual([])

    expect(ai.classify).toHaveBeenCalledTimes(1)
    expect(ai.classify.mock.calls[0]![0]).toMatchObject({ inquiryId: row!.id, tripTitle: 'Multi-day test trips in Iceland' })
    expect(ai.autoSend).toHaveBeenCalledWith({ inquiryId: row!.id, counterpart: 'angler', channel: 'email' })

    const { data: messages } = await db.from('messages').select('id').eq('inquiry_id', row!.id)
    expect(messages).toEqual([])
    // The fixed "we received your inquiry" e-mail (a template, not the agent) and FA's notice.
    expect(mail.angler).toHaveBeenCalledTimes(1)
    expect(mail.fa).toHaveBeenCalledTimes(1)
  })

  it('shows in the admin inbox as waiting on FA: lead tab and the "needs attention / no offer" filter', async () => {
    const email = `inbox@${EMAIL_DOMAIN}`
    expect((await post(body({ angler_email: email }))).status).toBe(201)
    const [row] = await inquiriesOf(email)

    const base: BaseFilterParams = {
      mainFilter: 'lead', subFilter: null, q: '', countryFilter: '', guideIdFilter: '', guideRespFilter: '',
      sourceFilter: '', qualifiedFilter: '', slaFilter: false, tripMap: {}, countryMap: {},
    }
    const inboxRow = row as unknown as InquiryRow
    expect(applyBaseFilters([inboxRow], base).map(r => r.id)).toEqual([row!.id])
    expect(applyBaseFilters([inboxRow], { ...base, slaFilter: true }).map(r => r.id)).toEqual([row!.id])
  })

  it('design pass 2: from the "Inquiry form" with an option that has no offer → 201, the option, page_slug and UTM kept, receipt sent', async () => {
    const email = `option@${EMAIL_DOMAIN}`
    const slug = `iceland/${PAGES.inquiryForm.slug}`
    const response = await post(body({
      angler_email: email, page_slug: slug, landing_path: `/${slug}`, selected_option: 'Big fish',
      form_type: 'inquiry_form', trip_length: null,
      utm: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'iceland-day' },
    }))
    expect(response.status).toBe(201)
    const [row] = await inquiriesOf(email)
    expect(row).toMatchObject({
      experience_page_id: null, trip_id: null, guide_id: null, trip_country: 'Iceland',
      selected_option: 'Big fish', page_slug: slug, landing_path: `/${slug}`,
      utm: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'iceland-day' }, status: 'new', source: 'web_form',
    })
    expect((await eventsOf(row!.id)).map(e => e.type)).toEqual(['inquiry.created'])
    expect(mail.angler).toHaveBeenCalledTimes(1)
    expect(mail.fa).toHaveBeenCalledTimes(1)
    expect(mail.fa.mock.calls[0]![0]).toMatchObject({ selectedOption: 'Big fish' })
  })

  describe('days: from 1 on every form (design pass 2, tj 2026-12-09)', () => {
    const inFortnight = (plus: number) => new Date(Date.now() + (14 + plus) * 86_400_000).toISOString().slice(0, 10)
    /** What the day-trip form (the v2 wizard) sends for the days picked on its calendar. */
    function dayTripBody(email: string, dates: string[]) {
      return body({
        angler_email: email, page_slug: `iceland/${PAGES.inquiryForm.slug}`, form_type: 'inquiry_form', selected_option: 'Big fish',
        trip_length: null, message: null,
        brief: {
          dates_mode: 'exact', date_from: dates[0], ...(dates.length > 1 ? { date_to: dates[dates.length - 1] } : {}), dates,
          days: dates.length, anglers: 2, non_anglers: 0, skill_level: 3, priority: 'trophy', fitness: 'mid', wading_ok: true,
        },
      })
    }

    it('RED (the day-trips bug): the day-trip form files a ONE-day inquiry → 201, one requested date, trip_length 1', async () => {
      const email = `oneday@${EMAIL_DOMAIN}`
      const day = inFortnight(0)
      expect((await post(dayTripBody(email, [day]))).status).toBe(201)
      const [row] = await inquiriesOf(email)
      expect(row).toMatchObject({ requested_dates: [day], trip_length: '1', selected_option: 'Big fish', experience_page_id: null })
    })

    it('two separate days → exactly those two dates, 2 days, the message lists both', async () => {
      const email = `twodays@${EMAIL_DOMAIN}`
      const days = [inFortnight(0), inFortnight(3)]
      expect((await post(dayTripBody(email, days))).status).toBe(201)
      const [row] = await inquiriesOf(email)
      expect(row!.requested_dates).toEqual(days)
      expect(row!.trip_length).toBe('2-3')
      expect(row!.message).toMatch(/\(2 day\(s\) fishing\)/)
    })

    it.each([
      ['1 day',   '1'],
      ['2–3 days', '2-3'],
      ['no days', null],
    ])('"Plan your trip" (multi-day) with %s → 201, trip_length as sent', async (_, tripLength) => {
      const email = `plan-${tripLength ?? 'none'}@${EMAIL_DOMAIN}`
      expect((await post(body({ angler_email: email, trip_length: tripLength }))).status).toBe(201)
      expect((await inquiriesOf(email))[0]!.trip_length).toBe(tripLength)
    })

    it('an inquiry pinned to an offer whose min_days is 3 still files ONE day → 201', async () => {
      const { data: offer, error } = await db.from('experience_pages').select('id, min_days').eq('status', 'active').gte('min_days', 2).limit(1).maybeSingle()
      if (error != null) throw new Error(error.message)
      expect(offer, 'the local seed has an active offer with min_days ≥ 2 ("Seed Salmon Week")').not.toBeNull()
      const email = `pinned-oneday@${EMAIL_DOMAIN}`
      const day = inFortnight(0)
      expect((await post({ ...dayTripBody(email, [day]), experience_page_id: offer!.id })).status).toBe(201)
      const [row] = await inquiriesOf(email)
      expect(row).toMatchObject({ experience_page_id: offer!.id, requested_dates: [day], trip_length: '1' })
    })

    it('RED: no offer and no form_type → 400, nothing written', async () => {
      const email = `notype@${EMAIL_DOMAIN}`
      expect((await post(body({ angler_email: email, form_type: undefined }))).status).toBe(400)
      expect(await inquiriesOf(email)).toEqual([])
    })

    it('RED: a form_type the page does not carry (plan_form on the inquiry-form page) → 404, nothing written', async () => {
      const email = `wrongtype@${EMAIL_DOMAIN}`
      expect((await post(body({ angler_email: email, page_slug: `iceland/${PAGES.inquiryForm.slug}` }))).status).toBe(404)
      expect(await inquiriesOf(email)).toEqual([])
    })
  })

  it.each([
    ['an unknown page',                         'iceland/fa708-no-such-page'],
    ['a page with no form that takes one',      `iceland/${PAGES.noForm.slug}`],
    ['a page whose plan form is hidden',        `iceland/${PAGES.hiddenForm.slug}`],
    ['a hidden page whose plan form is visible', `iceland/${PAGES.hiddenPage.slug}`],
    ['a hub that is not on the site',           `atlantis/${PAGES.plan.slug}`],
  ])('RED: %s → 404, nothing written, no e-mail', async (_, pageSlug) => {
    const email = `red-${pageSlug.replace(/[^a-z0-9]/g, '')}@${EMAIL_DOMAIN}`
    const response = await post(body({ angler_email: email, page_slug: pageSlug }))
    expect(response.status).toBe(404)
    expect(await inquiriesOf(email)).toEqual([])
    expect(mail.fa).not.toHaveBeenCalled()
    expect(mail.angler).not.toHaveBeenCalled()
  })

  it('RED: no offer and no page_slug → 400, nothing written', async () => {
    const email = `noslug@${EMAIL_DOMAIN}`
    const response = await post(body({ angler_email: email, page_slug: undefined }))
    expect(response.status).toBe(400)
    expect(await inquiriesOf(email)).toEqual([])
  })

  it('RED: a missing required field (e-mail, name, anglers) → 400, nothing written', async () => {
    for (const [field, value] of [['angler_email', 'not-an-email'], ['angler_name', ''], ['party_size', 0]] as const) {
      const email = `missing-${field}@${EMAIL_DOMAIN}`
      const payload = body({ angler_email: email, [field]: value })
      const response = await post(payload)
      expect(response.status, field).toBe(400)
      expect(await inquiriesOf(email), field).toEqual([])
    }
  })

  it('the honeypot holds: trap filled → saved, no e-mail, no AI, the suspicion event (one skip event only)', async () => {
    const email = `trap@${EMAIL_DOMAIN}`
    expect((await post(body({ angler_email: email, trip_notes_extra: 'http://spam.example' }))).status).toBe(201)
    await flushAfter()
    const [row] = await inquiriesOf(email)
    const skips = (await eventsOf(row!.id)).filter(e => e.type === 'agent.auto_send_decided')
    expect(skips).toHaveLength(1)
    expect(skips[0]!.payload).toMatchObject({ sent: false, reasons: ['trap field filled'] })
    expect(mail.fa).not.toHaveBeenCalled()
    expect(mail.angler).not.toHaveBeenCalled()
    expect(ai.classify).not.toHaveBeenCalled()
  })

  it('the rate limit holds: a blocked IP gets 429 and nothing is written', async () => {
    limit.ipBlocked = true
    const email = `limited@${EMAIL_DOMAIN}`
    const response = await post(body({ angler_email: email }))
    expect(response.status).toBe(429)
    expect(await inquiriesOf(email)).toEqual([])
  })
})

// FA-7.18 (tj 2026-12-16): an inquiry with no offer takes the same path as one with an offer — the
// agent drafts, the judge decides, the daily cap holds. Every other block stays.
describe('FA-7.18 — the agent answers an inquiry with no offer', () => {
  /** One body per form type that files an inquiry with no offer, as each form builds it. */
  const FORMS = {
    plan_form: (email: string) => body({ angler_email: email }),
    suggestion: (email: string) => ({
      ...suggestionBody({
        when: 'July, two weeks', days: '4-7', experience: 'Some experience',
        wading: null, wadingNote: '', species: [], speciesAny: true,
        anglers: '3', name: 'Suggest Tester', email, ...NO_PHONE, phone: '+49 151 000 000', country: 'DE', newsletter: false,
      }, `iceland/${PAGES.suggestion.slug}`),
      landing_path: `/iceland/${PAGES.suggestion.slug}`, trip_notes_extra: '', form_elapsed_ms: 9000,
    }),
    inquiry_form: (email: string) => body({
      angler_email: email, page_slug: `iceland/${PAGES.inquiryForm.slug}`, landing_path: `/iceland/${PAGES.inquiryForm.slug}`,
      form_type: 'inquiry_form', selected_option: 'Big fish',
    }),
  } as const

  for (const [formType, build] of Object.entries(FORMS)) {
    it(`${formType}: autoSendReply is called for the inquiry; no skip event is written by the route`, async () => {
      const email = `fa718-${formType}@${EMAIL_DOMAIN}`
      expect((await post(build(email))).status).toBe(201)
      await flushAfter()

      const [row] = await inquiriesOf(email)
      expect(row).toMatchObject({ trip_id: null, experience_page_id: null, trip_country: 'Iceland' })
      expect(ai.autoSend).toHaveBeenCalledTimes(1)
      expect(ai.autoSend).toHaveBeenCalledWith({ inquiryId: row!.id, counterpart: 'angler', channel: 'email' })
      // autoSendReply is mocked: every agent.auto_send_decided here would be the route's own skip.
      const events = await eventsOf(row!.id)
      expect(events.map(e => e.type)).toEqual(['inquiry.created'])
      expect(JSON.stringify(events)).not.toMatch(/no offer/i)
    })
  }

  it('a repeat with no offer (same e-mail within 24 h): saved, no autoSendReply, the repeat event', async () => {
    const email = `fa718-repeat@${EMAIL_DOMAIN}`
    expect((await post(body({ angler_email: email }))).status).toBe(201)
    await flushAfter()
    expect(ai.autoSend).toHaveBeenCalledTimes(1)
    ai.autoSend.mockClear()

    expect((await post(body({ angler_email: email }))).status).toBe(201)
    await flushAfter()
    expect(ai.autoSend).not.toHaveBeenCalled()
    const rows = (await inquiriesOf(email)).sort((a, b) => a.created_at.localeCompare(b.created_at))
    expect(rows).toHaveLength(2)
    const skips = (await eventsOf(rows[1]!.id)).filter(e => e.type === 'agent.auto_send_decided')
    expect(skips.map(e => e.payload)).toEqual([expect.objectContaining({ sent: false, reasons: [REPEAT_SKIP_REASON] })])
  })

  it('a suspicious inquiry with no offer (sent in under 2 s): saved, no autoSendReply, the suspicion event', async () => {
    const email = `fa718-fast@${EMAIL_DOMAIN}`
    expect((await post(body({ angler_email: email, form_elapsed_ms: 500 }))).status).toBe(201)
    await flushAfter()
    expect(ai.autoSend).not.toHaveBeenCalled()
    expect(ai.classify).not.toHaveBeenCalled()
    const [row] = await inquiriesOf(email)
    const skips = (await eventsOf(row!.id)).filter(e => e.type === 'agent.auto_send_decided')
    expect(skips.map(e => e.payload)).toEqual([expect.objectContaining({ sent: false, reasons: ['form submitted less than 2 s after it was shown'] })])
  })
})
