/** POST /api/newsletter with the real per-address limit (FA-7.21), on the in-memory adapter: no Upstash, no mail. */
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ limiter: vi.fn(), request: vi.fn(), send: vi.fn() }))
vi.mock('@/lib/env', () => ({ env: { RATE_LIMIT_SALT: 'test-salt' } }))
vi.mock('@/lib/rate-limit/factory', () => ({ getRateLimiter: mocks.limiter }))
vi.mock('@/lib/cms/preview-access', () => ({ previewAccess: async () => null }))
vi.mock('@/lib/app-url', () => ({ getAppUrl: async () => 'https://site.test' }))
vi.mock('@/lib/email', () => ({ sendNewsletterConfirmEmail: mocks.send }))
vi.mock('@/lib/newsletter/consent', () => ({ askAgainIfOptedOut: vi.fn() }))
vi.mock('@fa/db/newsletter', () => ({ requestSignup: mocks.request }))
vi.mock('@fa/db/season-page', () => ({ getSeasonPage: async () => ({ crewLastDay: '2999-01-01', crewConsent: 'crew words', signConsent: 'news words' }), getSeasonPagePreview: vi.fn() }))

import { createMemoryLimiter } from '@/lib/rate-limit/memory'
import { POST } from '../route'

/** Sign-up number `n`, every one for another e-mail address. */
const post = (n: number, headers: Record<string, string>) => POST(new NextRequest('https://site.test/api/newsletter', {
  method: 'POST', headers, body: JSON.stringify({ email: `ann${n}@example.com`, list: 'news' }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.limiter.mockReturnValue(createMemoryLimiter(() => 1_800_000_000_000))
  mocks.request.mockResolvedValue('TOKEN')
})

describe('POST /api/newsletter — rate limit per address', () => {
  it.each([
    ['', () => ({})],
    [', whatever cf-connecting-ip the client sends', (n: number) => ({ 'cf-connecting-ip': `198.51.100.${n}` })],
  ])('RED: the 6th request from one address gets 429 with Retry-After, nothing kept or mailed%s', async (_, extra) => {
    const from = (n: number, ip: string) => post(n, { ...extra(n), 'x-vercel-forwarded-for': ip })
    for (let n = 1; n <= 5; n++) expect((await from(n, '203.0.113.7')).status).toBe(200)
    const sixth = await from(6, '203.0.113.7')
    expect(sixth.status).toBe(429)
    expect(Number(sixth.headers.get('Retry-After'))).toBeGreaterThan(0)
    expect(mocks.request).toHaveBeenCalledTimes(5)
    expect(mocks.send).toHaveBeenCalledTimes(5)
    expect((await from(7, '203.0.113.8')).status).toBe(200)
  })
})
