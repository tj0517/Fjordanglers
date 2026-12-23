/**
 * The way of a newsletter out of the house (FA-7.22), on the real local database with a pretend Resend
 * behind `fetch`: who is on the list, what an unsubscribe does, that one newsletter is one campaign,
 * and that a failure on the way sends nothing. Only @example.com addresses.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env as dbEnv } from '@fa/db/env'
import { newsletterRecipients, requestSignup } from '@fa/db/newsletter'
import * as store from '@fa/db/newsletters'
import { EMPTY_HERO, type NewsletterDraft } from '@fa/db/shared/newsletter/content'
import { createServiceClient } from '@fa/db/server'
import { SITE_URL } from '@fa/db/shared/site'
import { localPsql } from '@fa/db/testing/guide-facts'
import { createRoleTestUser } from '@fa/db/testing/role-user'
import { confirmNewsletterSignup } from '@/actions/newsletter'
import { env } from '@/lib/env'
import { POST as panelRoute } from '@/app/api/panel-newsletter/route'
import { GET as cronRoute } from '@/app/api/cron/newsletter/route'
import { askAgainIfOptedOut } from '../consent'
import { fakeResend } from '../resend'
import { createFakeResend, type FakeResend } from '../resend-fake'

/** What the site does after its answer. */
const afterAnswer = vi.hoisted((): (() => unknown)[] => [])
vi.mock('next/server', async original => ({ ...(await original<typeof import('next/server')>()), after: (work: () => unknown) => { afterAnswer.push(work) } }))
vi.mock('next/cache', async original => ({ ...(await original<typeof import('next/cache')>()), revalidatePath: vi.fn() }))

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const SECRET = 'test-secret-for-the-newsletter-route-01'
const CRON = 'test-cron-secret'
const SEGMENT = '402f3719-0000-4000-8000-000000000001'
const CHRISTMAS = '402f3719-0000-4000-8000-000000000002'
const RUN = randomUUID().slice(0, 8)
const at = (name: string) => `${name}-${RUN}@example.com`

const db = createServiceClient()
const realFetch = globalThis.fetch
let resend: FakeResend
/** Every request that reached Resend, "METHOD /path". */
let calls: string[] = []
/** Answers instead of the pretend Resend for one request; "lost" is a connection that breaks. */
let trouble: (request: string) => Response | 'lost' | null = () => null
const made: string[] = []

const DRAFT: NewsletterDraft = {
  subject: 'May in Iceland', inboxText: 'Big browns', signature: 'krzychu',
  content: { hero: EMPTY_HERO, blocks: [{ id: 'a', kind: 'text', heading: '', text: 'Hello [there](https://fjordanglers.com/blog).' }] },
}

async function signUp(email: string, list: 'news' | 'season_one_crew', confirmed = true) {
  const { error } = await db.from('newsletter_signups').insert({
    email, list, consent_text: 'test', source_path: '/2027', token_hash: randomBytes(32).toString('hex'), token_expires_at: new Date().toISOString(),
    confirmed_at: confirmed ? new Date().toISOString() : null,
  })
  if (error != null) throw new Error(error.message)
}
const contact = (email: string, unsubscribed: boolean, ...segments: string[]) => resend.contacts.set(email, { id: randomUUID(), unsubscribed, segments: new Set(segments) })
const listsOf = async (email: string) => (await db.from('newsletter_signups').select('list').eq('email', email)).data!.length
const rowOf = async (id: string) => (await store.getNewsletter(id))!
const mine = (emails: string[]) => emails.filter(email => email.includes(RUN)).sort()

async function draft(over: Partial<NewsletterDraft> = {}) {
  const id = await store.createNewsletter({ ...DRAFT, ...over }, STAFF)
  made.push(id)
  return id
}
const ask = async (body: object, secret = SECRET) => {
  const res = await panelRoute(new Request('http://localhost/api/panel-newsletter', { method: 'POST', headers: { authorization: `Bearer ${secret}` }, body: JSON.stringify({ actorId: STAFF, ...body }) }))
  return { status: res.status, body: await res.json() }
}
async function testedDraft() {
  const id = await draft()
  expect((await ask({ op: 'test', id })).body).toMatchObject({ ok: true })
  calls = []
  return id
}
const cron = async (secret = CRON) => {
  const res = await cronRoute(new (await import('next/server')).NextRequest('http://localhost/api/cron/newsletter', { headers: { authorization: `Bearer ${secret}` } }))
  return { status: res.status, body: await res.json() }
}
const campaignCalls = () => calls.filter(call => call === 'POST /broadcasts').length

