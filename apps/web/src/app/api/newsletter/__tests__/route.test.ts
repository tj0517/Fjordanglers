/** POST /api/newsletter (FA-7.20): who gets a mail, what is stored, and what the answer gives away. */
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ page: vi.fn(), request: vi.fn(), send: vi.fn(), ip: vi.fn(), email: vi.fn() }))
vi.mock('@fa/db/season-page', () => ({ getSeasonPage: mocks.page }))
vi.mock('@fa/db/newsletter', () => ({ requestSignup: mocks.request }))
vi.mock('@/lib/email', () => ({ sendNewsletterConfirmEmail: mocks.send }))
vi.mock('@/lib/app-url', () => ({ getAppUrl: async () => 'https://site.test' }))
vi.mock('@/lib/rate-limit/inquiries', () => ({ checkIpLimit: mocks.ip, checkEmailLimit: mocks.email, clientIpFromHeaders: () => '1.2.3.4' }))

import { POST } from '../route'

const texts = { crewLastDay: '2999-01-01', crewConsent: 'crew words', signConsent: 'news words' }
const post = (body: unknown) => POST(new NextRequest('https://site.test/api/newsletter', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.page.mockResolvedValue(texts)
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
