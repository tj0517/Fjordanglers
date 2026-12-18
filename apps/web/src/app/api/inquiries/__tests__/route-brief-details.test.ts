/**
 * Design pass 2, batch 10 (tj 2026-12-09) — the Details step's two new questions in the brief:
 * `wading` (+ `wading_note`) and `species` / `species_any`, all optional; `fitness` and `wading_ok`
 * (the questions they replace) optional too, so a brief from the new form and one from before are
 * both 201. FA reads the answers in the stored message and its e-mail ("Wading: …", "Species: …").
 * Red: a level the form cannot offer, "no preference" together with species, too many species —
 * 400 with no inquiry created.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/supabase/server', () => ({ createServiceClient: vi.fn() }))

const mockEnv = vi.hoisted(() => ({
  ANTHROPIC_API_KEY:     'test-key',
  NEXT_PUBLIC_APP_URL:   'https://test.example.com',
  FA_EMAIL:              'test@fjordanglers.com',
  AI_AUTO_REPLY_ENABLED: false as boolean,
  RESEND_API_KEY:        'test-resend',
}))
vi.mock('@/lib/env', () => ({ env: mockEnv }))

vi.mock('@/lib/ai/inquiry-agent', () => ({ classifyInquiry: vi.fn() }))
vi.mock('@/lib/ai/auto-send', () => ({ autoSendReply: vi.fn(), hasAgentAutoReply: vi.fn().mockResolvedValue(false) }))

const sendFaEmailMock     = vi.fn()
const sendAnglerEmailMock = vi.fn()
vi.mock('@/lib/email', () => ({
  sendInquiryReceivedFaEmail:     sendFaEmailMock,
  sendInquiryReceivedAnglerEmail: sendAnglerEmailMock,
}))

const hasRecentInquiryMock = vi.fn()
const primaryGuideMock     = vi.fn()
vi.mock('@/lib/supabase/queries', () => ({
  hasRecentInquiryFromEmail: hasRecentInquiryMock,
  getPrimaryGuideId:         primaryGuideMock,
}))

const createInquiryMock = vi.fn()
vi.mock('@/lib/inquiries/create', () => ({ createInquiry: createInquiryMock }))

vi.mock('@/lib/business-days', () => ({
  addBusinessDays:   () => new Date(),
  formatBusinessDay: () => '2026-10-09',
}))

import { createServiceClient } from '@/lib/supabase/server'

const PAGE_ID = '550e8400-e29b-41d4-a716-446655440000'

/** The page the request names: a v2 page whose legacy `guide_id` is NOT the primary guide. */
const PAGE_ROW = {
  id:              PAGE_ID,
  guide_id:        'guide-legacy',
  experience_name: 'Seed Backcountry Day',
  country:         'New Zealand',
  page_version:    2,
}

beforeEach(() => {
  vi.clearAllMocks()
  mockEnv.AI_AUTO_REPLY_ENABLED = false
  createInquiryMock.mockResolvedValue({ id: 'inq-brief', status: 'new' })
  sendFaEmailMock.mockResolvedValue(undefined)
  sendAnglerEmailMock.mockResolvedValue(undefined)
  hasRecentInquiryMock.mockResolvedValue(false)
  primaryGuideMock.mockResolvedValue('guide-primary')

  vi.mocked(createServiceClient).mockReturnValue({
    from: (table: string) => {
      if (table === 'experience_pages') {
        const b = { select: () => b, eq: () => b, single: async () => ({ data: PAGE_ROW, error: null }) }
        return b
      }
      return {
        select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }),
        insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-1' }, error: null }) }) }),
      }
    },
  } as unknown as ReturnType<typeof createServiceClient>)
})

const BRIEF = {
  dates_mode:  'exact',
  date_from:   '2027-03-10',
  date_to:     '2027-03-12',
  days:        3,
  anglers:     2,
  non_anglers: 1,
  skill_level: 3,
  priority:    'trophy',
  fitness:     'mid',
  wading_ok:   true,
  budget_ack:  true,
}