beforeEach(async () => {
  resend = createFakeResend()
  calls = []
  trouble = () => null
  dbEnv.PANEL_SITE_SECRET = SECRET
  env.CRON_SECRET = CRON
  env.RESEND_NEWSLETTER_SEGMENT_ID = SEGMENT
  vi.stubEnv('RESEND_DEV_FAKE', '')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith('https://api.resend.com')) return realFetch(input, init)
    const [method, path] = [init?.method ?? 'GET', url.slice('https://api.resend.com'.length)]
    calls.push(`${method} ${path}`)
    const wrong = trouble(`${method} ${path}`)
    if (wrong === 'lost') throw new TypeError('fetch failed')
    if (wrong != null) return wrong
    const { status, json } = resend.answer(method, path, init?.body == null ? undefined : JSON.parse(String(init.body)))
    return Response.json(json, { status })
  }))
  await signUp(at('anna'), 'news')
  await signUp(at('anna'), 'season_one_crew')
  await signUp(at('bo'), 'season_one_crew')
  await signUp(at('unconfirmed'), 'news', false)
})
afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await db.from('newsletter_signups').delete().like('email', `%${RUN}@example.com`)
})
afterAll(() => {
  // A sent newsletter cannot be removed, so the test rows go with the guard out of the way.
  const ids = made.map(id => `'${id}'`).join(',')
  const out = localPsql(`begin; set local session_replication_role = replica; delete from public.newsletters where id in (${ids}); delete from public.audit_log where record_id in (${ids}); commit;`)
  expect(out.err).toBe('')
})

describe('who gets it', () => {
  it('confirmed addresses of both lists, once each; an unconfirmed one is not a recipient', async () => {
    expect(mine(await newsletterRecipients())).toEqual([at('anna'), at('bo')])
    const id = await testedDraft()
    expect((await ask({ op: 'send', id })).body).toEqual({ ok: true })
    expect(resend.campaigns).toHaveLength(1)
    expect(mine(resend.campaigns[0].to)).toEqual([at('anna'), at('bo')])
    expect(resend.contacts.has(at('unconfirmed'))).toBe(false)
    // The number in the panel is the number that was sent to.
    const row = await rowOf(id)
    expect(row).toMatchObject({ status: 'sent', recipientCount: resend.campaigns[0].to.length, sentBy: STAFF })
  })

  it('someone in the segment who is not on our list is taken out of it', async () => {
    contact(at('stranger'), false, SEGMENT)
    await ask({ op: 'send', id: await testedDraft() })
    expect(resend.contacts.get(at('stranger'))!.segments.has(SEGMENT)).toBe(false)
    expect(mine(resend.campaigns[0].to)).toEqual([at('anna'), at('bo')])
  })

  it('the Christmas segments are never asked who is in them', async () => {
    contact(at('christmas'), false, CHRISTMAS)
    await ask({ op: 'send', id: await testedDraft() })
    expect(resend.campaigns[0].to).not.toContain(at('christmas'))
    expect(calls.filter(call => call.includes(CHRISTMAS) || (call.startsWith('GET /segments') && !call.includes(SEGMENT)))).toEqual([])
  })

  it('a list longer than one page of Resend is read to the end', async () => {
    for (let i = 0; i < 230; i++) contact(`old-${i}-${RUN}@example.com`, false, SEGMENT)
    await ask({ op: 'send', id: await testedDraft() })
    expect(mine(resend.campaigns[0].to)).toEqual([at('anna'), at('bo')])
  })
})

