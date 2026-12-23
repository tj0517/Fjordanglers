/**
 * FA-7.21 — the newsletter checkbox of the inquiry forms: `newsletter: true` beside an inquiry asks for
 * a sign-up. Integration test against the LOCAL database: the real route, the real sign-up functions and
 * the real texts of /2027, which is hidden there. Mocked: the e-mails, what Resend
 * knows about an address, the AI calls, the rate limiter
 * (switchable) and `after()` (a queue the test flushes).
 */

import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { confirmSignup, requestSignup } from '@fa/db/newsletter'
import { createServiceClient } from '@fa/db/server'
import { INQUIRY_NEWSLETTER_CONSENT } from '@fa/db/shared/newsletter'
import { flushAfter, resetAfterQueue } from './after-queue'

vi.mock('next/server', async (orig) => ({
  ...(await orig<typeof import('next/server')>()),
  after: (await import('./after-queue')).afterMock,
}))

const APP_URL = 'http://localhost:3001'
vi.mock('@/lib/env', async (orig) => {
  const real = await orig<typeof import('@/lib/env')>()
  return { ...real, env: { ...real.env, AI_AUTO_REPLY_ENABLED: false, AI_PHASE_ENABLED: false, NEXT_PUBLIC_APP_URL: 'http://localhost:3001' } }
})

const mail = vi.hoisted(() => ({ fa: vi.fn(), angler: vi.fn(), confirm: vi.fn() }))
vi.mock('@/lib/email', () => ({
  sendInquiryReceivedFaEmail: mail.fa, sendInquiryReceivedAnglerEmail: mail.angler, sendNewsletterConfirmEmail: mail.confirm,
}))

const optedOut = vi.hoisted(() => new Set<string>())
vi.mock('@/lib/newsletter/resend', async (orig) => ({
  ...(await orig<typeof import('@/lib/newsletter/resend')>()),
  readContact: async (email: string) => (optedOut.has(email) ? { email, unsubscribed: true } : null),
}))

const limit = vi.hoisted(() => ({ ip: false, email: false }))
vi.mock('@/lib/rate-limit/inquiries', async (orig) => {
  const answer = (blocked: boolean) => (blocked ? { blocked: true, retryAfterSec: 60 } : { blocked: false })
  return {
    ...(await orig<typeof import('@/lib/rate-limit/inquiries')>()),
    // Only the newsletter's counters are full: the inquiry's own let it through.
    checkIpLimit:    async (_: unknown, scope?: string) => answer(limit.ip && scope === 'newsletter'),
    checkEmailLimit: async (_: unknown, scope?: string) => answer(limit.email && scope === 'newsletter'),
  }
})

const signup = vi.hoisted(() => ({ failure: null as Error | null }))
vi.mock('@fa/db/newsletter', async (orig) => {
  const real = await orig<typeof import('@fa/db/newsletter')>()
  return {
    ...real,
    requestSignupUnlessConfirmed: async (input: Parameters<typeof real.requestSignupUnlessConfirmed>[0]) => {
      if (signup.failure != null) throw signup.failure
      return real.requestSignupUnlessConfirmed(input)
    },
  }
})

const db = createServiceClient()

const RUN = Date.now().toString(36)
const DOMAIN = `fa721-${RUN}.seed.test`
const OFFER_SLUG = 'seed-salmon-week-iceland'
const PAGE = { id: 'f7210000-7210-4721-8721-0000000000a1', slug: `fa721-${RUN}` } as const
let offerId = ''

const noOffer = (email: string, over: Record<string, unknown> = {}) => ({
  experience_page_id: null, page_slug: `iceland/${PAGE.slug}`, form_type: 'suggestion',
  angler_name: 'News Tester', angler_email: email, party_size: 2, trip_length: '2-3', requested_dates: [],
  message: 'Get my suggestion', trip_notes_extra: '', form_elapsed_ms: 9000, ...over,
})
const forOffer = (email: string, over: Record<string, unknown> = {}) => ({
  experience_page_id: offerId, angler_name: 'News Tester', angler_email: email, party_size: 2, requested_dates: [],
  message: 'Hello', trip_notes_extra: '', form_elapsed_ms: 9000, ...over,
})

