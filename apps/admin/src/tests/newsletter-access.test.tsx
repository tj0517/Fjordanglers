/**
 * Who may write, test, schedule and send a newsletter (FA-7.22), against the real local Auth, database
 * and storage. The fakes are Next's request scope and the site, a separate deployment: its answer is
 * replaced at `fetch`, and what the panel asks for is read there.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { env } from '@fa/db/env'
import * as store from '@fa/db/newsletters'
import { createServiceClient } from '@fa/db/server'
import { storageUp } from '@fa/db/testing/archive-storage'
import { EMPTY_HERO, type NewsletterDraft } from '@fa/db/shared/newsletter/content'
import { localPsql } from '@fa/db/testing/guide-facts'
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
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}))

import { signIn } from '@/actions/auth'
import * as actions from '@/actions/newsletters'
import NewsletterPage from '@/app/(panel)/newsletter/[id]/page'
import NewslettersPage from '@/app/(panel)/newsletter/page'
import { polishDay, polishMoment, whenText } from '@/lib/newsletters/time'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const SITE = 'http://localhost:3999'
const DRAFT: NewsletterDraft = {
  subject: 'FA-7.22 panel test', inboxText: 'Big browns', signature: 'both',
  content: { hero: EMPTY_HERO, blocks: [{ id: 'a', kind: 'text', heading: '', text: 'Hello.' }] },
}
const FOOTER = { footerReason: 'Changed by a stranger', footerUnsubscribe: 'Unsubscribe', footerCompany: 'X\nY' }

const db = createServiceClient()
/** Newsletters by anyone but the staff account: the website's tests write theirs beside this file, as staff. */
const count = async () => (await db.from('newsletters').select('id', { count: 'exact', head: true }).or(`created_by.is.null,created_by.neq.${STAFF.id}`)).count
const footerRow = async () => (await db.from('site_pages').select('*').eq('slug', 'newsletter').single()).data!
const realFetch = globalThis.fetch
let guide: RoleTestUser
let id = ''
let asked: Record<string, unknown>[] = []
let siteAnswer: (op: unknown) => Response | 'lost' = () => Response.json({ ok: true })
const made: string[] = []

beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => {
  await guide.remove()
  const { data } = await db.from('newsletters').select('id').eq('subject', DRAFT.subject)
  const ids = [...made, ...(data ?? []).map(row => row.id)].map(one => `'${one}'`).join(',')
  expect(localPsql(`begin; set local session_replication_role = replica; delete from public.newsletters where id in (${ids}); delete from public.audit_log where record_id in (${ids}); commit;`).err).toBe('')
})
beforeEach(async () => {
  jar.clear()
  asked = []
  siteAnswer = () => Response.json({ ok: true })
  env.PANEL_SITE_SECRET = 'test-secret-for-the-newsletter-panel-01'
  env.PUBLIC_SITE_URL = SITE
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(SITE)) return realFetch(input, init)
    const body: Record<string, unknown> = JSON.parse(String(init?.body))
    asked.push(body)
    const answer = siteAnswer(body.op)
    if (answer === 'lost') throw new TypeError('fetch failed')
    return answer
  }))
  id = await store.createNewsletter(DRAFT, STAFF.id)
  made.push(id)
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
const version = async () => (await store.getNewsletter(id))!.updatedAt
const page = (one = id) => NewsletterPage({ params: Promise.resolve({ id: one }) })
/** The row on its way out, written the way the site does it. */
async function send(status: 'scheduled' | 'failed' | 'sent') {
  const mail = { html: '<p>THE-MAIL {{{RESEND_UNSUBSCRIBE_URL}}}</p>', text: '{{{RESEND_UNSUBSCRIBE_URL}}}' }
  const tested = (await store.recordTest(id, await version(), mail, store.newsletterHash({ ...DRAFT, ...mail }), STAFF.id))!
  if (status === 'scheduled') return store.scheduleNewsletter(id, tested, '2030-01-02T08:00:00Z', STAFF.id)
  await store.claimDraft(id, tested, STAFF.id)
  if (status === 'failed') return store.markFailed(id, 'Nothing was sent: a test.')
  await store.markCampaignRequested(id)
  return store.markSent(id, `test-${id}`, 4)
}

