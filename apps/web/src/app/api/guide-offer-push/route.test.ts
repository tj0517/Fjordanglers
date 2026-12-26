/**
 * "Notify guide" (FA-M.24) against the real local database: who may ask, what goes to which device, what
 * is recorded. The push services are replaced by a list of what would be sent. Invented clients only.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateVAPIDKeys } from 'web-push'
import { addTestDevices, addTestOffer, assignTestGuide, confirmTestAmount, PAID_TRIP, showToGuide, type TestOffer } from '@fa/core/testing/guide-offer'
import { changeTripDates } from '@fa/core/inquiries/care-write'
import { readLastOfferNotice, readOfferNotice } from '@fa/core/offers/guide-offer'
import { env } from '@fa/db/env'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import type { PushOutcome, PushTarget } from '@/lib/push/sender'

const h = vi.hoisted(() => ({ send: vi.fn<(target: PushTarget, payload: string) => Promise<PushOutcome>>() }))
vi.mock('@/lib/push/sender', async original => ({ ...await original<typeof import('@/lib/push/sender')>(), webPushSender: () => ({ send: h.send }) }))

import { env as siteEnv } from '@/lib/env'
import { POST } from './route'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const SECRET = 'test-secret-for-the-guide-offer-push-route'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const actor = { kind: 'admin' as const, id: STAFF }
const DATES = { start: '2027-05-06', end: '2027-05-09' }
const [KARI, OLA] = [randomUUID(), randomUUID()]
const CLIENT = 'Anna Unmistakable'

const db = createServiceClient()
let login: RoleTestUser
let inquiryId: string
let offer: TestOffer
let remove: () => Promise<void>
let logs: string[]

beforeAll(async () => {
  login = await createRoleTestUser('guide')
  await db.from('guides').insert([
    { id: KARI, user_id: login.id, full_name: 'Kari Push', country: 'Iceland', slug: `kari-${KARI}` },
    { id: OLA, user_id: null, full_name: 'Ola Push', country: 'Iceland', slug: `ola-${OLA}` },
  ]).throwOnError()
})
afterAll(async () => {
  await db.from('guides').delete().in('id', [KARI, OLA])
  await login.remove()
})
beforeEach(async () => {
  env.PANEL_SITE_SECRET = SECRET
  const keys = generateVAPIDKeys()
  Object.assign(siteEnv, { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: 'mailto:push-test@seed.test' })
  vi.stubEnv('PUSH_DEV_FAKE', '')
  h.send.mockReset().mockResolvedValue('sent')
  logs = []
  for (const method of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation((...said) => { logs.push(said.map(String).join(' ')) })
  const made = await createTestInquiries([{ row: { ...PAID_TRIP, angler_name: CLIENT, trip_country: 'Iceland' } }])
  ;[inquiryId] = made.ids
  remove = made.remove
})
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await remove()
  await db.from('guide_push_subscriptions').delete().eq('user_id', login.id).throwOnError()
})

const post = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) => POST(new Request('http://localhost/api/guide-offer-push', {
  method: 'POST', headers: authorization == null ? {} : { authorization }, body: JSON.stringify(body),
}))
const click = () => post({ inquiryId, actorId: STAFF })
const events = async () => (await db.from('inquiry_events').select('actor_kind, actor_id, source, channel, payload')
  .eq('inquiry_id', inquiryId).eq('type', 'guide.offer_push_sent').order('occurred_at').throwOnError()).data
const lastNotified = async () => readLastOfferNotice(db, inquiryId, await readOfferNotice(db, inquiryId))
const pushes = () => h.send.mock.calls.map(([target, payload]) => ({ endpoint: target.endpoint, payload: JSON.parse(payload) as unknown }))

/** Everything in place: Kari sees the client, has the offer, and `devices` with notifications on. */
async function ready(endings: string[] = [''], dates: typeof DATES | 'voucher' = DATES): Promise<string[]> {
  await showToGuide(db, inquiryId, { guideId: KARI, dates, actor })
  offer = await addTestOffer(db, inquiryId, { fields: { dates: '2031-08-01/2031-08-04', lodging: 'Farm house' }, actor })
  return addTestDevices(db, login.id, endings)
}

