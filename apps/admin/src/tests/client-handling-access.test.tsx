/**
 * Handling a client on the card (FA-A.38): changing dates, problems on trips, deleting. Against the real
 * local Auth and database; the fakes are Next's request scope and the site, which holds the Stripe key.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => ({ push: vi.fn() }) }))

import { env } from '@fa/db/env'
import { addDays } from '@fa/core/inquiries/care'
import { changeTripDates, confirmTripDates } from '@fa/core/inquiries/care-write'
import { warsawToday } from '@fa/core/inquiries/dates'
import { readTripIncidents } from '@fa/core/inquiries/incidents'
import { addTestDevices, showToGuide } from '@fa/core/testing/guide-offer'
import { signIn } from '@/actions/auth'
import { changeDates, notifyGuideOfDates } from '@/actions/care'
import { removeInquiry } from '@/actions/delete-inquiry'
import { addProblem, resolveProblem } from '@/actions/incidents'
import { DeleteInquiry } from '@/components/inquiries/delete-inquiry'
import { Problems } from '@/components/inquiries/problems'
import { eventText } from '@/lib/inquiry-history'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const OWNER = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }
const TODAY = warsawToday()
const FROM = { start: addDays(TODAY, 30), end: addDays(TODAY, 33) }
const TO = { start: addDays(TODAY, 60), end: addDays(TODAY, 64) }

const db = createServiceClient()
const site = vi.fn<(path: string, body: unknown) => Response>()
const realFetch = globalThis.fetch
let guide: RoleTestUser
let cleanUp: (() => Promise<void>)[] = []
beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => { await guide.remove() })
beforeEach(() => {
  jar.clear()
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = 'test-secret-for-the-delete-action-0001'
  env.PUBLIC_SITE_URL = 'http://localhost:9'
  site.mockImplementation(() => Response.json({ ok: true }))
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL!)) return realFetch(input, init)
    return Promise.resolve().then(() => site(new URL(url).pathname, JSON.parse(String(init?.body ?? '{}'))))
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
async function make(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { angler_name: 'Jo Example', ...row } }])
  cleanUp.push(remove)
  return ids[0]
}
async function trip(): Promise<string> {
  const id = await make(PAID)
  await confirmTripDates(db, id, { ...FROM, actor: { kind: 'admin', id: OWNER.id } })
  return id
}
const typesOf = async (id: string) => ((await db.from('inquiry_events').select('type').eq('inquiry_id', id).order('type')).data ?? []).map(e => e.type)
const exists = async (id: string) => (await db.from('inquiries').select('id').eq('id', id)).data?.length === 1

const calls: [string, (id: string) => Promise<unknown>][] = [
  ['changeDates', id => changeDates({ inquiryId: id, from: FROM, to: TO })],
  ['notifyGuideOfDates', id => notifyGuideOfDates({ inquiryId: id })],
  ['addProblem', id => addProblem({ inquiryId: id, what: 'The boat broke' })],
  ['resolveProblem', id => resolveProblem({ inquiryId: id, incidentId: id, outcome: 'Fixed' })],
  ['removeInquiry', id => removeInquiry({ inquiryId: id, name: 'Jo Example' })],
]

describe('RED: who may not', () => {
  it.each(calls)('%s: no session, a guide and an angler are refused, and nothing changes', async (_name, run) => {
    const id = await trip()
    await expect(run(id)).rejects.toThrow('Not authenticated')
    for (const account of [guide, ANGLER]) {
      await signInAs(account)
      await expect(run(id)).rejects.toThrow()
    }
    expect(await typesOf(id)).toEqual(['trip.dates_confirmed'])
    expect(site).not.toHaveBeenCalled()
  })

  it('staff (Krzychu) cannot delete: the inquiry, its link and its messages stay', async () => {
    const id = await make({ deposit_payment_link_id: 'plink_staff1' })
    await signInAs(STAFF)
    await expect(removeInquiry({ inquiryId: id, name: 'Jo Example' })).rejects.toThrow()
    expect(await exists(id)).toBe(true)
    expect(site).not.toHaveBeenCalled()
  })
})

describe('changing confirmed dates', () => {
  it('staff changes them once; the second person who saw the old ones is told', async () => {
    const id = await trip()
    await signInAs(STAFF)
    expect(await changeDates({ inquiryId: id, from: FROM, to: TO })).toEqual({ ok: true })
    expect(await changeDates({ inquiryId: id, from: FROM, to: FROM })).toMatchObject({ ok: false, reason: 'stale' })
    expect((await db.from('inquiry_care').select('trip_start, trip_end').eq('inquiry_id', id).single()).data).toEqual({ trip_start: TO.start, trip_end: TO.end })
    expect(await typesOf(id)).toEqual(['trip.dates_changed', 'trip.dates_confirmed'])
  })

  it('with a guide the answer asks about notifying, or says why not; changing the dates by itself tells nobody', async () => {
    const guideId = randomUUID()
    await db.from('guides').insert({ id: guideId, full_name: 'Kari Dates', country: 'Norway', slug: `dates-${guideId}` }).throwOnError()
    try {
      const id = await make(PAID)
      await showToGuide(db, id, { guideId, dates: FROM, actor: { kind: 'admin', id: OWNER.id } })
      await signInAs(STAFF)
      const [there, back] = [{ inquiryId: id, from: FROM, to: TO }, { inquiryId: id, from: TO, to: FROM }]
      expect(await changeDates(there)).toEqual({ ok: true, ask: { reason: 'Kari Dates has no account' } })
      await db.from('guides').update({ user_id: guide.id }).eq('id', guideId).throwOnError()
      expect(await changeDates(back)).toEqual({ ok: true, ask: { reason: 'Kari Dates has notifications off' } })
      await addTestDevices(db, guide.id, [''])
      expect(await changeDates(there)).toEqual({ ok: true, ask: { reason: null } })
      expect(site).not.toHaveBeenCalled()
    } finally {
      await db.from('guide_push_subscriptions').delete().eq('user_id', guide.id)
      await db.from('inquiries').update({ assigned_guide_id: null }).eq('assigned_guide_id', guideId)
      await db.from('guides').delete().eq('id', guideId)
    }
  })

  it('"Notify": the site gets the inquiry, the person and "dates", nothing else; a refusal reads as "didn\'t go out"', async () => {
    const id = await trip()
    await signInAs(STAFF)
    expect(await notifyGuideOfDates({ inquiryId: id, title: 'x', guideId: 'y' })).toEqual({ ok: true })
    expect(site.mock.calls).toEqual([['/api/guide-offer-push', { inquiryId: id, actorId: STAFF.id, about: 'dates' }]])
    site.mockImplementation(() => Response.json({ error: 'notifications_off' }, { status: 409 }))
    expect(await notifyGuideOfDates({ inquiryId: id })).toEqual({ ok: false, reason: 'refused', message: 'The notification didn\'t go out. Try again.' })
    expect(await notifyGuideOfDates({ inquiryId: 'x' })).toMatchObject({ ok: false })
    expect(site).toHaveBeenCalledTimes(2)
  })

  it('the end before the start is refused in words', async () => {
    const id = await trip()
    await expect(changeTripDates(db, id, { from: FROM, to: { start: TO.end, end: TO.start }, actor: { kind: 'admin', id: STAFF.id } }))
      .rejects.toThrow('The end of the trip cannot be before its start.')
  })

  it('the history shows the old and the new ones', () => {
    const event = { id: 'e', type: 'trip.dates_changed', fromStatus: null, toStatus: null, channel: null, actor: 'admin' as const, actorName: null, guideName: null, at: '2026-12-25T10:00:00Z',
      payload: { from_start: '2027-05-03', from_end: '2027-05-06', trip_start: '2027-05-10', trip_end: '2027-05-13' } }
    expect(eventText(event, Date.parse('2026-12-25T12:00:00Z')).what).toBe('Trip dates changed: 3–6 May 2027 → 10–13 May 2027')
  })
})

describe('problems on a trip', () => {
  it('added, then resolved once, with who and when; a trip that is not paid has none', async () => {
    const id = await trip()
    await signInAs(STAFF)
    expect(await addProblem({ inquiryId: id, what: '  The boat broke <b>twice</b> ' })).toEqual({ ok: true })
    const [open] = await readTripIncidents(db, { inquiryId: id })
    expect(open).toMatchObject({ what: 'The boat broke <b>twice</b>', client: 'Jo Example', resolved: null })
    expect(renderToStaticMarkup(<Problems inquiryId={id} incidents={[open]} now={Date.now()} />)).toContain('The boat broke &lt;b&gt;twice&lt;/b&gt;')
    expect(await resolveProblem({ inquiryId: id, incidentId: open.id, outcome: 'The guide borrowed one' })).toEqual({ ok: true })
    expect(await resolveProblem({ inquiryId: id, incidentId: open.id, outcome: 'Again' })).toMatchObject({ ok: false })
    expect((await readTripIncidents(db, { inquiryId: id }))[0].resolved?.outcome).toBe('The guide borrowed one')
    expect(await addProblem({ inquiryId: id, what: '   ' })).toMatchObject({ ok: false })
    expect(await addProblem({ inquiryId: await make(), what: 'x' })).toMatchObject({ ok: false, reason: 'refused' })
  })
})

describe('the owner deletes', () => {
  beforeEach(() => signInAs(OWNER))

  it('after the site closed the link; an audit entry without the client is left', async () => {
    const id = await make({ deposit_payment_link_id: 'plink_owner1' })
    expect(await removeInquiry({ inquiryId: id, name: 'jo example' })).toEqual({ ok: true })
    expect(site.mock.calls).toEqual([['/api/deposit-link-off', { inquiryId: id, linkId: 'plink_owner1', closePages: true }]])
    expect(await exists(id)).toBe(false)
    const { data } = await db.from('audit_log').select('*').eq('record_id', id).eq('operation', 'DELETE')
    expect(data).toHaveLength(1)
    expect(JSON.stringify(data)).not.toMatch(/Jo Example|inquiry\.test/i)
  })

  it.each<[string, Response, string]>([
    ['Stripe does not switch the link off', Response.json({ error: 'Stripe did not switch the link off' }, { status: 502 }), 'Not deleted: the payment link could not be switched off in Stripe. Please try again.'],
    ['the client has just paid', Response.json({ error: 'The client has just paid through this link. Reload the page in a minute.' }, { status: 409 }), 'Not deleted. The client has just paid through this link. Reload the page in a minute.'],
  ])('RED: %s → nothing is deleted', async (_what, response, message) => {
    const id = await make({ deposit_payment_link_id: 'plink_owner2' })
    site.mockImplementation(() => response.clone())
    expect(await removeInquiry({ inquiryId: id, name: 'Jo Example' })).toEqual({ ok: false, reason: 'refused', message })
    expect(await exists(id)).toBe(true)
  })

  it('RED: a paid one is refused, and its card says why instead of a button', async () => {
    const id = await make(PAID)
    expect(await removeInquiry({ inquiryId: id, name: 'Jo Example' })).toMatchObject({ ok: false, reason: 'refused' })
    expect(await exists(id)).toBe(true)
    const card = (paid: boolean) => renderToStaticMarkup(<DeleteInquiry inquiryId={id} back="/inquiries" check={{ name: 'Jo Example', paid, keepsImport: false, groups: [] }} />)
    expect(card(true)).not.toContain('<button')
    expect(card(true)).toContain('because the client has paid')
    expect(card(false)).toContain('Delete inquiry</button>')
  })
})