/** One valid call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  startNewsletter:        () => actions.startNewsletter({ slug: null }),
  saveNewsletterDraft:    async () => actions.saveNewsletterDraft({ id, version: await version(), draft: { ...DRAFT, inboxText: 'Changed by a stranger' } }),
  openNewsletterUpload:   () => actions.openNewsletterUpload({ name: 'a.jpg', size: 1000, use: 'mail' }),
  finishNewsletterUpload: () => actions.finishNewsletterUpload({ path: 'upload/11111111-1111-4111-8111-111111111111.jpg', use: 'mail' }),
  testNewsletter:         () => actions.testNewsletter({ id }),
  scheduleNewsletter:     () => actions.scheduleNewsletter({ id, day: '2030-01-02', time: '09:00' }),
  sendNewsletter:         () => actions.sendNewsletter({ id }),
  cancelNewsletter:       () => actions.cancelNewsletter({ id }),
  reopenFailedNewsletter: () => actions.reopenFailedNewsletter({ id }),
  deleteNewsletterDraft:  () => actions.deleteNewsletterDraft({ id }),
  copyNewsletter:         () => actions.copyNewsletter({ id }),
  saveFooter:             () => actions.saveFooter(FOOTER),
}

describe('who gets in', () => {
  const strangers: [string, (() => { email: string; password: string }) | null][] = [
    ['nobody signed in', null], ['angler@seed.test', () => ANGLER], ['an account with the role guide', () => guide],
  ]
  it.each(strangers)('RED: %s → no page and not one action', async (_who, account) => {
    if (account != null) await signInAs(account())
    const [rows, before, footer] = [await count(), await store.getNewsletter(id), await footerRow()]
    expect(await NewslettersPage({})).toBeNull()
    expect(await page()).toBeNull()
    for (const [name, call] of Object.entries(calls)) await expect(call(), name).rejects.toThrow()
    expect(asked).toEqual([])
    expect(await count()).toBe(rows)
    expect(await store.getNewsletter(id)).toEqual(before)
    expect(await footerRow()).toEqual(footer)
  })

  it.each([['staff', STAFF], ['admin', ADMIN]] as const)('%s sees the list and the draft', async (_role, account) => {
    await signInAs(account)
    const list = renderToStaticMarkup(<>{await NewslettersPage({})}</>)
    for (const text of ['Newsletter', 'New newsletter', DRAFT.subject, 'Footer of every newsletter']) expect(list).toContain(text)
    const editor = renderToStaticMarkup(<>{await page()}</>)
    for (const text of ['Send test to me', 'Schedule…', 'Send…', 'Top graphic', 'Tymon &amp; Krzychu']) expect(editor).toContain(text)
    // Never tested: both ways out are closed from the first moment.
    expect(editor).toMatch(/<button[^>]*disabled=""[^>]*>Schedule…/)
    expect(editor).toMatch(/<button[^>]*disabled=""[^>]*>Send…/)
    await expect(page('not-an-id')).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })
})

describe('staff at work', () => {
  beforeEach(async () => { await signInAs(STAFF) })

  it('saves a draft with their name; a second window with the older version is told, and overwrites nothing', async () => {
    siteAnswer = () => Response.json({ ok: true, html: '<p>x</p>', hash: 'a'.repeat(64) })
    const old = await version()
    const saved = await actions.saveNewsletterDraft({ id, version: old, draft: { ...DRAFT, inboxText: 'First' } })
    expect(saved).toMatchObject({ ok: true, html: '<p>x</p>' })
    expect(asked.at(-1)).toMatchObject({ op: 'preview', actorId: STAFF.id, id })
    expect(await actions.saveNewsletterDraft({ id, version: old, draft: { ...DRAFT, inboxText: 'Second' } })).toMatchObject({ ok: false, stale: true })
    expect(await store.getNewsletter(id)).toMatchObject({ inboxText: 'First', updatedBy: STAFF.id })
  })

  it('a save counts even when the site gives no preview', async () => {
    siteAnswer = () => 'lost'
    expect(await actions.saveNewsletterDraft({ id, version: await version(), draft: { ...DRAFT, inboxText: 'Kept' } })).toMatchObject({ ok: true, html: null })
    expect((await store.getNewsletter(id))!.inboxText).toBe('Kept')
  })

  it.each([
    ['a subject on two lines', { ...DRAFT, subject: 'a\nBcc: x@example.com' }], ['an unknown block', { ...DRAFT, content: { hero: EMPTY_HERO, blocks: [{ id: 'a', kind: 'html', html: '<b>' }] } }],
    ['a picture from another address', { ...DRAFT, content: { hero: { ...EMPTY_HERO, own: { path: 'https://evil.example/x.jpg', bytes: 1 } }, blocks: [] } }],
  ])('RED: %s is not saved', async (_name, draft) => {
    const before = await store.getNewsletter(id)
    expect(await actions.saveNewsletterDraft({ id, version: await version(), draft })).toMatchObject({ ok: false })
    expect(await store.getNewsletter(id)).toEqual(before)
  })

  it('RED: an upload of the wrong type or over 5 MB gets no address', async () => {
    for (const file of [{ name: 'a.svg', size: 10, use: 'mail' }, { name: 'a.webp', size: 10, use: 'own' }, { name: 'a.jpg', size: 5 * 1024 * 1024 + 1, use: 'mail' }]) {
      expect(await actions.openNewsletterUpload(file), file.name).toMatchObject({ ok: false })
    }
  })

  it.skipIf(!storageUp)('a photo gets an address for one upload, under a name the server makes', async () => {
    expect(await actions.openNewsletterUpload({ name: 'a.jpg', size: 10, use: 'mail' })).toMatchObject({ ok: true, path: expect.stringMatching(/^upload\/[0-9a-f-]{36}\.jpg$/) })
  })

  it('test, schedule and send name the person and the newsletter, never an address; the time is Polish', async () => {
    siteAnswer = op => Response.json(op === 'test' ? { ok: true, hash: 'a'.repeat(64), version: 'v' } : { ok: true })
    await actions.testNewsletter({ id })
    await actions.scheduleNewsletter({ id, day: '2030-07-02', time: '09:00' })
    await actions.sendNewsletter({ id })
    expect(asked).toEqual([
      { op: 'test', actorId: STAFF.id, id }, { op: 'schedule', actorId: STAFF.id, id, at: '2030-07-02T07:00:00.000Z' }, { op: 'send', actorId: STAFF.id, id },
    ])
  })

  it('no answer to Send never says that nothing was sent', async () => {
    siteAnswer = () => 'lost'
    expect(await actions.sendNewsletter({ id })).toMatchObject({ ok: false, message: expect.stringContaining('may have gone out') })
  })

  it('a scheduled one can be cancelled; a sent one is shown as it went out, copied, and nothing else', async () => {
    await send('scheduled')
    expect(renderToStaticMarkup(<>{await NewslettersPage({})}</>)).toContain('Goes out Wed, 2 Jan 2030, 09:00 (Polish time)')
    expect(await actions.deleteNewsletterDraft({ id })).toMatchObject({ ok: false })
    expect(await actions.cancelNewsletter({ id })).toEqual({ ok: true })
    expect((await store.getNewsletter(id))!.status).toBe('draft')

    await send('sent')
    const shown = renderToStaticMarkup(<>{await page()}</>)
    expect(shown).toContain('THE-MAIL')
    expect(shown).toContain('to 4 people')
    expect(shown).not.toContain('Send test to me')
    expect(await actions.saveNewsletterDraft({ id, version: await version(), draft: DRAFT })).toMatchObject({ ok: false })
    for (const call of [actions.cancelNewsletter, actions.reopenFailedNewsletter, actions.deleteNewsletterDraft]) expect(await call({ id })).toMatchObject({ ok: false })
    const copy = await actions.copyNewsletter({ id })
    if (!copy.ok) throw new Error(copy.message)
    made.push(copy.id)
    expect(await store.getNewsletter(copy.id)).toMatchObject({ status: 'draft', subject: DRAFT.subject, content: DRAFT.content, html: null, testedHash: null, sentAt: null })
  })

  it('one that failed before Resend was asked opens again', async () => {
    await send('failed')
    expect(renderToStaticMarkup(<>{await NewslettersPage({})}</>)).toContain('Nothing was sent: a test.')
    expect(await actions.reopenFailedNewsletter({ id })).toEqual({ ok: true })
  })

  it('the footer: saved by staff, never without a reason, link words or address', async () => {
    // The same words again: the website's tests send newsletters with this footer at the same time.
    const before = await footerRow()
    const texts = await store.getNewsletterFooter()
    try {
      expect(await actions.saveFooter(texts)).toEqual({ ok: true })
      const after = await footerRow()
      expect(after).toMatchObject({ texts: before.texts, updated_by: STAFF.id })
      expect(after.updated_at).not.toBe(before.updated_at)
      for (const wrong of [{ footerReason: '' }, { footerUnsubscribe: ' ' }, { footerCompany: 'Only a name' }]) {
        expect(await actions.saveFooter({ ...texts, ...wrong })).toMatchObject({ ok: false })
      }
      expect(await footerRow()).toEqual(after)
    } finally { await db.from('site_pages').update({ updated_by: before.updated_by, updated_at: before.updated_at }).eq('slug', 'newsletter') }
  })
})

it('Polish time: winter, summer, and the two days the clocks change', () => {
  expect(polishMoment('2027-01-04', '09:00')).toBe('2027-01-04T08:00:00.000Z')
  expect(polishMoment('2027-07-04', '09:00')).toBe('2027-07-04T07:00:00.000Z')
  expect(polishMoment('2027-03-28', '01:30')).toBe('2027-03-28T00:30:00.000Z')
  expect(polishMoment('2027-03-28', '03:30')).toBe('2027-03-28T01:30:00.000Z')
  expect(polishMoment('2027-10-31', '09:00')).toBe('2027-10-31T08:00:00.000Z')
  for (const [day, time] of [['2027-02-30', '09:00'], ['', '09:00'], ['2027-01-04', ''], ['2027-01-04', '25:00']]) expect(polishMoment(day, time)).toBeNull()
  expect(whenText('2027-01-04T08:00:00Z')).toBe('Mon, 4 Jan 2027, 09:00')
  expect(polishDay(1, Date.parse('2026-12-31T23:30:00Z'))).toBe('2027-01-02')
})