describe('RED: refused, nothing sent, nothing recorded', () => {
  it.each<[string, number, Record<string, unknown>, string | null]>([
    ['without the secret', 401, {}, null],
    ['with a wrong one', 401, {}, `Bearer ${SECRET}x`],
    ['for a person outside the team', 403, { actorId: ANGLER }, `Bearer ${SECRET}`],
    ['for a person who does not exist', 403, { actorId: randomUUID() }, `Bearer ${SECRET}`],
    ['without a person', 400, { actorId: undefined }, `Bearer ${SECRET}`],
    ['with a recipient in the request', 400, { guideId: KARI }, `Bearer ${SECRET}`],
    ['with a text in the request', 400, { title: 'Hello' }, `Bearer ${SECRET}`],
    ['with something that is not an id', 400, { inquiryId: 'x' }, `Bearer ${SECRET}`],
  ])('%s → %i', async (_why, status, change, authorization) => {
    await ready()
    expect((await post({ inquiryId, actorId: STAFF, ...change }, authorization)).status).toBe(status)
    expect(pushes()).toEqual([])
    expect(await events()).toEqual([])
  })

  it.each<[string, string, () => Promise<unknown>]>([
    ['an offer nobody confirmed', 'offer_not_confirmed', async () => {
      await showToGuide(db, inquiryId, { guideId: KARI, dates: DATES, actor })
      await addTestOffer(db, inquiryId, { fields: { lodging: 'Farm house' }, confirm: false, actor })
      await addTestDevices(db, login.id, [''])
    }],
    ['an offer with only its dates confirmed', 'offer_not_confirmed', async () => {
      await showToGuide(db, inquiryId, { guideId: KARI, dates: DATES, actor })
      await addTestOffer(db, inquiryId, { fields: { dates: '2031-08-01/2031-08-04' }, actor })
      await addTestDevices(db, login.id, [''])
    }],
    ['a client the guide cannot see (no amount yet)', 'client_not_visible', async () => {
      await assignTestGuide(db, inquiryId, KARI, actor)
      await addTestOffer(db, inquiryId, { fields: { lodging: 'Farm house' }, actor })
      await addTestDevices(db, login.id, [''])
    }],
    ['a cancelled trip', 'client_not_visible', async () => {
      await ready()
      await db.from('inquiries').update({ status: 'cancelled' }).eq('id', inquiryId).throwOnError()
    }],
    ['a guide without an account', 'no_account', async () => {
      await ready()
      await assignTestGuide(db, inquiryId, OLA, actor)
      await confirmTestAmount(db, inquiryId, actor)
    }],
    ['a guide with notifications off', 'notifications_off', () => ready([])],
  ])('%s → 409 %s', async (_why, reason, prepare) => {
    await prepare()
    const answer = await click()
    expect([answer.status, await answer.json()]).toEqual([409, { error: reason }])
    expect(pushes()).toEqual([])
    expect(await events()).toEqual([])
  })

  it('"Confirm" alone sends nothing', async () => {
    await ready(['', ''])
    await offer.type('lodging', 'Lodge')
    await offer.confirm()
    expect(pushes()).toEqual([])
    expect(await events()).toEqual([])
  })
})

