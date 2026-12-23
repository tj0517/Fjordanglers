/** POST /api/newsletter (FA-7.20): who gets a mail, what is stored, and what the answer gives away. */
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ page: vi.fn(), preview: vi.fn(), admin: vi.fn(), request: vi.fn(), again: vi.fn(), send: vi.fn(), ip: vi.fn(), email: vi.fn() }))
vi.mock('@fa/db/season-page', () => ({ getSeasonPage: mocks.page, getSeasonPagePreview: mocks.preview, getSeasonPageTexts: async () => texts }))
// The preview check runs for real (signature, expiry, page); only the session and the shared secret are stand-ins.
vi.mock('@fa/db/auth/guards', () => ({
  isAdminRequest: async () => mocks.admin(),
  requireAdmin: async () => { if (!mocks.admin()) throw new Error('Unauthorized') },
}))
vi.mock('@fa/db/cms/shared-secret', () => ({ panelSiteSecret: () => SECRET }))
vi.mock('@fa/db/newsletter', () => ({ requestSignup: mocks.request }))
vi.mock('@/lib/newsletter/consent', () => ({ askAgainIfOptedOut: mocks.again }))
vi.mock('@/lib/email', () => ({ sendNewsletterConfirmEmail: mocks.send }))
vi.mock('@/lib/app-url', () => ({ getAppUrl: async () => 'https://site.test' }))
vi.mock('@/lib/rate-limit/inquiries', () => ({ checkIpLimit: mocks.ip, checkEmailLimit: mocks.email, clientIpFromHeaders: () => '1.2.3.4' }))

import { authorizePreview, signPreviewToken } from '@fa/db/cms/preview-link'
import { POST } from '../route'

const SECRET = 'a-secret-the-panel-and-site-share'
const PAGE_ID = '7a1d2c3b-0000-4000-8000-000000000027'
const OTHER_PAGE = '7a1d2c3b-0000-4000-8000-000000000099'
const texts = { crewLastDay: '2999-01-01', crewConsent: 'crew words', signConsent: 'news words' }
const post = (body: unknown) => POST(new NextRequest('https://site.test/api/newsletter', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.page.mockResolvedValue(texts)
  mocks.admin.mockReturnValue(false)
  // As the real read: the link's own page, or any page for an admin.
  mocks.preview.mockImplementation(async grant => (await authorizePreview(grant))(PAGE_ID) ? texts : null)
  mocks.request.mockResolvedValue('TOKEN')
  mocks.ip.mockResolvedValue({ blocked: false })
  mocks.email.mockResolvedValue({ blocked: false })
})

