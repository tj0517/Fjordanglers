/**
 * FA-A.05 — what apps/web passes to the engine: with RESEND_DEV_FAKE=1 the e-mail adapter of
 * `@fa/core` never reaches Resend and logs a masked address; without it, it sends with the app's
 * own sender and key. Resend is never reached — fetch is stubbed, the key is a dummy.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockEnv = vi.hoisted(() => ({
  RESEND_API_KEY:           'test-dummy-key',
  FA_FROM_EMAIL:            'FjordAnglers <contact@fjordanglers.com>',
  WHATSAPP_PHONE_NUMBER_ID: 'phone-123',
  WHATSAPP_ACCESS_TOKEN:    'token-abc',
  INSTAGRAM_ACCESS_TOKEN:   undefined as string | undefined,
  ANTHROPIC_API_KEY:        'ai-key' as string | undefined,
  AI_AUTO_SEND_DAILY_CAP:   undefined as number | undefined,
  NEXT_PUBLIC_APP_URL:      'https://site.example.com',
  STRIPE_SECRET_KEY:        'sk_test_dummy',
}))
vi.mock('@/lib/env', () => ({ env: mockEnv }))

const stripeMock = vi.hoisted(() => ({ create: vi.fn(), updateLink: vi.fn() }))
vi.mock('@fa/core/stripe/client', () => ({
  createStripeClient: (key: string) => { stripeMock.create(key); return { paymentLinks: { update: stripeMock.updateLink } } },
}))

import { emailAdapter } from '@fa/core/channels/email'
import { aiConfig, autoSendDeps, channelConfig, depositLinkDeps, pastPaymentDeps } from '../core-deps'

const TO = 'jan.kowalski@example.com'
const MESSAGE = { to: TO, subject: 'Hi', body: 'Hello' }

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  delete process.env.RESEND_DEV_FAKE
  fetchMock = vi.fn(async () => new Response('{"id":"re_test_123"}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete process.env.RESEND_DEV_FAKE
})

describe('channelConfig', () => {
  it('RESEND_DEV_FAKE=1: no request, one log line without the address', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    process.env.RESEND_DEV_FAKE = '1'

    const result = await emailAdapter.send(MESSAGE, channelConfig.email)

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.externalId).toMatch(/^fake-/)
    const line = String(infoSpy.mock.calls[0]?.[0])
    expect(line).toContain('type=channel message')
    expect(line).not.toContain(TO)
  })

  it('without the flag: one send with the app\'s sender and key', async () => {
    await emailAdapter.send(MESSAGE, channelConfig.email)

    // One send; the calls after it only read the Message-ID Resend gave the mail.
    expect(fetchMock.mock.calls.filter(call => (call as [string, RequestInit])[1]?.method === 'POST')).toHaveLength(1)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-dummy-key' })
    expect(JSON.parse(String(init.body))).toMatchObject({ from: mockEnv.FA_FROM_EMAIL, to: TO })
  })

  it('WhatsApp and Instagram settings come from the environment', () => {
    expect({ ...channelConfig.whatsapp }).toEqual({ phoneNumberId: 'phone-123', accessToken: 'token-abc' })
    expect(channelConfig.instagram.accessToken).toBeUndefined()
  })
})

describe('AI and deposit-link settings (FA-A.06)', () => {
  it('the AI key and the daily cap are read when used, not when the module loads', () => {
    expect(aiConfig.anthropicApiKey).toBe('ai-key')
    expect(aiConfig.autoSendDailyCap).toBeUndefined()
    mockEnv.ANTHROPIC_API_KEY = undefined
    mockEnv.AI_AUTO_SEND_DAILY_CAP = 3
    expect(autoSendDeps.ai.anthropicApiKey).toBeUndefined()
    expect(autoSendDeps.ai.autoSendDailyCap).toBe(3)
  })

  it('the agent sends with the site\'s channel settings', () => {
    expect(autoSendDeps.channels).toBe(channelConfig)
  })

  it('the Stripe client is created on first use, once, with the site\'s key; a link is switched off with it', async () => {
    expect(depositLinkDeps.siteUrl).toBe('https://site.example.com')
    expect(stripeMock.create).not.toHaveBeenCalled()

    await pastPaymentDeps.deactivatePaymentLink('plink_1')
    await pastPaymentDeps.deactivatePaymentLink('plink_2')

    expect(stripeMock.create.mock.calls).toEqual([['sk_test_dummy']])
    expect(stripeMock.updateLink.mock.calls).toEqual([['plink_1', { active: false }], ['plink_2', { active: false }]])
  })
})