/** What the wizard sends. `party_size` is present because the schema requires it. */
function v2Body(brief: unknown = BRIEF, over: Record<string, unknown> = {}) {
  return {
    experience_page_id: PAGE_ID,
    angler_name:   'Anna Angler',
    angler_email:  'anna@angler.test',
    angler_country: 'pl',
    party_size:    2,
    message:       'We are a father and son.',
    brief,
    form_elapsed_ms: 45_000,
    ...over,
  }
}


async function post(body: unknown) {
  const { POST } = await import('@/app/api/inquiries/route')
  return POST(new NextRequest('http://localhost/api/inquiries', {
    method:  'POST',
    headers: { 'content-type': 'application/json' },
    body:    JSON.stringify(body),
  }))
}

/** The brief the new form sends: no fitness, no wading_ok — the new answers instead. */
const { fitness: _fitness, wading_ok: _wadingOk, ...NEW_BASE } = BRIEF
void _fitness; void _wadingOk

function storedBrief(): Record<string, unknown> {
  expect(createInquiryMock).toHaveBeenCalledTimes(1)
  return (createInquiryMock.mock.calls[0]![0] as { brief: Record<string, unknown> }).brief
}
function storedMessage(): string {
  return (createInquiryMock.mock.calls[0]![0] as { message: string }).message
}
function faEmailMessage(): string {
  expect(sendFaEmailMock).toHaveBeenCalledTimes(1)
  return (sendFaEmailMock.mock.calls[0]![0] as { message: string }).message
}

describe('POST /api/inquiries — wading and species in the brief', () => {
  it('with the new answers → 201; stored in the brief as sent; FA reads them in the message and the e-mail', async () => {
    const brief = { ...NEW_BASE, wading: 'some', wading_note: 'Bad knee — short walks only.', species: ['Brown trout', 'Arctic char'] }
    const res = await post(v2Body(brief))
    expect(res.status).toBe(201)
    expect(storedBrief()).toMatchObject({ wading: 'some', wading_note: 'Bad knee — short walks only.', species: ['Brown trout', 'Arctic char'] })
    expect(storedBrief()).not.toHaveProperty('fitness')
    for (const text of [storedMessage(), faEmailMessage()]) {
      expect(text).toContain('Wading: some wading fine')
      expect(text).toContain('Guide should know: Bad knee — short walks only.')
      expect(text).toContain('Species: Brown trout, Arctic char')
      expect(text).not.toContain('Fitness:')
    }
  })

  it('"No preference" → 201, stored as species_any, read as "Species: no preference"', async () => {
    const res = await post(v2Body({ ...NEW_BASE, wading: 'easy', species_any: true }))
    expect(res.status).toBe(201)
    expect(storedBrief()).toMatchObject({ wading: 'easy', species_any: true })
    expect(storedMessage()).toContain('Wading: easy access')
    expect(storedMessage()).toContain('Species: no preference')
  })

  it('the new form with both questions skipped → 201, neither line in the message', async () => {
    const res = await post(v2Body(NEW_BASE))
    expect(res.status).toBe(201)
    expect(storedBrief()).not.toHaveProperty('wading')
    expect(storedBrief()).not.toHaveProperty('species')
    expect(storedMessage()).not.toMatch(/Wading:|Species:|Fitness:/)
  })

  it('a brief from before (fitness + wading_ok, no new fields) → still 201, read as before', async () => {
    const res = await post(v2Body(BRIEF))
    expect(res.status).toBe(201)
    expect(storedBrief()).toMatchObject({ fitness: 'mid', wading_ok: true })
    expect(storedMessage()).toContain('Wading: yes, happy to wade')
    expect(storedMessage()).not.toContain('Species:')
  })

  it.each([
    ['a wading level the form cannot offer', { ...NEW_BASE, wading: 'swim' }],
    ['"no preference" together with species', { ...NEW_BASE, species: ['Brown trout'], species_any: true }],
    ['more species than any page lists', { ...NEW_BASE, species: Array.from({ length: 13 }, (_, i) => `Fish ${i}`) }],
    ['an empty species list', { ...NEW_BASE, species: [] }],
    ['a note over 500 characters', { ...NEW_BASE, wading_note: 'x'.repeat(501) }],
  ])('red: %s → 400, no inquiry', async (_, brief) => {
    const res = await post(v2Body(brief))
    expect(res.status).toBe(400)
    expect(createInquiryMock).not.toHaveBeenCalled()
  })
})