describe('POST /api/newsletter', () => {
  it.each([['news', 'news words'], ['season_one_crew', 'crew words']])('keeps a %s sign-up with the consent of its own form and mails the link', async (list, consentText) => {
    const response = await post({ email: ' ann@example.com ', list, consentText: 'made up by the browser' })
    expect([response.status, await response.json()]).toEqual([200, { ok: true }])
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith({ email: 'ann@example.com', list, consentText, sourcePath: '/2027' })
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith({ to: 'ann@example.com', texts, confirmUrl: 'https://site.test/newsletter/confirm/TOKEN' })
    // Someone who opted out since they confirmed has to confirm again: settled before the link is made.
    expect(mocks.again).toHaveBeenCalledExactlyOnceWith('ann@example.com', list)
    expect(mocks.again.mock.invocationCallOrder[0]).toBeLessThan(mocks.request.mock.invocationCallOrder[0])
  })

  it('answers a bot in the hidden field like a person, and keeps nothing', async () => {
    const response = await post({ email: 'ann@example.com', list: 'news', website: 'https://spam.test' })
    expect([response.status, await response.json()]).toEqual([200, { ok: true }])
    expect(mocks.request).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it.each([[{ email: 'nope', list: 'news' }], [{ email: 'ann@example.com', list: 'vip' }], ['not json']])('refuses %j', async body => {
    expect((await post(body)).status).toBe(400)
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('refuses the crew list after the last day of the offer, and both lists while the page is off', async () => {
    mocks.page.mockResolvedValue({ ...texts, crewLastDay: '2020-01-01' })
    expect((await post({ email: 'ann@example.com', list: 'season_one_crew' })).status).toBe(410)
    expect((await post({ email: 'ann@example.com', list: 'news' })).status).toBe(200)
    mocks.page.mockResolvedValue(null)
    expect((await post({ email: 'ann@example.com', list: 'news' })).status).toBe(410)
    expect(mocks.request).toHaveBeenCalledTimes(1)
  })

  describe('while the page is off', () => {
    beforeEach(() => mocks.page.mockResolvedValue(null))
    const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000)
    const forged = () => { const t = signPreviewToken(SECRET, PAGE_ID); return t.slice(0, -2) + (t.endsWith('AA') ? 'BB' : 'AA') }

    it.each([
      ['the panel\'s signed link', () => ({ link: signPreviewToken(SECRET, PAGE_ID) })],
      ['an admin\'s session', () => { mocks.admin.mockReturnValue(true); return {} }],
    ])('keeps and mails a sign-up from the preview opened with %s', async (_, access) => {
      const response = await post({ email: 'ann@example.com', list: 'news', ...access() })
      expect([response.status, await response.json()]).toEqual([200, { ok: true }])
      expect(mocks.request).toHaveBeenCalledExactlyOnceWith({ email: 'ann@example.com', list: 'news', consentText: 'news words', sourcePath: '/2027' })
      expect(mocks.send).toHaveBeenCalledExactlyOnceWith({ to: 'ann@example.com', texts, confirmUrl: 'https://site.test/newsletter/confirm/TOKEN' })
    })

    it.each([
      ['no preview access', () => ({})],
      ['a flag from the browser', () => ({ preview: true, link: true })],
      ['an expired link', () => ({ link: signPreviewToken(SECRET, PAGE_ID, minutesAgo(16)) })],
      ['a forged link', () => ({ link: forged() })],
      ['a link signed with another secret', () => ({ link: signPreviewToken('not-the-secret', PAGE_ID) })],
      ['a link to another page', () => ({ link: signPreviewToken(SECRET, OTHER_PAGE) })],
    ])('refuses %s with 410 and keeps nothing', async (_, access) => {
      const response = await post({ email: 'ann@example.com', list: 'news', ...access() })
      expect(response.status).toBe(410)
      expect(mocks.request).not.toHaveBeenCalled()
      expect(mocks.send).not.toHaveBeenCalled()
    })

    it('keeps the hidden field, the end of the 10% offer and the limits in the preview', async () => {
      const link = signPreviewToken(SECRET, PAGE_ID)
      expect((await post({ email: 'ann@example.com', list: 'news', website: 'x', link })).status).toBe(200)
      mocks.preview.mockResolvedValue({ ...texts, crewLastDay: '2020-01-01' })
      expect((await post({ email: 'ann@example.com', list: 'season_one_crew', link })).status).toBe(410)
      expect(mocks.request).not.toHaveBeenCalled()
      mocks.email.mockResolvedValue({ blocked: true, retryAfterSec: 60 })
      expect((await post({ email: 'ann@example.com', list: 'news', link })).status).toBe(429)
      expect(mocks.request).not.toHaveBeenCalled()
    })

    it('puts the link token in no log', async () => {
      const link = signPreviewToken(SECRET, PAGE_ID)
      const logs = [vi.spyOn(console, 'error').mockImplementation(() => {}), vi.spyOn(console, 'info').mockImplementation(() => {}), vi.spyOn(console, 'log').mockImplementation(() => {}), vi.spyOn(console, 'warn').mockImplementation(() => {})]
      mocks.send.mockRejectedValue(new Error('down'))
      expect((await post({ email: 'ann@example.com', list: 'news', link })).status).toBe(500)
      expect(JSON.stringify(logs.flatMap(l => l.mock.calls))).not.toContain(link.split('.')[2])
    })
  })

  it('takes sign-ups on the public page without any preview access', async () => {
    expect((await post({ email: 'ann@example.com', list: 'news' })).status).toBe(200)
    expect(mocks.preview).not.toHaveBeenCalled()
  })

  it.each(['ip', 'email'] as const)('stops at the %s limit with Retry-After', async limit => {
    mocks[limit].mockResolvedValue({ blocked: true, retryAfterSec: 60 })
    const response = await post({ email: 'ann@example.com', list: 'news' })
    expect([response.status, response.headers.get('Retry-After')]).toEqual([429, '60'])
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('counts a newsletter sign-up apart from inquiries', async () => {
    await post({ email: 'ann@example.com', list: 'news' })
    expect(mocks.ip).toHaveBeenCalledWith('1.2.3.4', 'newsletter')
    expect(mocks.email).toHaveBeenCalledWith('ann@example.com', 'newsletter')
  })

  it('says so when the mail cannot go out', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.send.mockRejectedValue(new Error('down'))
    expect((await post({ email: 'ann@example.com', list: 'news' })).status).toBe(500)
  })
})
