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
}))
vi.mock('@/lib/env', () => ({ env: mockEnv }))

import { emailAdapter } from '@fa/core/channels/email'
import { channelConfig } from '../core-deps'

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

  it('without the flag: one request with the app\'s sender and key', async () => {
    await emailAdapter.send(MESSAGE, channelConfig.email)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-dummy-key' })
    expect(JSON.parse(String(init.body))).toMatchObject({ from: mockEnv.FA_FROM_EMAIL, to: TO })
  })

  it('WhatsApp and Instagram settings come from the environment', () => {
    expect({ ...channelConfig.whatsapp }).toEqual({ phoneNumberId: 'phone-123', accessToken: 'token-abc' })
    expect(channelConfig.instagram.accessToken).toBeUndefined()
  })
})
