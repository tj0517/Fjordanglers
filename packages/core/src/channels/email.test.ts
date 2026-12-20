import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import type { EmailConfig } from './config'
import { emailAdapter } from './email'
import { letterText, textToHtml } from './email-letter'

// Unit tests: Resend is never reached — fetch is stubbed. The API key is a dummy.
const logFakeSend = vi.fn<EmailConfig['logFakeSend']>()
const config = (faked: boolean, apiKey: string | undefined = 'test-dummy-key'): EmailConfig => ({
  from: 'FjordAnglers <contact@fjordanglers.com>', apiKey, isFaked: () => faked, logFakeSend,
})

const TO = 'jan.kowalski@example.com'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  logFakeSend.mockClear()
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => init?.method === 'POST'
    ? new Response('{"id":"re_test_123"}', { status: 200 })
    : new Response('{"id":"re_test_123","message_id":"<0102-abc@eu-west-1.amazonses.com>"}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('channels/email adapter with sends faked', () => {
  it('returns a fake result and never calls Resend', async () => {
    const result = await emailAdapter.send({ to: TO, subject: 'Hi', body: 'Hello' }, config(true))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.externalId).toMatch(/^fake-/)
    expect(result.messageId).toMatch(/^<fake-.+@dev\.fjordanglers\.com>$/)
    expect(logFakeSend.mock.calls).toEqual([['channel message', TO]])
  })

  it('without a Resend key returns a fake result, with no request and no log line', async () => {
    const result = await emailAdapter.send({ to: TO, subject: 'Hi', body: 'Hello' }, config(false, ''))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.externalId).toMatch(/^fake-/)
    expect(logFakeSend).not.toHaveBeenCalled()
  })
})

describe('channels/email adapter with real sends', () => {
  const posted = () => JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)) as Record<string, unknown>

  it('calls Resend with the letter, then reads the Message-ID Resend gave it', async () => {
    const result = await emailAdapter.send({ to: TO, subject: 'Hi', body: 'Hello' }, config(false))

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-dummy-key' })
    const body = posted()
    expect(body.from).toBe('FjordAnglers <contact@fjordanglers.com>')
    expect(body.to).toBe(TO)
    expect(body.subject).toBe('Hi')
    expect(body.text).toBe(letterText('Hello'))
    // HTML twin — without it Resend cannot inject its open-tracking pixel
    expect(body.html).toBe(textToHtml('Hello'))
    // No Message-ID of ours: Resend replaces it, so it would name a mail no mailbox knows.
    expect(body.headers).toEqual({})
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://api.resend.com/emails/re_test_123')
    expect(result).toEqual({ externalId: 're_test_123', threadKey: null, messageId: '<0102-abc@eu-west-1.amazonses.com>' })
  })

  it('a reply cites its parent and the chain; header values cannot carry a line break', async () => {
    await emailAdapter.send({
      to: TO, subject: 'Re: Hi\r\nBcc: evil@example.com', body: 'Hello',
      inReplyTo: '<b@x>', references: ['<a@x>', 'not an id\r\nX-Evil: 1', '<b@x>'],
    }, config(false))

    const body = posted()
    expect(body.subject).toBe('Re: Hi Bcc: evil@example.com')
    expect(body.headers).toEqual({ 'In-Reply-To': '<b@x>', References: '<a@x> <b@x>' })
  })

  it('sends attachments and names them in the plain-text part', async () => {
    await emailAdapter.send({
      to: TO, subject: 'Hi', body: 'See attached.',
      attachments: [{ filename: 'offer.pdf', content: 'QUJD', contentType: 'application/pdf' }],
    }, config(false))

    const body = posted()
    expect(body.attachments).toEqual([{ filename: 'offer.pdf', content: 'QUJD', content_type: 'application/pdf' }])
    expect(String(body.text)).toContain('Attached: offer.pdf')
  })

  it('stores the mail without an id when Resend does not have it yet', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => init?.method === 'POST'
      ? new Response('{"id":"re_test_123"}', { status: 200 })
      : new Response('{"id":"re_test_123","message_id":null}', { status: 200 }))
    const result = await emailAdapter.send({ to: TO, subject: 'Hi', body: 'Hello' }, config(false))
    expect(result).toEqual({ externalId: 're_test_123', threadKey: null, messageId: null })
  })
})
