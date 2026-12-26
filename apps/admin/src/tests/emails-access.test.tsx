/**
 * Who may read and change the texts of the client e-mails (FA-7.19), against the real local Auth and
 * database. The fakes are Next's request scope (a cookie jar, `revalidatePath`) and the site, which
 * is a separate deployment: its answer is replaced at `fetch`, and what the panel sends is read there.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { env } from '@fa/db/env'
import { createServiceClient } from '@fa/db/server'
import { DEFAULT_EMAIL_TEMPLATES, emailTemplateFormOf } from '@fa/db/shared/email-templates/templates'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => {} }),
}))

import { signIn } from '@/actions/auth'
import * as actions from '@/actions/emails'
import EmailPage from '@/app/(panel)/emails/[key]/page'
import EmailsPage from '@/app/(panel)/emails/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const KEY = 'deposit_confirmed_angler'
const FORM = emailTemplateFormOf(DEFAULT_EMAIL_TEMPLATES[KEY])
const SECRET = 'test-secret-for-the-emails-section-0001'
const SITE = 'http://localhost:3999'

const db = createServiceClient()
const row = async () => (await db.from('email_templates').select('*').eq('key', KEY).single()).data!
const audit = async () => (await db.from('audit_log').select('operation, changed_by, old_data, new_data').eq('table_name', 'email_templates').order('changed_at', { ascending: true })).data ?? []

let guide: RoleTestUser
let before: Awaited<ReturnType<typeof row>>
let auditBefore = 0
const realFetch = globalThis.fetch
let asked: { url: string; authorization: string | null; redirect: RequestInit['redirect']; body: Record<string, unknown> }[] = []
let siteAnswer: () => Response = () => Response.json({ ok: true, subject: 'S', html: '<p>mail</p>', text: 'mail', sent: false })

beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => { await guide.remove() })
beforeEach(async () => {
  jar.clear()
  asked = []
  env.PANEL_SITE_SECRET = SECRET
  env.PUBLIC_SITE_URL = SITE
  before = await row()
  auditBefore = (await audit()).length
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(SITE)) return realFetch(input, init)
    asked.push({ url, authorization: new Headers(init?.headers).get('authorization'), redirect: init?.redirect, body: JSON.parse(String(init?.body)) })
    return siteAnswer()
  }))
})
afterEach(async () => {
  vi.unstubAllGlobals()
  // Back to what it was, as the database owner: no audit line of ours stays behind.
  await db.from('email_templates').upsert(before)
  const lines = await audit()
  if (lines.length > auditBefore) await db.from('audit_log').delete().eq('table_name', 'email_templates').gte('changed_at', new Date(Date.now() - 60_000).toISOString())
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

/** One valid call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  saveEmailTexts: () => actions.saveEmailTexts({ key: KEY, form: { ...FORM, heading: 'Changed by a stranger' } }),
  previewEmail:   () => actions.previewEmail({ key: KEY, sample: 'iceland', form: FORM }),
  sendTestToMe:   () => actions.sendTestToMe({ key: KEY, sample: 'iceland', form: FORM }),
}

describe('who gets in', () => {
  const strangers: [string, (() => { email: string; password: string }) | null][] = [
    ['nobody signed in', null],
    ['angler@seed.test', () => ANGLER],
    ['an account with the role guide', () => guide],
  ]
  it.each(strangers)('RED: %s → no page, no save, no preview, no test mail', async (_who, account) => {
    if (account != null) await signInAs(account())
    expect(await EmailsPage({})).toBeNull()
    expect(await EmailPage({ params: Promise.resolve({ key: KEY }) })).toBeNull()
    for (const call of Object.values(calls)) await expect(call()).rejects.toThrow()
    expect(asked).toEqual([])
    expect((await row()).heading).toBe(before.heading)
    expect(await audit()).toHaveLength(auditBefore)
  })

  it.each([['staff', STAFF], ['admin', ADMIN]] as const)('%s sees the four mails and the form of one', async (_role, account) => {
    await signInAs(account)
    const list = renderToStaticMarkup(<>{await EmailsPage({})}</>)
    for (const title of ['Inquiry received', 'Deposit link', 'Deposit confirmed', 'After the trip']) expect(list).toContain(title)
    expect(list.match(/Not sent at the moment/g)).toHaveLength(2)
    const page = renderToStaticMarkup(<>{await EmailPage({ params: Promise.resolve({ key: KEY }) })}</>)
    expect(page).toContain('>Deposit confirmed</h1>')
    expect(page).toContain('Send test to me')
    expect(page).toContain('{firstName}')
    await expect(EmailPage({ params: Promise.resolve({ key: 'password_reset' }) })).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })
})

describe('saving', () => {
  it('staff: the text is stored, stamped with who saved it, and one audit line says what changed', async () => {
    await signInAs(STAFF)
    expect(await actions.saveEmailTexts({ key: KEY, form: { ...FORM, heading: 'You are booked, {firstName}.' } })).toEqual({ ok: true })

    const now = await row()
    expect(now).toMatchObject({ heading: 'You are booked, {firstName}.', updated_by: STAFF.id, subject: before.subject })
    const lines = (await audit()).slice(auditBefore)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ operation: 'UPDATE', changed_by: STAFF.id })
    expect((lines[0].old_data as { heading: string }).heading).toBe(before.heading)
    expect((lines[0].new_data as { heading: string }).heading).toBe('You are booked, {firstName}.')
  })

  it.each([
    ['an unknown variable', { intro: 'Hello {foo}' }, 'intro', 'Unknown variable {foo}'],
    ['a stray bracket', { subject: 'Booked {' }, 'subject', 'A curly bracket without a variable'],
    ['a blank heading', { heading: '  ' }, 'heading', 'Heading cannot be blank'],
    ['a subject with a line break', { subject: 'Booked\r\nBcc: someone@elsewhere.test' }, 'subject', 'Subject must be one line'],
  ])('RED: %s is refused with a message at its field; nothing is stored', async (_name, patch, field, text) => {
    await signInAs(ADMIN)
    const result = await actions.saveEmailTexts({ key: KEY, form: { ...FORM, ...patch } })
    expect(result).toMatchObject({ ok: false, message: 'Not saved: correct the marked fields.' })
    expect(result.ok ? '' : result.errors[field]).toContain(text)
    expect(await row()).toEqual(before)
    expect(await audit()).toHaveLength(auditBefore)
  })

  it.each([
    ['an unknown mail', { key: 'password_reset', form: FORM }],
    ['an extra field', { key: KEY, form: FORM, updated_by: STAFF.id }],
    ['a form that takes the steps away from a mail that has them', { key: KEY, form: { ...FORM, steps: null } }],
    ['a form that adds a button to a mail without one', { key: KEY, form: { ...FORM, ctaLabel: 'Pay' } }],
    ['nothing', null],
  ])('RED: %s is refused; nothing is stored', async (_name, input) => {
    await signInAs(ADMIN)
    expect(await actions.saveEmailTexts(input)).toMatchObject({ ok: false })
    expect(await row()).toEqual(before)
  })
})

describe('preview and test', () => {
  it('the preview asks the configured site with the secret, never following a redirect, and with no recipient', async () => {
    await signInAs(STAFF)
    expect(await actions.previewEmail({ key: KEY, sample: 'new-zealand', form: FORM })).toEqual({ ok: true, subject: 'S', html: '<p>mail</p>' })
    expect(asked).toEqual([{ url: `${SITE}/api/email-preview`, authorization: `Bearer ${SECRET}`, redirect: 'manual', body: { key: KEY, sample: 'new-zealand', form: FORM, sendTestTo: null } }])
  })

  it('"Send test to me" names the signed-in account — an address or another id in the input is refused', async () => {
    await signInAs(STAFF)
    await actions.sendTestToMe({ key: KEY, sample: 'iceland', form: FORM })
    expect(asked[0].body.sendTestTo).toBe(STAFF.id)

    asked = []
    for (const extra of [{ sendTestTo: ADMIN.id }, { to: 'someone@elsewhere.test' }]) {
      expect(await actions.sendTestToMe({ key: KEY, sample: 'iceland', form: FORM, ...extra })).toMatchObject({ ok: false })
    }
    expect(asked).toEqual([])
  })

  it('field errors from the site come back to the form; a site that refuses or is not configured gives a sentence', async () => {
    await signInAs(ADMIN)
    siteAnswer = () => Response.json({ ok: false, errors: { intro: 'Unknown variable {foo}.' } })
    expect(await actions.previewEmail({ key: KEY, sample: 'iceland', form: FORM })).toMatchObject({ ok: false, errors: { intro: 'Unknown variable {foo}.' } })

    siteAnswer = () => new Response('{"error":"Unauthorized"}', { status: 401 })
    expect(await actions.previewEmail({ key: KEY, sample: 'iceland', form: FORM })).toEqual({ ok: false, message: 'The preview could not be made. Try again.', errors: {} })
    expect(await actions.sendTestToMe({ key: KEY, sample: 'iceland', form: FORM })).toEqual({ ok: false, message: 'The test e-mail was not sent. Try again.', errors: {} })

    siteAnswer = () => Response.json({ ok: true, subject: 'S', html: '<p>mail</p>', text: 'mail', sent: false, extra: 1 })
    expect(await actions.previewEmail({ key: KEY, sample: 'iceland', form: FORM })).toMatchObject({ ok: false })

    asked = []
    env.PANEL_SITE_SECRET = undefined
    expect(await actions.previewEmail({ key: KEY, sample: 'iceland', form: FORM })).toMatchObject({ ok: false, message: expect.stringContaining('PANEL_SITE_SECRET is missing') })
    env.PANEL_SITE_SECRET = SECRET
    env.PUBLIC_SITE_URL = 'http://site.example'
    expect(await actions.previewEmail({ key: KEY, sample: 'iceland', form: FORM })).toMatchObject({ ok: false, message: 'PUBLIC_SITE_URL must be https.' })
    expect(asked).toEqual([])
    siteAnswer = () => Response.json({ ok: true, subject: 'S', html: '<p>mail</p>', text: 'mail', sent: false })
  })
})
