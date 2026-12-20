/**
 * The preview route the new panel calls (FA-7.19), against the local database: who may call it,
 * what it renders, and that a test mail can only reach a panel account's own address.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '@fa/db/env'
import { createServiceClient } from '@fa/db/server'
import { DEFAULT_EMAIL_TEMPLATES, emailTemplateFormOf } from '@fa/db/shared/email-templates/templates'
import { POST } from '../route'

const SECRET = 'test-secret-for-the-preview-route-0001'
const KEY = 'inquiry_received_angler'
const FORM = emailTemplateFormOf(DEFAULT_EMAIL_TEMPLATES[KEY])
const realFetch = globalThis.fetch
let sent: { to: string; subject: string }[] = []

const call = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) => POST(new Request('http://localhost/api/email-preview', {
  method: 'POST',
  headers: authorization == null ? {} : { authorization },
  body: typeof body === 'string' ? body : JSON.stringify(body),
}))
const request = (over: object = {}) => ({ key: KEY, sample: 'iceland', form: FORM, sendTestTo: null, ...over })
const userId = async (email: string) => {
  const { data } = await createServiceClient().auth.admin.listUsers({ perPage: 200 })
  return data.users.find(u => u.email === email)!.id
}

beforeEach(() => {
  env.PANEL_SITE_SECRET = SECRET
  delete process.env.RESEND_DEV_FAKE
  sent = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith('https://api.resend.com/')) return realFetch(input, init)
    sent.push(JSON.parse(String(init?.body)))
    return Response.json({ id: 'preview-test-1' })
  }))
})
afterEach(() => { vi.unstubAllGlobals() })

describe('who may call', () => {
  it.each([
    ['no header', null],
    ['a wrong secret', 'Bearer wrong-secret-wrong-secret-wrong-0001'],
    ['the secret without Bearer', SECRET],
  ])('RED: %s → 401, nothing rendered or sent', async (_name, authorization) => {
    const res = await call(request({ sendTestTo: await userId('admin@seed.test') }), authorization)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
    expect(sent).toEqual([])
  })

  it('RED: no secret configured (or one too short) → every call is refused, even with a matching header', async () => {
    env.PANEL_SITE_SECRET = undefined
    expect((await call(request(), 'Bearer undefined')).status).toBe(401)
    env.PANEL_SITE_SECRET = 'short'
    expect((await call(request(), 'Bearer short')).status).toBe(401)
  })
})

describe('the preview', () => {
  it('renders the texts of the form with the sample client: country, photo, number', async () => {
    const res = await call(request({ form: { ...FORM, heading: 'Hello {firstName}, {country} it is.' } }))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, sent: false, subject: expect.stringContaining('Iceland') })
    expect(body.html).toContain('Hello William, Iceland it is.')
    expect(body.html).toContain('email-hero-iceland-v2.jpg')
    expect(body.html).toContain('FA-7548')
    expect(body.text).toContain('Hello William, Iceland it is.')

    const none = await (await call(request({ sample: 'no-country' }))).json()
    expect(none.html).not.toContain('email-hero-')
    // No wrong place in what the client reads (the footer's list of destinations aside).
    expect(none.subject).not.toMatch(/Iceland|New Zealand/)
    expect(none.html.split('fjordanglers.com')[0].replace(/Iceland · Norway · New Zealand · Patagonia/g, '')).not.toMatch(/Iceland trip|New Zealand trip/)
  })

  it('text from the panel is text: markup is escaped', async () => {
    const body = await (await call(request({ form: { ...FORM, heading: '<script>alert(1)</script><b>bold</b>' } }))).json()
    expect(body.html).not.toContain('<script>alert(1)</script>')
    expect(body.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('an unknown variable is answered as a form error, with nothing rendered', async () => {
    const res = await call(request({ form: { ...FORM, intro: 'Hi {foo}' }, sendTestTo: await userId('admin@seed.test') }))
    expect(await res.json()).toEqual({ ok: false, errors: { intro: expect.stringContaining('Unknown variable {foo}') } })
    expect(sent).toEqual([])
  })

  it.each([
    ['not JSON', '{'],
    ['an unknown mail', request({ key: 'password_reset' })],
    ['an unknown sample', request({ sample: 'mars' })],
    ['an extra field', { ...request(), to: 'someone@elsewhere.test' }],
    ['an address instead of an account id', request({ sendTestTo: 'someone@elsewhere.test' })],
  ])('RED: %s → 400', async (_name, body) => {
    expect((await call(body)).status).toBe(400)
    expect(sent).toEqual([])
  })
})

describe('"Send test to me"', () => {
  it("goes to the panel account's own address, marked as a test", async () => {
    for (const who of ['admin@seed.test', 'staff@seed.test']) {
      sent = []
      const res = await call(request({ sendTestTo: await userId(who) }))
      expect(await res.json()).toMatchObject({ ok: true, sent: true })
      expect(sent).toHaveLength(1)
      expect(sent[0].to).toBe(who)
      expect(sent[0].subject).toMatch(/^\[Test\] Iceland/)
    }
  })

  it('RED: an account without a panel role, or an id that is no account, gets nothing', async () => {
    expect((await call(request({ sendTestTo: await userId('angler@seed.test') }))).status).toBe(403)
    expect((await call(request({ sendTestTo: '00000000-0000-4000-8000-000000000000' }))).status).toBe(403)
    expect(sent).toEqual([])
  })
})
