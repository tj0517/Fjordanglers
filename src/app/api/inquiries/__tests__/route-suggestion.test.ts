/**
 * FA-7.07 — "Get my suggestion" on /iceland/trips: an inquiry with no offer through the FA-7.08
 * no-offer path (O-58, tj 2026-12-08: qualification runs, no AI auto-reply, the skip recorded; tj
 * decisions 1–3). Integration test against the LOCAL database (the setup's fuse refuses any other
 * URL): the real route, the real createInquiry and its events. Mocked: the two e-mails, the AI calls
 * (nothing reaches Anthropic or Resend), the rate limiter (switchable) and `after()` (a queue the
 * test flushes).
 *
 * The page is the migration's own `iceland/trips` (20261210000000), hidden as migrated:
 *   ‣ RED first, as migrated: the hidden page with its visible suggestion section → 404, nothing written.
 *   ‣ then shown for the rest of this file (restored to hidden afterwards): the form's own body →
 *     201; no offer, no guide, trip_country 'Iceland' from the hub; anglers → party_size, days →
 *     trip_length, country → angler_country, the rest in one labelled message; `inquiry.created`
 *     and the auto-reply skip event; qualification called; no message row to the angler.
 *   ‣ RED: a missing required field and a days value outside the column's CHECK → 400, nothing written.
 *   ‣ RED (tj decision 1): a visible page with no form that takes an inquiry without an offer → 404;
 *     a visible page whose suggestion section is hidden → 404.
 *   ‣ the honeypot and the rate limit hold for this form as for the others.
 */

import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { createClient as createSupabase } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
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
vi.mock('@/lib/ai/inquiry-agent', () => ({ classifyInquiry: ai.classify }))
vi.mock('@/lib/ai/auto-send', () => ({ autoSendReply: ai.autoSend, hasAgentAutoReply: vi.fn().mockResolvedValue(false) }))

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

import { NO_OFFER_SKIP_REASON } from '@/lib/ai/auto-send-guards'
import { suggestionBody } from '@/components/landing/sections/suggestion-form'

const db = createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

/** The migration's page (20261210000000_fa_707_iceland_trips_page.sql). */
const TRIPS = { id: 'f7070000-7070-4707-8707-000000000000', slug: 'iceland/trips' } as const

// Fixture pages of this file only (fixed ids, removed afterwards), both visible.
const RUN = Date.now().toString(36)
const PAGES = {
  neither:       { id: 'f7070000-7070-4707-8707-0000000000a1', slug: `fa707-neither-${RUN}` },
  hiddenSection: { id: 'f7070000-7070-4707-8707-0000000000a2', slug: `fa707-hiddensection-${RUN}` },
} as const
const EMAIL_DOMAIN = `fa707-${RUN}.seed.test`

/** What the "Get my suggestion" form sends (its own body builder), plus what the browser adds. */
function body(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...suggestionBody({
      when: 'July, two weeks', days: '4-7', experience: 'Some experience',
      wading: null, wadingNote: '', species: [], speciesAny: true,
      anglers: '3', name: 'Suggest Tester', email: `suggest@${EMAIL_DOMAIN}`, phone: '+49 151 000 000', country: 'DE',
    }, TRIPS.slug),
    landing_path:     '/iceland/trips',
    trip_notes_extra: '',
    form_elapsed_ms:  9000,
    ...over,
  }
}

async function post(payload: Record<string, unknown>) {
  const { POST } = await import('@/app/api/inquiries/route')
  return POST(new NextRequest('http://localhost/api/inquiries', {
    method:  'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
    body:    JSON.stringify(payload),
  }))
}

async function inquiriesOf(email: string) {
  const { data, error } = await db.from('inquiries').select('*').eq('angler_email', email)
  if (error != null) throw new Error(error.message)
  return data ?? []
}

async function eventsOf(inquiryId: string) {
  const { data, error } = await db.from('inquiry_events').select('type, payload').eq('inquiry_id', inquiryId).order('occurred_at')
  if (error != null) throw new Error(error.message)
  return data ?? []
}

async function setTripsVisible(visible: boolean) {
  const { error } = await db.from('landing_pages').update({ visible }).eq('id', TRIPS.id)
  if (error != null) throw new Error(`trips page: ${error.message}`)
}

beforeAll(async () => {
  // The migration's page must be there, hidden, with its visible suggestion section.
  const { data: page } = await db.from('landing_pages').select('visible').eq('id', TRIPS.id).single()
  expect(page).toEqual({ visible: false })
  const { data: form } = await db.from('landing_sections').select('visible').eq('page_id', TRIPS.id).eq('type', 'suggestion')
  expect(form).toEqual([{ visible: true }])

  for (const p of Object.values(PAGES)) {
    const { error } = await db.from('landing_pages').insert({
      id: p.id, hub_slug: 'iceland', slug: p.slug, meta_title: 'FA-7.07 test page', meta_description: 'FA-7.07 test page',
      h1: 'FA-7.07 test page', hero_gallery: [], visible: true,
    })
    if (error != null) throw new Error(`fixture page: ${error.message}`)
  }
  const sections: Database['public']['Tables']['landing_sections']['Insert'][] = [
    // Neither a plan form nor a suggestion section: the offer-pinned form and a text.
    // Trip cards, not the inquiry form: since design pass 2 that form takes an inquiry with no offer too.
    { page_id: PAGES.neither.id, type: 'trip_cards', position: 0, visible: true, background: 'grain', items: [] },
    { page_id: PAGES.neither.id, type: 'rich_text', position: 1, visible: true, background: 'cream', body: 'x', items: [] },
    { page_id: PAGES.hiddenSection.id, type: 'suggestion', position: 0, visible: false, background: 'grain', items: [] },
  ]
  const { error } = await db.from('landing_sections').insert(sections)
  if (error != null) throw new Error(`fixture sections: ${error.message}`)
})

