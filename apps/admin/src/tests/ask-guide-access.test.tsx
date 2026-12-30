/**
 * "Ask guide" on the inquiry card (FA-A.27): who may call it, and what one call leaves behind, against the
 * real local Auth and database. The fakes are Next's request scope and the site (which holds the push keys):
 * no push goes to any phone.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestGuide } from '@fa/db/testing/guide-facts'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import { generateGuideRequestToken } from '@fa/core/guide-requests/token'
import { pushJobOf } from '@fa/core/guide-requests/send'
import { readGuideRequestChoices } from '@fa/core/guide-requests/choices'

const jar = vi.hoisted(() => new Map<string, string>())
const later = vi.hoisted(() => [] as (() => unknown)[])
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// after(): kept here and run by the test once the action has answered, as the platform does.
vi.mock('next/server', async importOriginal => ({
  ...await importOriginal<typeof import('next/server')>(),
  after: (task: () => unknown) => { later.push(task) },
}))

import { env } from '@fa/db/env'
import { signIn } from '@/actions/auth'
import { askGuide, guideCalendar } from '@/actions/guide-requests'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const PHONE = '+64211234567'
const db = createServiceClient()

let guideAccount: RoleTestUser
let josh: Awaited<ReturnType<typeof createTestGuide>>
let mia: Awaited<ReturnType<typeof createTestGuide>>
let cleanUp: (() => Promise<void>)[] = []
const fetched = vi.fn<(url: string, init?: RequestInit) => Response | Promise<Response>>()
const realFetch = globalThis.fetch

beforeAll(async () => {
  guideAccount = await createRoleTestUser('guide')
  josh = await createTestGuide('Josh FA-A.27 nothing')
  mia = await createTestGuide('Mia FA-A.27 whatsapp')
  const { error } = await db.from('guide_contacts').insert({ guide_id: mia.id, phone_e164: PHONE })
  if (error != null) throw new Error(error.message)
})
afterAll(async () => {
  await db.from('guide_contacts').delete().eq('guide_id', mia.id)
  await guideAccount.remove(); await josh.remove(); await mia.remove()
})
beforeEach(() => {
  jar.clear()
  later.length = 0
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = 'test-secret-for-the-ask-guide-action-01'
  env.PUBLIC_SITE_URL = 'http://localhost:9'
  fetched.mockImplementation(() => Response.json({ status: 'no_subscriptions' }))
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    return url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL!) ? realFetch(input, init) : Promise.resolve().then(() => fetched(url, init))
  })
})
afterEach(async () => {
  vi.unstubAllGlobals()
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
async function make(dates = ['2027-02-10']): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { status: 'qualifying', party_size: 2, trip_country: 'Iceland', requested_dates: dates } }])
  cleanUp.push(remove)
  return ids[0]
}
async function stateOf(id: string) {
  const { data: row } = await db.from('inquiries').select('status, requested_dates').eq('id', id).single()
  const { data: requests } = await db.from('guide_requests').select('guide_id, channel, created_by, note, withdrawn_at').eq('inquiry_id', id)
  const { data: events } = await db.from('inquiry_events').select('type, actor_kind, actor_id, channel, payload, to_status')
    .eq('inquiry_id', id).neq('type', 'inquiry.created').order('created_at').order('id')
  return { row, requests, events: events ?? [] }
}
const ask = (inquiryId: string, over: Record<string, unknown> = {}) =>
  askGuide({ inquiryId, guideId: josh.id, dates: ['2027-02-10'], note: '', via: 'app', ...over })
const runLater = async () => { for (const task of later.splice(0)) await task() }

describe('RED: nobody but the team asks a guide', () => {
  it('refused without a session, to a guide and to an angler, before anything is written or sent', async () => {
    const id = await make()
    const before = await stateOf(id)
    await expect(ask(id, { dates: ['2027-03-01'] })).rejects.toThrow('Not authenticated')
    for (const account of [guideAccount, ANGLER]) {
      await signInAs(account)
      await expect(ask(id, { dates: ['2027-03-01'] })).rejects.toThrow('staff role required')
    }
    expect(await stateOf(id)).toEqual(before)
    expect(before.requests).toEqual([])
    expect(fetched).not.toHaveBeenCalled()
    expect(later).toEqual([])
  })

  it('an input that is not valid is refused, nothing written', async () => {
    const id = await make()
    await signInAs(STAFF)
    const before = await stateOf(id)
    for (const bad of [{ guideId: 'x' }, { dates: ['2027-02-30'] }, { note: 'x'.repeat(501) }, { via: 'sms' }, { amount: 1 }]) {
      expect(await ask(id, bad)).toEqual({ ok: false, message: 'Not sent: this request is not valid.' })
    }
    expect(await stateOf(id)).toEqual(before)
  })
})

describe('the calendar of the chosen guide (FA-A.46)', () => {
  const block = (guideId: string, days: [string, string][]) =>
    db.from('guide_unavailable_dates').insert(days.map(([date, source]) => ({ guide_id: guideId, date, source }))).throwOnError()
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

  it('RED: not without a session, not for a guide, not for an angler', async () => {
    await expect(guideCalendar(josh.id)).rejects.toThrow('Not authenticated')
    for (const account of [guideAccount, ANGLER]) {
      await signInAs(account)
      await expect(guideCalendar(josh.id)).rejects.toThrow('staff role required')
    }
  })

  it('the busy days of this guide alone, each with where it comes from; nothing from the past', async () => {
    const guide = await createTestGuide('Kari FA-A.46 busy')
    const other = await createTestGuide('Ola FA-A.46 busy')
    cleanUp.push(guide.remove, other.remove)
    await block(guide.id, [[day(-3), 'manual'], [day(5), 'manual'], [day(6), 'calendar'], [day(7), 'calendar'], [day(7), 'manual']])
    await block(other.id, [[day(8), 'manual']])
    await signInAs(STAFF)
    expect(await guideCalendar(guide.id)).toEqual({
      today: day(0), sync: 'none', readOn: null,
      busy: [
        { date: day(5), byGuide: true, inCalendar: false },
        { date: day(6), byGuide: false, inCalendar: true },
        { date: day(7), byGuide: true, inCalendar: true },
      ],
    })
  })

  it('a connected calendar: read, no longer read, and never read yet', async () => {
    const guide = await createTestGuide('Kari FA-A.46 connected')
    cleanUp.push(guide.remove)
    const connect = (over: Record<string, unknown>) => db.from('guide_calendar_connections').upsert({
      guide_id: guide.id, provider: 'apple_ics', link_ciphertext: 'v1:test:test:test', link_host: 'calendar.example', status: 'ok', last_error: null, last_synced_at: '2026-12-01T10:00:00Z', ...over,
    }).throwOnError()
    await signInAs(STAFF)
    await connect({})
    expect(await guideCalendar(guide.id)).toMatchObject({ sync: 'ok', readOn: '2026-12-01', busy: [] })
    await connect({ status: 'error', last_error: 'timeout' })
    expect(await guideCalendar(guide.id)).toMatchObject({ sync: 'stale', readOn: '2026-12-01' })
    await connect({ last_synced_at: null })
    expect(await guideCalendar(guide.id)).toMatchObject({ sync: 'none', readOn: null })
  })

  it('nothing connected and nothing blocked is said as it is; an id that is none gives null', async () => {
    await signInAs(STAFF)
    expect(await guideCalendar(josh.id)).toEqual({ today: day(0), sync: 'none', readOn: null, busy: [] })
    expect(await guideCalendar('x')).toBeNull()
  })
})

describe('staff ask a guide from the card', () => {
  it('a guide without a number and without the app: request on channel app, the link back, phase Waiting guide', async () => {
    const id = await make()
    await signInAs(STAFF)
    const answer = await ask(id)
    expect(answer).toMatchObject({ ok: true, channel: 'app', waUrl: null, warning: null })
    if (!answer.ok) throw new Error('not sent')
    expect(answer.link).toMatch(/^http:\/\/localhost:9\/r\/[A-Za-z0-9_-]{43}$/)

    const { row, requests, events } = await stateOf(id)
    expect(row?.status).toBe('waiting_guide')
    expect(requests).toEqual([{ guide_id: josh.id, channel: 'app', created_by: STAFF.id, note: null, withdrawn_at: null }])
    expect(events.map(e => [e.type, e.actor_kind, e.actor_id])).toEqual([
      ['guide.request_sent', 'admin', STAFF.id],
      ['status.changed', 'system', null],
    ])
    expect(events[0].channel).toBe('app')
    expect(events[1].to_status).toBe('waiting_guide')
    // The token is nowhere in the log.
    expect(JSON.stringify(events)).not.toContain(answer.link.split('/r/')[1])

    // The push, after the answer, goes through the site with the request's own link.
    expect(fetched).not.toHaveBeenCalled()
    await runLater()
    expect(fetched).toHaveBeenCalledTimes(1)
    const [url, init] = fetched.mock.calls[0]
    expect(url).toBe('http://localhost:9/api/guide-request-push')
    expect(JSON.parse(String(init?.body))).toEqual({ inquiryId: id, requestId: expect.any(String), actorId: STAFF.id, path: new URL(answer.link).pathname })
  })

  it('changed dates are saved to the inquiry with one "Trip details changed" event, before the request', async () => {
    const id = await make(['2027-02-10'])
    await signInAs(STAFF)
    expect(await ask(id, { dates: ['2027-02-12', '2027-02-11', '2027-02-12'] })).toMatchObject({ ok: true })
    const { row, events } = await stateOf(id)
    expect(row?.requested_dates).toEqual(['2027-02-11', '2027-02-12'])
    expect(events.map(e => e.type)).toEqual(['inquiry.brief_updated', 'guide.request_sent', 'status.changed'])
    expect(events[0]).toMatchObject({ actor_kind: 'admin', actor_id: STAFF.id, payload: { fields: ['requested_dates'] } })
  })

  it('the same dates: no "Trip details changed"', async () => {
    const id = await make(['2027-02-10'])
    await signInAs(STAFF)
    await ask(id)
    expect((await stateOf(id)).events.filter(e => e.type === 'inquiry.brief_updated')).toEqual([])
  })

  it('WhatsApp for a guide with a number: the wa.me link carries the note, which is stored nowhere', async () => {
    const id = await make()
    await signInAs(STAFF)
    const note = 'Can you take them on the Blanda? <b>not html</b>'
    const answer = await ask(id, { guideId: mia.id, via: 'whatsapp', note })
    expect(answer).toMatchObject({ ok: true, channel: 'whatsapp' })
    if (!answer.ok || answer.waUrl == null) throw new Error('no WhatsApp link')
    expect(answer.waUrl.startsWith(`https://wa.me/${PHONE.slice(1)}?text=`)).toBe(true)
    const text = decodeURIComponent(answer.waUrl.split('?text=')[1])
    expect(text).toContain(answer.link)
    expect(text).toContain(note)
    const { requests, events } = await stateOf(id)
    expect(requests?.[0]).toMatchObject({ channel: 'whatsapp', note: null })
    expect(JSON.stringify(events)).not.toContain('Blanda')
  })

  it('"app" picked for a guide with a number: channel app, no WhatsApp link, the note is dropped', async () => {
    const id = await make()
    await signInAs(STAFF)
    expect(await ask(id, { guideId: mia.id, via: 'app', note: 'only for WhatsApp' })).toMatchObject({ ok: true, channel: 'app', waUrl: null })
  })

  it('a new request withdraws the earlier open one', async () => {
    const id = await make()
    await signInAs(STAFF)
    await ask(id)
    await ask(id, { guideId: mia.id })
    const { requests } = await stateOf(id)
    expect(requests?.map(r => [r.guide_id, r.withdrawn_at != null])).toEqual(expect.arrayContaining([[josh.id, true], [mia.id, false]]))
  })

  it('RED: the push fails — the send still answers with the link, the request and its event stay', async () => {
    const id = await make()
    await signInAs(STAFF)
    fetched.mockImplementation(() => { throw new TypeError('fetch failed') })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const answer = await ask(id)
    await runLater()
    expect(answer).toMatchObject({ ok: true, channel: 'app', link: expect.stringMatching(/\/r\//) })
    expect(fetched).toHaveBeenCalledTimes(1)
    const { requests, events, row } = await stateOf(id)
    expect(requests).toHaveLength(1)
    expect(events.map(e => e.type)).toEqual(['guide.request_sent', 'status.changed'])
    expect(row?.status).toBe('waiting_guide')
    expect(errors.mock.calls.flat().join(' ')).toContain('the push did not go out (TypeError); the request itself was sent')
    expect(errors.mock.calls.flat().join(' ')).not.toContain(answer.ok ? new URL(answer.link).pathname : '/r/')
    errors.mockRestore()
  })
})

describe('the picker', () => {
  // The order of the guides has its own tests (packages/core/src/guide-requests/choices.test.ts).
  it('every guide, who has WhatsApp, and the dates', async () => {
    const choices = await readGuideRequestChoices(db, await make(['2027-02-11', '2027-02-10']))
    if (choices == null) throw new Error('no choices')
    expect(choices.guides.find(g => g.id === mia.id)).toMatchObject({ name: mia.name, hasWhatsApp: true })
    expect(choices.guides.find(g => g.id === josh.id)).toMatchObject({ name: josh.name, hasWhatsApp: false })
    expect(choices.dates).toEqual(['2027-02-10', '2027-02-11'])
  })
})

describe('the site trusts a push link only for its own request (pushJobOf)', () => {
  it('RED: another token, another inquiry or a withdrawn request gives no job', async () => {
    const id = await make()
    const other = await make()
    await signInAs(STAFF)
    const answer = await ask(id)
    if (!answer.ok) throw new Error('not sent')
    const { data: request } = await db.from('guide_requests').select('id').eq('inquiry_id', id).single()
    const path = new URL(answer.link).pathname
    expect(await pushJobOf(db, { inquiryId: id, requestId: request!.id, path })).toMatchObject({ guideId: josh.id, path, title: 'New request · Iceland, 10 Feb' })
    expect(await pushJobOf(db, { inquiryId: id, requestId: request!.id, path: `/r/${generateGuideRequestToken().token}` })).toBeNull()
    expect(await pushJobOf(db, { inquiryId: other, requestId: request!.id, path })).toBeNull()
    expect(await pushJobOf(db, { inquiryId: id, requestId: request!.id, path: 'https://evil.test/r/x' })).toBeNull()
    await ask(id, { guideId: mia.id })
    expect(await pushJobOf(db, { inquiryId: id, requestId: request!.id, path })).toBeNull()
  })
})