describe('unsubscribing', () => {
  it('unsubscribed and in the segment: gone from our list, out of the segment, not written to', async () => {
    contact(at('anna'), true, SEGMENT)
    expect((await ask({ op: 'send', id: await testedDraft() })).body).toEqual({ ok: true })
    expect(await listsOf(at('anna'))).toBe(0)
    expect(resend.contacts.get(at('anna'))).toMatchObject({ unsubscribed: true })
    expect(resend.contacts.get(at('anna'))!.segments.has(SEGMENT)).toBe(false)
    expect(mine(resend.campaigns[0].to)).toEqual([at('bo')])
  })

  it('RED: unsubscribed outside the segment, and nothing says whether before or after the consent: not written to, the sign-up stays', async () => {
    contact(at('bo'), true, CHRISTMAS)
    const id = await testedDraft()
    expect((await ask({ op: 'send', id })).body).toEqual({ ok: true })
    expect(mine(resend.campaigns[0].to)).toEqual([at('anna')])
    expect(resend.contacts.get(at('bo'))).toMatchObject({ unsubscribed: true })
    expect(await listsOf(at('bo'))).toBe(1)
    expect((await rowOf(id)).recipientCount).toBe(resend.campaigns[0].to.length)
  })
})

describe('the last click wins', () => {
  const link = (name: string) => requestSignup({ email: at(name), list: 'news', consentText: 'test', sourcePath: '/2027' })
  /** The button on the page behind the link in the mail, with all that the site does afterwards. */
  const press = async (token: string) => {
    await confirmNewsletterSignup(token)
    for (const work of afterAnswer.splice(0)) await work()
  }
  /** "Unsubscribe" in any mail from Resend: one switch on the contact. */
  const unsubscribe = (name: string) => {
    const known = resend.contacts.get(at(name))
    if (known != null) known.unsubscribed = true
    else contact(at(name), true, CHRISTMAS)
  }
  const goesTo = async () => {
    expect((await ask({ op: 'send', id: await testedDraft() })).body).toEqual({ ok: true })
    return mine(resend.campaigns.at(-1)!.to)
  }

  it.each([['no one Resend knew', false], ['a reader of the Christmas mail', true]])('RED: %s confirmed, then unsubscribed, before the first newsletter: not written to, and off our list', async (_who, known) => {
    if (known) contact(at('eve'), false, CHRISTMAS)
    await press(await link('eve'))
    unsubscribe('eve')
    expect(await goesTo()).toEqual([at('anna'), at('bo')])
    expect(await listsOf(at('eve'))).toBe(0)
  })

  it('unsubscribed from the Christmas mail, then confirmed: written to, also when the newsletter was left before', async () => {
    contact(at('eve'), true, CHRISTMAS)
    await press(await link('eve'))
    expect(await goesTo()).toEqual([at('anna'), at('bo'), at('eve')])
    expect(resend.contacts.get(at('eve'))!.segments.has(CHRISTMAS)).toBe(true)
    unsubscribe('eve')
    expect(await goesTo()).toEqual([at('anna'), at('bo')])
    await press(await link('eve'))
    expect(await goesTo()).toEqual([at('anna'), at('bo'), at('eve')])
  })

  it('unsubscribed and signed up again before anything read the unsubscribe: asked to confirm again, then written to', async () => {
    await press(await link('eve'))
    unsubscribe('eve')
    await askAgainIfOptedOut(at('eve'), 'news')
    const again = await link('eve')
    expect(mine(await newsletterRecipients())).not.toContain(at('eve'))
    await press(again)
    expect(await goesTo()).toEqual([at('anna'), at('bo'), at('eve')])
  })

  it('RED: asking again while still subscribed, or while Resend is silent, takes no consent away', async () => {
    await press(await link('eve'))
    await askAgainIfOptedOut(at('eve'), 'news')
    unsubscribe('eve')
    trouble = () => 'lost'
    await askAgainIfOptedOut(at('eve'), 'news')
    expect(mine(await newsletterRecipients())).toContain(at('eve'))
  })

  it('RED: the used link pressed once more after unsubscribing is not a new consent', async () => {
    const used = await link('eve')
    await press(used)
    unsubscribe('eve')
    await press(used)
    expect(resend.contacts.get(at('eve'))).toMatchObject({ unsubscribed: true })
    expect(await goesTo()).toEqual([at('anna'), at('bo')])
  })

  it.each([['silent', 'lost' as const], ['refusing', new Response('{}', { status: 403 })]])('RED: Resend is %s during the confirmation: confirmed with us all the same; with an old opt-out not written to until they confirm again', async (_how, answer) => {
    contact(at('eve'), true, CHRISTMAS)
    trouble = () => answer
    await press(await link('eve'))
    trouble = () => null
    expect(mine(await newsletterRecipients())).toContain(at('eve'))
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain('not passed on to Resend')
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('@example.com')
    expect(await goesTo()).toEqual([at('anna'), at('bo')])
    await askAgainIfOptedOut(at('eve'), 'news')
    await press(await link('eve'))
    expect(await goesTo()).toEqual([at('anna'), at('bo'), at('eve')])
  })

  it('Resend silent during the confirmation of someone who never opted out: they get the newsletter', async () => {
    trouble = () => 'lost'
    await press(await link('eve'))
    trouble = () => null
    expect(await goesTo()).toEqual([at('anna'), at('bo'), at('eve')])
  })
})

