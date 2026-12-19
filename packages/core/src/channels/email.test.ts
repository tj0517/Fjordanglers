import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import type { EmailConfig } from './config'
import { emailAdapter, textToHtml } from './email'

// Unit tests: Resend is never reached — fetch is stubbed. The API key is a dummy.
const logFakeSend = vi.fn<EmailConfig['logFakeSend']>()
const config = (faked: boolean, apiKey: string | undefined = 'test-dummy-key'): EmailConfig => ({
  from: 'FjordAnglers <contact@fjordanglers.com>', apiKey, isFaked: () => faked, logFakeSend,
})

const TO = 'jan.kowalski@example.com'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  logFakeSend.mockClear()
  fetchMock = vi.fn(async () => new Response('{"id":"re_test_123"}', { status: 200 }))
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
    expect(result.threadKey).toMatch(/@dev\.fjordanglers\.com>$/)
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
  it('calls Resend once with the expected body and returns the Resend id', async () => {
    const result = await emailAdapter.send({ to: TO, subject: 'Hi', body: 'Hello' }, config(false))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-dummy-key' })
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(body.from).toBe('FjordAnglers <contact@fjordanglers.com>')
    expect(body.to).toBe(TO)
    expect(body.subject).toBe('Hi')
    expect(body.text).toBe('Hello')
    // HTML twin — without it Resend cannot inject its open-tracking pixel
    expect(body.html).toBe(textToHtml('Hello'))
    expect(result.externalId).toBe('re_test_123')
  })
})

describe('textToHtml — HTML twin of channel emails (enables Resend open tracking)', () => {
  it('escapes HTML so a message body cannot inject markup', () => {
    const html = textToHtml('<script>alert(1)</script> & "x"')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&amp; &quot;x&quot;')
  })

  it('keeps line breaks and paragraphs', () => {
    const html = textToHtml('Hi Anna,\nline two\n\nBest,\nTymon')
    expect(html).toContain('<p style="margin:0 0 1em 0">Hi Anna,<br>line two</p>')
    expect(html).toContain('Best,<br>Tymon</p>')
  })

  it('normalises CRLF', () => {
    expect(textToHtml('a\r\nb')).toContain('a<br>b')
  })

  it('links URLs without swallowing trailing punctuation or quotes', () => {
    const html = textToHtml('See "https://fjordanglers.com/offers/abc?x=1&y=2". Thanks')
    expect(html).toContain('<a href="https://fjordanglers.com/offers/abc?x=1&amp;y=2">https://fjordanglers.com/offers/abc?x=1&amp;y=2</a>&quot;. Thanks')
  })
})