describe('a click', () => {
  it('one push to each device with the title, the confirmed dates and the card; one event with the person and the guide; again → again', async () => {
    const endpoints = await ready(['-a', '-b'])
    const answer = await click()
    expect([answer.status, await answer.json()]).toEqual([200, { sent: true }])
    const payload = { title: 'Trip details are ready', body: '6–9 May 2027', url: `/dashboard/clients/${inquiryId}` }
    expect(pushes().sort((a, b) => a.endpoint.localeCompare(b.endpoint))).toEqual([...endpoints].sort((a, b) => a.localeCompare(b)).map(endpoint => ({ endpoint, payload })))
    const { assignmentNo } = await readOfferNotice(db, inquiryId)
    const event = { actor_kind: 'admin', actor_id: STAFF, source: 'app', channel: 'app', payload: { guide_id: KARI, assignment_no: assignmentNo, sent: 2, failed: 0, removed: 0 } }
    expect(await events()).toEqual([event])

    expect((await click()).status).toBe(200)
    expect(pushes()).toHaveLength(4)
    expect(await events()).toEqual([event, event])
  })

  it('a voucher without dates: the title alone', async () => {
    await ready([''], 'voucher')
    expect((await click()).status).toBe(200)
    expect(pushes().map(p => p.payload)).toEqual([{ title: 'Trip details are ready', url: `/dashboard/clients/${inquiryId}` }])
  })

  it('a field changed after "Confirm", then a new file nobody confirmed: it still goes out', async () => {
    await ready()
    await offer.type('lodging', 'Lodge')
    expect((await click()).status).toBe(200)
    await addTestOffer(db, inquiryId, { fields: { lodging: 'Other' }, ticked: [], confirm: false, replaces: offer.fileId, actor })
    expect((await click()).status).toBe(200)
    expect(await events()).toHaveLength(2)
  })

  it('one device of two reached counts as sent; the gone one is removed', async () => {
    const [, gone] = await ready(['-a', '-b'])
    h.send.mockImplementation(async target => (target.endpoint === gone ? 'gone' : 'sent'))
    expect((await click()).status).toBe(200)
    expect((await events()).map(e => e.payload)).toMatchObject([{ sent: 1, failed: 1, removed: 1 }])
    expect((await db.from('guide_push_subscriptions').select('id').eq('user_id', login.id).throwOnError()).data).toHaveLength(1)
  })

  it('RED: no device reached, or no push keys → 502, no event, and "Last notified" stays as it was', async () => {
    await ready(['-a', '-b'])
    expect((await click()).status).toBe(200)
    const before = await lastNotified()
    expect(before).not.toBeNull()
    h.send.mockRejectedValue(new Error('push service down'))
    const failed = await click()
    expect([failed.status, await failed.json()]).toEqual([502, { error: 'The notification did not go out' }])
    siteEnv.VAPID_PRIVATE_KEY = undefined
    expect((await click()).status).toBe(502)
    expect(await events()).toHaveLength(1)
    expect(await lastNotified()).toEqual(before)
  })

  it('PUSH_DEV_FAKE sends nothing real, and its devices fail by their ending', async () => {
    vi.stubEnv('PUSH_DEV_FAKE', '1')
    await ready(['', '-fails'])
    expect((await click()).status).toBe(200)
    expect((await events()).map(e => e.payload)).toMatchObject([{ sent: 1, failed: 1, removed: 0 }])
    await db.from('guide_push_subscriptions').delete().eq('user_id', login.id).throwOnError()
    await addTestDevices(db, login.id, ['-fails'])
    expect((await click()).status).toBe(502)
    expect(h.send).not.toHaveBeenCalled()
  })

  it('RED: no name, text, address, endpoint or secret in the event, the answer or the log', async () => {
    const endpoints = await ready(['-a'])
    const answers = [await (await click()).text()]
    h.send.mockRejectedValue(new Error(`refused ${endpoints[0]}`))
    answers.push(await (await click()).text())
    const text = [...answers, ...logs, JSON.stringify(await events())].join('\n')
    for (const never of [CLIENT, 'Kari', 'Farm house', '2027', '/dashboard', 'fcm.googleapis.com', SECRET, '2 000', '200000']) expect(text).not.toContain(never)
  })
})

describe('about new trip dates (FA-A.38)', () => {
  const NEW = { start: '2027-06-10', end: '2027-06-13' }
  const about = (what: unknown) => post({ inquiryId, actorId: STAFF, about: what })
  const datesEvents = async () => (await db.from('inquiry_events').select('actor_kind, actor_id, source, channel, payload')
    .eq('inquiry_id', inquiryId).eq('type', 'guide.dates_push_sent').throwOnError()).data

  it('one push with the new dates and no name, without any offer; one event, which is not a notice about the offer', async () => {
    await showToGuide(db, inquiryId, { guideId: KARI, dates: DATES, actor })
    const [endpoint] = await addTestDevices(db, login.id, [''])
    await changeTripDates(db, inquiryId, { from: DATES, to: NEW, actor })
    expect(pushes()).toEqual([])
    expect((await about('dates')).status).toBe(200)
    expect(pushes()).toEqual([{ endpoint, payload: { title: 'Trip dates changed', body: '10–13 Jun 2027', url: `/dashboard/clients/${inquiryId}` } }])
    const { assignmentNo } = await readOfferNotice(db, inquiryId)
    expect(await datesEvents()).toEqual([{ actor_kind: 'admin', actor_id: STAFF, source: 'app', channel: 'app', payload: { guide_id: KARI, assignment_no: assignmentNo, sent: 1, failed: 0, removed: 0 } }])
    expect(await events()).toEqual([])
    expect(await lastNotified()).toBeNull()
  })

  it.each<[string, number, string, () => Promise<unknown>]>([
    ['a guide without an account', 409, 'no_account', () => showToGuide(db, inquiryId, { guideId: OLA, dates: DATES, actor })],
    ['a guide with notifications off', 409, 'notifications_off', () => showToGuide(db, inquiryId, { guideId: KARI, dates: DATES, actor })],
    ['a client no guide has', 409, 'client_not_visible', async () => {}],
    ['a voucher, which has no dates', 502, 'The notification did not go out', async () => {
      await showToGuide(db, inquiryId, { guideId: KARI, dates: 'voucher', actor })
      await addTestDevices(db, login.id, [''])
    }],
  ])('RED: %s → %i, nothing sent, nothing recorded', async (_why, status, error, prepare) => {
    await prepare()
    const answer = await about('dates')
    expect([answer.status, await answer.json()]).toEqual([status, { error }])
    expect([pushes(), await datesEvents()]).toEqual([[], []])
  })

  it('RED: about anything else → 400', async () => {
    await ready()
    expect((await about('price')).status).toBe(400)
    expect(pushes()).toEqual([])
  })
})