describe('one newsletter is one campaign', () => {
  it('two people press Send at the same moment: one campaign, the other is told', async () => {
    const id = await testedDraft()
    const results = await Promise.all([ask({ op: 'send', id }), ask({ op: 'send', id })])
    expect(results.map(r => r.body.ok).sort()).toEqual([false, true])
    expect(campaignCalls()).toBe(1)
  })

  it('what goes out is exactly what was tested', async () => {
    const id = await testedDraft()
    const [test] = resend.emails
    await ask({ op: 'send', id })
    const { body } = resend.campaigns[0]
    expect(test).toMatchObject({ from: 'Tymon from FjordAnglers <tymon@news.fjordanglers.com>', reply_to: 'trips@fjordanglers.com', to: 'staff@seed.test', subject: '[Test] May in Iceland' })
    expect(body).toMatchObject({ segment_id: SEGMENT, from: test.from, reply_to: test.reply_to, subject: 'May in Iceland', send: true })
    expect(body.html).toContain('{{{RESEND_UNSUBSCRIBE_URL}}}')
    expect(test.html).not.toContain('{{{')
    expect(test.html).toBe(String(body.html).replaceAll('{{{RESEND_UNSUBSCRIBE_URL}}}', `${SITE_URL}/legal/privacy-policy#newsletter`))
  })

  it.each([
    ['no answer', 'lost' as const], ['a 500', new Response('{}', { status: 500 })], ['a 200 we cannot read', Response.json({ nothing: true })],
  ])('RED: %s from Resend → failed, asked once, never again', async (_name, answer) => {
    const id = await testedDraft()
    trouble = request => (request === 'POST /broadcasts' ? answer : null)
    expect((await ask({ op: 'send', id })).body).toMatchObject({ ok: false, message: expect.stringContaining('may have gone out') })
    expect(await rowOf(id)).toMatchObject({ status: 'failed', failure: expect.stringContaining('may have gone out') })
    trouble = () => null
    expect((await ask({ op: 'send', id })).body.ok).toBe(false)
    await cron()
    expect(await store.reopenNewsletter(id, 'failed', STAFF).catch(() => null)).toBeNull()
    expect(campaignCalls()).toBe(1)
  })

  it('a plain no from Resend says that nothing went out', async () => {
    const id = await testedDraft()
    trouble = request => (request === 'POST /broadcasts' ? Response.json({ name: 'validation_error' }, { status: 422 }) : null)
    expect((await ask({ op: 'send', id })).body).toMatchObject({ ok: false, message: expect.stringContaining('Nothing was sent') })
    expect(campaignCalls()).toBe(1)
  })
})