async function post(payload: Record<string, unknown>) {
  const { POST } = await import('@/app/api/inquiries/route')
  const response = await POST(new NextRequest('http://localhost/api/inquiries', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.21' }, body: JSON.stringify(payload),
  }))
  const answer = { status: response.status, body: await response.json() as Record<string, unknown> }
  await flushAfter()
  return answer
}
async function signupsOf(email: string) {
  const { data, error } = await db.from('newsletter_signups').select('*').eq('email', email)
  if (error != null) throw new Error(error.message)
  return data
}
async function inquiryCount(email: string) {
  const { count, error } = await db.from('inquiries').select('id', { count: 'exact', head: true }).eq('angler_email', email)
  if (error != null) throw new Error(error.message)
  return count
}

beforeAll(async () => {
  const { data: offer, error } = await db.from('experience_pages').select('id').eq('slug', OFFER_SLUG).single()
  if (error != null) throw new Error(error.message)
  offerId = offer.id
  const { data: season } = await db.from('site_pages').select('visible').eq('slug', '2027').single()
  expect(season).toEqual({ visible: false })
  const page = await db.from('landing_pages').insert({
    id: PAGE.id, hub_slug: 'iceland', slug: PAGE.slug, meta_title: 'FA-7.21 test page', meta_description: 'FA-7.21 test page',
    h1: 'FA-7.21 test page', hero_gallery: [], visible: true,
  })
  if (page.error != null) throw new Error(page.error.message)
  const section = await db.from('landing_sections').insert({ page_id: PAGE.id, type: 'suggestion', position: 0, visible: true, background: 'grain', items: [] })
  if (section.error != null) throw new Error(section.error.message)
})
// The test inquiries stay (inquiry_events are append-only), recognisable by the e-mail domain; local stack only.
afterAll(async () => { await db.from('landing_pages').delete().eq('id', PAGE.id) })

beforeEach(() => {
  vi.clearAllMocks()
  resetAfterQueue()
  Object.assign(limit, { ip: false, email: false })
  signup.failure = null
  mail.confirm.mockResolvedValue(undefined)
})
afterEach(async () => {
  vi.restoreAllMocks()
  await db.from('newsletter_signups').delete().like('email', `%@${DOMAIN}`)
})