afterAll(async () => {
  // The migration's state comes back; the fixture pages go. The test inquiries stay (inquiry_events
  // are append-only) — recognisable by the e-mail domain fa707-<run>.seed.test, local stack only.
  await setTripsVisible(false)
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

describe('POST /api/inquiries — "Get my suggestion" on the hidden page, as migrated', () => {
  it('RED: iceland/trips hidden, its suggestion section visible → 404, nothing written, no e-mail', async () => {
    const email = `hidden@${EMAIL_DOMAIN}`
    const response = await post(body({ angler_email: email }))
    expect(response.status).toBe(404)
    expect(await inquiriesOf(email)).toEqual([])
    expect(mail.fa).not.toHaveBeenCalled()
    expect(mail.angler).not.toHaveBeenCalled()
  })
})

describe('POST /api/inquiries — "Get my suggestion" on a visible iceland/trips', () => {
  beforeAll(async () => { await setTripsVisible(true) })

  it('creates the inquiry: no offer, trip_country Iceland, the answers in their columns and one labelled message', async () => {
    const email = `ok@${EMAIL_DOMAIN}`
    // The body's country claims are ignored: trip_country is the server's.
    const response = await post(body({ angler_email: email, trip_country: 'Norway' }))
    expect(response.status).toBe(201)

    const [row] = await inquiriesOf(email)
    expect(row).toMatchObject({
      experience_page_id: null,
      trip_id:            null,
      guide_id:           null,
      trip_country:       'Iceland',
      page_slug:          'iceland/trips',
      landing_path:       '/iceland/trips',
      party_size:         3,
      trip_length:        '4-7',
      angler_country:     'DE',
      // Design pass 2: the phone the suggestion form now asks for — stored in E.164 (its region is the country).
      angler_phone:       '+49151000000',
      requested_dates:    [],
      status:             'new',
      source:             'web_form',
      brief:              null,
    })
    expect(row!.message).toBe([
      'Get my suggestion',
      'When: July, two weeks',
      'Experience: Some experience',
      'Species: no preference',
    ].join('\n'))
    expect(JSON.stringify(row)).not.toMatch(/budget/i)

    const events = await eventsOf(row!.id)
    expect(events.map(e => e.type)).toEqual(['inquiry.created', 'agent.auto_send_decided'])
  })

  it('skips the auto-reply with an event saying why; qualification still runs; no message to the angler', async () => {
    const email = `ai@${EMAIL_DOMAIN}`
    expect((await post(body({ angler_email: email }))).status).toBe(201)
    await flushAfter()

    const [row] = await inquiriesOf(email)
    const skip = (await eventsOf(row!.id)).find(e => e.type === 'agent.auto_send_decided')
    expect(skip?.payload).toMatchObject({ sent: false, score: null, draft_message_id: null, reasons: [NO_OFFER_SKIP_REASON] })

    expect(ai.classify).toHaveBeenCalledTimes(1)
    expect(ai.classify.mock.calls[0]![0]).toMatchObject({ inquiryId: row!.id, tripTitle: 'Fly fishing in Iceland with local guides' })
    expect(ai.autoSend).not.toHaveBeenCalled()

    const { data: messages } = await db.from('messages').select('id').eq('inquiry_id', row!.id)
    expect(messages).toEqual([])
    // Only the fixed "we received your inquiry" receipt (a template, as for every inquiry) and FA's notice.
    expect(mail.angler).toHaveBeenCalledTimes(1)
    expect(mail.fa).toHaveBeenCalledTimes(1)
  })

  it('RED: a missing required field, or days outside the column\'s values → 400, nothing written', async () => {
    const cases: [string, Record<string, unknown>][] = [
      ['no e-mail',   { angler_email: 'not-an-email' }],
      ['no name',     { angler_name: '' }],
      ['no anglers',  { party_size: 0 }],
      ['days 3-5',    { trip_length: '3-5' }],
    ]
    for (const [label, over] of cases) {
      const email = `missing-${label.replace(/[^a-z0-9]/g, '')}@${EMAIL_DOMAIN}`
      const response = await post(body({ angler_email: email, ...over }))
      expect(response.status, label).toBe(400)
      expect(await inquiriesOf(email), label).toEqual([])
    }
  })

  it.each([
    ['a visible page with no form that takes an inquiry without an offer', `iceland/${PAGES.neither.slug}`],
    ['a visible page whose suggestion section is hidden',                `iceland/${PAGES.hiddenSection.slug}`],
  ])('RED: %s → 404, nothing written, no e-mail', async (_, pageSlug) => {
    const email = `red-${pageSlug.replace(/[^a-z0-9]/g, '')}@${EMAIL_DOMAIN}`
    const response = await post(body({ angler_email: email, page_slug: pageSlug }))
    expect(response.status).toBe(404)
    expect(await inquiriesOf(email)).toEqual([])
    expect(mail.fa).not.toHaveBeenCalled()
    expect(mail.angler).not.toHaveBeenCalled()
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