describe('the list cannot be copied', () => {
  it('RED: Resend breaks in the middle: no mail, a clear message, the draft is open again', async () => {
    const id = await testedDraft()
    let created = 0
    trouble = request => (request === 'POST /contacts' && ++created > 1 ? new Response('{}', { status: 422 }) : null)
    expect((await ask({ op: 'send', id })).body).toEqual({ ok: false, message: 'Nothing was sent: the list of people could not be copied to Resend completely. Try again in a few minutes.' })
    expect(created).toBeGreaterThan(1)
    expect(campaignCalls()).toBe(0)
    expect(await rowOf(id)).toMatchObject({ status: 'draft', campaignRequestedAt: null, sentBy: null })
    trouble = () => null
    expect((await ask({ op: 'send', id })).body).toEqual({ ok: true })
  })

  it('RED: Resend says yes to everyone but one is missing when read back: nothing is sent', async () => {
    const id = await testedDraft()
    trouble = request => (request === 'POST /contacts' ? Response.json({ id: 'x' }, { status: 201 }) : null)
    expect((await ask({ op: 'send', id })).body).toMatchObject({ ok: false, message: expect.stringContaining('Nothing was sent') })
    expect(campaignCalls()).toBe(0)
  })

  it('a busy Resend is asked again', async () => {
    const id = await testedDraft()
    let busy = 2
    trouble = request => (request.startsWith('GET /segments') && busy-- > 0 ? new Response('{}', { status: 429, headers: { 'retry-after': '0' } }) : null)
    expect((await ask({ op: 'send', id })).body).toEqual({ ok: true })
  })
})

describe('only what was tested', () => {
  it('RED: never tested, or changed after the test: neither sent nor scheduled', async () => {
    const [fresh, changed] = [await draft(), await testedDraft()]
    const row = await rowOf(changed)
    expect(await store.saveNewsletter(changed, row.updatedAt, { ...DRAFT, inboxText: 'Changed' }, STAFF)).not.toBeNull()
    const later = new Date(Date.now() + 3_600_000).toISOString()
    for (const id of [fresh, changed]) {
      expect((await ask({ op: 'send', id })).body).toMatchObject({ ok: false, message: expect.stringContaining('not sent as a test') })
      expect((await ask({ op: 'schedule', id, at: later })).body).toMatchObject({ ok: false, message: expect.stringContaining('not sent as a test') })
      expect((await rowOf(id)).status).toBe('draft')
    }
    expect(campaignCalls()).toBe(0)
  })

  it('RED: a draft with something missing is not even tested', async () => {
    const id = await draft({ content: { hero: EMPTY_HERO, blocks: [{ id: 'b', kind: 'button', text: 'Go', link: 'javascript:alert(1)' }] } })
    expect((await ask({ op: 'test', id })).body).toMatchObject({ ok: false })
    expect(resend.emails).toEqual([])
  })
})

describe('the schedule', () => {
  /** Does something as if it were `minutes` ago, so the cron runs at the real time and touches no other test's rows. */
  async function ago<T>(minutes: number, act: () => Promise<T>): Promise<T> {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - minutes * 60_000 })
    try { return await act() } finally { vi.useRealTimers() }
  }
  const scheduled = async (id: string, minutesFromThen = 60) =>
    expect((await ask({ op: 'schedule', id, at: new Date(Date.now() + minutesFromThen * 60_000).toISOString() })).body).toEqual({ ok: true })

  it('goes out when its time comes, after a fresh copy of the list; before that, and when cancelled, it does not', async () => {
    const [due, notYet, cancelled] = [await testedDraft(), await testedDraft(), await testedDraft()]
    await scheduled(notYet)
    await ago(120, async () => { await scheduled(due); await scheduled(cancelled) })
    await store.cancelSchedule(cancelled, STAFF)
    await signUp(at('late'), 'news') // confirmed after it was scheduled
    await Promise.all([cron(), cron()])
    expect(campaignCalls()).toBe(1)
    expect(mine(resend.campaigns[0].to)).toEqual([at('anna'), at('bo'), at('late')])
    expect([(await rowOf(due)).status, (await rowOf(notYet)).status, (await rowOf(cancelled)).status]).toEqual(['sent', 'scheduled', 'draft'])
  })

  it('a list that cannot be copied: failed with the reason, nothing sent, and it can be opened again', async () => {
    const id = await testedDraft()
    await ago(120, () => scheduled(id))
    trouble = request => (request.startsWith('GET /segments') ? new Response('{}', { status: 403 }) : null)
    expect(await cron()).toMatchObject({ status: 500, body: { sent: 0, failed: 1 } })
    expect(await rowOf(id)).toMatchObject({ status: 'failed', failure: expect.stringContaining('Nothing was sent') })
    expect(campaignCalls()).toBe(0)
    expect(await store.reopenNewsletter(id, 'failed', STAFF)).not.toBeNull()
  })

  it('a time that has passed is refused', async () => {
    const id = await testedDraft()
    expect((await ask({ op: 'schedule', id, at: new Date(Date.now() - 60_000).toISOString() })).body).toMatchObject({ ok: false })
  })

  it('one that was interrupted while being sent is closed, not sent again; one being sent now is left alone', async () => {
    const [before, after, now] = [await testedDraft(), await testedDraft(), await testedDraft()]
    const claim = async (id: string) => store.claimDraft(id, (await rowOf(id)).updatedAt, STAFF)
    await ago(16, async () => { await claim(before); await claim(after); await store.markCampaignRequested(after) })
    await claim(now)
    await cron()
    expect(await rowOf(before)).toMatchObject({ status: 'failed', failure: expect.stringContaining('Nothing was sent') })
    expect(await rowOf(after)).toMatchObject({ status: 'failed', failure: expect.stringContaining('may have gone out') })
    expect((await rowOf(now)).status).toBe('sending')
    expect(campaignCalls()).toBe(0)
  })

  it('RED: the cron without its secret → 401', async () => {
    expect((await cron('wrong')).status).toBe(401)
    env.CRON_SECRET = undefined
    expect((await cron('undefined')).status).toBe(401)
  })
})

