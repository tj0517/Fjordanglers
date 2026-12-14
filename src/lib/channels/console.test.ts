import { describe, it, expect, vi } from 'vitest'
import { consoleAdapter, maskRecipient } from './console'
import { twilioSmsAdapter } from './sms'

describe('console channel', () => {
  it('prints instead of sending, with the number masked', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const r = await consoleAdapter.send({ to: '+48600100200', body: 'Which date?' })
    expect(r).toEqual({ externalId: null, threadKey: null })
    expect(log.mock.calls[0]![0]).toContain('***200')
    expect(log.mock.calls[0]![0]).not.toContain('600100')
    log.mockRestore()
  })
  it('masks short values completely', () => {
    expect(maskRecipient('12')).toBe('***')
  })
})

describe('sms channel (Twilio), with a fake fetch — nothing leaves the machine', () => {
  const SID = 'ACtest0000000000000000000000000000'
  const TOKEN = 'secret-test-token'
  const ok = () => vi.fn(async () => new Response(JSON.stringify({ sid: 'SM123' }), { status: 201 }))
  const adapter = (fetchImpl: typeof fetch) => twilioSmsAdapter({ accountSid: SID, authToken: TOKEN, from: '+18885550123', fetchImpl })

  it('posts To/From/Body to the Messages API with basic auth and returns the SID', async () => {
    const f = ok()
    const r = await adapter(f as unknown as typeof fetch).send({ to: '+1 (415) 555-2671', body: 'Which date?' })
    expect(r).toEqual({ externalId: 'SM123', threadKey: '+14155552671' })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`)
    expect(new URLSearchParams(init.body as string).get('To')).toBe('+14155552671')
    expect(new URLSearchParams(init.body as string).get('From')).toBe('+18885550123')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from(`${SID}:${TOKEN}`).toString('base64')}`)
  })

  it.each(['+48600100200', '+447700900123', '+1 876 555 0123'])('red: %s is not US/CA → refused, Twilio never called', async to => {
    const f = ok()
    await expect(adapter(f as unknown as typeof fetch).send({ to, body: 'x' })).rejects.toThrow('not a US/Canadian number')
    expect(f).not.toHaveBeenCalled()
  })

  it('red: a Twilio error is thrown without the token, the SID or the full number', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ code: 21211, message: 'Invalid To +14155552671' }), { status: 400 }))
    const err = await adapter(f as unknown as typeof fetch).send({ to: '+14155552671', body: 'x' }).catch((e: Error) => e)
    expect(String(err)).toContain('HTTP 400 code 21211')
    expect(String(err)).not.toContain(TOKEN)
    expect(String(err)).not.toContain(SID)
    expect(String(err)).not.toContain('5552671')
  })

  it('reads an inbound Twilio form', () => {
    const m = adapter(ok() as unknown as typeof fetch).parseInbound({ From: '+14155552671', Body: 'Hi', MessageSid: 'SMx' })
    expect(m).toMatchObject({ from: '+14155552671', body: 'Hi', externalId: 'SMx' })
    expect(adapter(ok() as unknown as typeof fetch).parseInbound({ From: 'nobody', Body: 'Hi' })).toBeNull()
  })
})