describe('POST /api/inquiries with the newsletter checkbox', () => {
  it.each([['no field', {}], ['false', { newsletter: false }], ['RED "yes"', { newsletter: 'yes' }], ['RED 1', { newsletter: 1 }], ['RED null', { newsletter: null }], ['RED an object', { newsletter: { yes: true } }]])(
    '%s: the inquiry is saved, no sign-up and no confirmation mail', async (label, over) => {
      const email = `no-${label.replace(/\W/g, '').toLowerCase()}@${DOMAIN}`
      expect((await post(noOffer(email, over))).status).toBe(201)
      expect(await inquiryCount(email)).toBe(1)
      expect(await signupsOf(email)).toEqual([])
      expect(mail.confirm).not.toHaveBeenCalled()
      expect(mail.angler).toHaveBeenCalledTimes(1)
    })

  it('ticked: one unconfirmed row with our consent text, one mail, and its link confirms — with /2027 hidden', async () => {
    const email = `ticked@${DOMAIN}`
    // The browser's own words for the consent and the source are ignored.
    expect((await post(noOffer(email.toUpperCase(), { newsletter: true, consent_text: 'evil', source_path: '/evil' }))).status).toBe(201)

    const rows = await signupsOf(email)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ list: 'news', consent_text: INQUIRY_NEWSLETTER_CONSENT, source_path: `/iceland/${PAGE.slug}`, confirmed_at: null })

    expect(mail.confirm).toHaveBeenCalledTimes(1)
    const sent = mail.confirm.mock.calls[0]![0] as { to: string; confirmUrl: string; texts: { mailSubject: string } }
    expect(sent.to.toLowerCase()).toBe(email)
    expect(sent.texts.mailSubject).not.toBe('')
    expect(sent.confirmUrl.startsWith(`${APP_URL}/newsletter/confirm/`)).toBe(true)
    // The link carries the real token: its hash is the row's, and it confirms the row.
    const token = sent.confirmUrl.split('/').pop()!
    expect(createHash('sha256').update(token).digest('hex')).toBe(rows[0]!.token_hash)
    await confirmSignup(token)
    expect((await signupsOf(email))[0]!.confirmed_at).not.toBeNull()
  })

  it('from an offer: the source is the offer\'s page; a page slug that does not show the offer is not believed', async () => {
    for (const [name, over] of [['offer', {}], ['foreign', { page_slug: 'iceland/no-such-page' }]] as const) {
      const email = `${name}@${DOMAIN}`
      expect((await post(forOffer(email, { newsletter: true, ...over }))).status).toBe(201)
      expect((await signupsOf(email)).map(r => r.source_path)).toEqual([`/experiences/${OFFER_SLUG}`])
    }
  })

  it('already confirmed: no mail, the row untouched, and the same answer as for a new address', async () => {
    const email = `confirmed@${DOMAIN}`
    await confirmSignup(await requestSignup({ email, list: 'news', consentText: 'The first words.', sourcePath: '/2027' }))
    const before = await signupsOf(email)

    const known = await post(noOffer(email, { newsletter: true }))
    const fresh = await post(noOffer(`fresh@${DOMAIN}`, { newsletter: true }))
    const unticked = await post(noOffer(`unticked@${DOMAIN}`))

    expect(await signupsOf(email)).toEqual(before)
    expect(mail.confirm).toHaveBeenCalledTimes(1)
    expect((mail.confirm.mock.calls[0]![0] as { to: string }).to).toBe(`fresh@${DOMAIN}`)
    const shape = (a: typeof known) => ({ ...a, body: { ...a.body, id: 'id' } })
    expect(shape(known)).toEqual(shape(fresh))
    expect(shape(known)).toEqual(shape(unticked))
  })

  it('confirmed once, unsubscribed since, and ticks the box again: a new link, and only it puts them back on the list', async () => {
    const email = `returns@${DOMAIN}`
    await confirmSignup(await requestSignup({ email, list: 'news', consentText: 'The first words.', sourcePath: '/2027' }))
    optedOut.add(email)
    await post(noOffer(email, { newsletter: true }))
    expect(await signupsOf(email)).toMatchObject([{ confirmed_at: null, consent_text: INQUIRY_NEWSLETTER_CONSENT }])
    const { confirmUrl } = mail.confirm.mock.calls[0]![0] as { confirmUrl: string }
    expect(await confirmSignup(confirmUrl.split('/').pop()!)).toBe(email)
    expect((await signupsOf(email))[0]!.confirmed_at).not.toBeNull()
  })

  it('RED: the sign-up throws → still 201, the inquiry in the database, its mails sent; the log names no address or token', async () => {
    const email = `throws@${DOMAIN}`
    const token = 'A'.repeat(43)
    signup.failure = new Error(`newsletter_signups write failed: ${email} /newsletter/confirm/${token}`)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect((await post(noOffer(email, { newsletter: true }))).status).toBe(201)
    expect(await inquiryCount(email)).toBe(1)
    expect(await signupsOf(email)).toEqual([])
    expect(mail.fa).toHaveBeenCalledTimes(1)
    expect(mail.angler).toHaveBeenCalledTimes(1)
    const logged = JSON.stringify(log.mock.calls)
    expect(logged).toContain('newsletter_signups write failed')
    expect(logged).not.toContain(email)
    expect(logged).not.toContain(token)
  })

  it('RED: the confirmation mail fails → still 201 and the inquiry\'s mails; the log has no address', async () => {
    const email = `mailfails@${DOMAIN}`
    mail.confirm.mockRejectedValue(new Error(`could not send to ${email}`))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await post(noOffer(email, { newsletter: true }))).status).toBe(201)
    expect(mail.angler).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(log.mock.calls)).toContain('could not send')
    expect(JSON.stringify(log.mock.calls)).not.toContain(email)
  })

  it('RED: the trap field filled with newsletter: true → the inquiry is kept, zero sign-ups, zero mails', async () => {
    const email = `trap@${DOMAIN}`
    expect((await post(noOffer(email, { newsletter: true, trip_notes_extra: 'http://spam.example' }))).status).toBe(201)
    expect(await inquiryCount(email)).toBe(1)
    expect(await signupsOf(email)).toEqual([])
    expect(mail.confirm).not.toHaveBeenCalled()
  })

  it.each(['ip', 'email'] as const)('over the newsletter\'s %s limit: the sign-up is skipped, the inquiry goes through', async which => {
    limit[which] = true
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const email = `limit-${which}@${DOMAIN}`
    expect((await post(noOffer(email, { newsletter: true }))).status).toBe(201)
    expect(await inquiryCount(email)).toBe(1)
    expect(await signupsOf(email)).toEqual([])
    expect(mail.confirm).not.toHaveBeenCalled()
    expect(JSON.stringify(log.mock.calls)).not.toContain(email)
  })
})
