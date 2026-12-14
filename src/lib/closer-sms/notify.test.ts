import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockEnv = vi.hoisted((): Record<string, string | undefined> => ({
  OWNER_EMAIL: 'owner@example.test', NEXT_PUBLIC_APP_URL: 'https://www.fjordanglers.com',
  RESEND_API_KEY: 're_test', FA_FROM_EMAIL: 'FjordAnglers <contact@fjordanglers.com>',
}))
vi.mock('@/lib/env', () => ({ env: mockEnv }))

import { sendSilenceNotice, silenceEmail } from './notify'

const notice = { inquiryId: 'f5a00000-0000-4000-8000-000000000001', clientName: 'Anna <Nowak>', messages: ['May 12?', 'and 2 of us'], reason: 'tj took the thread over' }

beforeEach(() => { mockEnv.OWNER_EMAIL = 'owner@example.test'; delete process.env.RESEND_DEV_FAKE })

describe('silence notice', () => {
  it('names the client, quotes the messages, gives the reason and the /admin/closer link (HTML escaped)', () => {
    const e = silenceEmail(notice, 'https://www.fjordanglers.com/')
    expect(e.subject).toBe('SMS from Anna <Nowak> — the bot is not answering')
    expect(e.text).toContain('> May 12?\n> and 2 of us')
    expect(e.text).toContain('tj took the thread over')
    expect(e.text).toContain('https://www.fjordanglers.com/admin/closer?id=f5a00000-0000-4000-8000-000000000001')
    expect(e.html).toContain('Anna &lt;Nowak&gt;')
    expect(e.html).not.toContain('<Nowak>')
  })

  it('posts to Resend, to OWNER_EMAIL, from FA_FROM_EMAIL', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 }))
    expect(await sendSilenceNotice(notice, f as unknown as typeof fetch)).toBe('sent')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect(JSON.parse(init.body as string)).toMatchObject({ to: 'owner@example.test', from: 'FjordAnglers <contact@fjordanglers.com>' })
  })

  it('RESEND_DEV_FAKE=1 → nothing goes out', async () => {
    process.env.RESEND_DEV_FAKE = '1'
    const f = vi.fn()
    expect(await sendSilenceNotice(notice, f as unknown as typeof fetch)).toBe('faked')
    expect(f).not.toHaveBeenCalled()
  })

  it('no OWNER_EMAIL, or Resend fails → reported, never thrown', async () => {
    mockEnv.OWNER_EMAIL = undefined
    expect(await sendSilenceNotice(notice, vi.fn() as unknown as typeof fetch)).toBe('no_owner')
    mockEnv.OWNER_EMAIL = 'owner@example.test'
    const f = vi.fn(async () => new Response('x', { status: 500 }))
    expect(await sendSilenceNotice(notice, f as unknown as typeof fetch)).toBe('failed')
  })
})