describe('who may ask the site', () => {
  it('RED: no secret, a wrong one, or none configured → 401 for every request', async () => {
    const id = await testedDraft()
    expect((await ask({ op: 'send', id }, 'wrong-secret-wrong-secret-wrong-secret')).status).toBe(401)
    dbEnv.PANEL_SITE_SECRET = undefined
    expect((await ask({ op: 'send', id }, 'undefined')).status).toBe(401)
    expect(calls).toEqual([])
  })

  it('RED: with the secret, but in the name of a guide, a client or nobody → 403 for every request, and nothing happens', async () => {
    const id = await testedDraft()
    const guide = await createRoleTestUser('guide')
    const { data: { users } } = await db.auth.admin.listUsers({ perPage: 200 })
    try {
      for (const actorId of [guide.id, users.find(u => u.email === 'angler@seed.test')!.id, randomUUID()]) {
        for (const op of [
          { op: 'preview', id, draft: DRAFT }, { op: 'image', path: `upload/${randomUUID()}.jpg`, use: 'mail' }, { op: 'post', slug: 'x' },
          { op: 'test', id }, { op: 'schedule', id, at: new Date(Date.now() + 3_600_000).toISOString() }, { op: 'send', id },
        ]) expect((await ask({ ...op, actorId })).status, op.op).toBe(403)
      }
    } finally { await guide.remove() }
    expect(calls).toEqual([])
    expect((await rowOf(id)).status).toBe('draft')
  })

  it('RED: a request with anything extra in it, such as an address, is refused', async () => {
    const id = await testedDraft()
    expect((await ask({ op: 'test', id, to: 'someone@example.com' })).status).toBe(400)
    expect(calls).toEqual([])
  })
})

it('RESEND_DEV_FAKE=1: test, list copy and campaign all stay on this machine, and no address is logged', async () => {
  vi.stubEnv('RESEND_DEV_FAKE', '1')
  const id = await draft()
  expect((await ask({ op: 'test', id })).body).toMatchObject({ ok: true })
  expect((await ask({ op: 'send', id })).body).toEqual({ ok: true })
  expect(calls).toEqual([])
  expect(mine(fakeResend().campaigns.at(-1)!.to)).toEqual([at('anna'), at('bo')])
  const logged = JSON.stringify([...vi.mocked(console.info).mock.calls, ...vi.mocked(console.error).mock.calls])
  expect(logged).toContain('newsletter')
  expect(logged).not.toContain('@example.com')
  expect(logged).not.toContain('@seed.test')
})
