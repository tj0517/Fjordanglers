/**
 * The offer as the guide gets it (FA-M.24) on the real local database: which fields, in which order, and
 * when the guide can be told about it.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import { emitEvent } from '../events/emit'
import { addTestDevices, addTestOffer, assignTestGuide, confirmTestAmount, PAID_TRIP, showToGuide } from '../testing/guide-offer'
import type { OfferFieldName } from './fields'
import { inquiriesWithOffer, offerForGuide, OFFER_PUSH_EVENT, readLastOfferNotice, readOfferNotice } from './guide-offer'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const db = createServiceClient()
const ADMIN = { kind: 'admin' as const, id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const DATES = { start: '2027-05-06', end: '2027-05-09' }
const [KARI, OLA] = [randomUUID(), randomUUID()]
let login: RoleTestUser
let cleanUp: (() => Promise<void>)[] = []

beforeAll(async () => {
  login = await createRoleTestUser('guide')
  await db.from('guides').insert([
    { id: KARI, user_id: login.id, full_name: 'Kari Example', country: 'Iceland', slug: `kari-${KARI}` },
    { id: OLA, user_id: null, full_name: 'Ola Example', country: 'Iceland', slug: `ola-${OLA}` },
  ]).throwOnError()
})
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
  await db.from('guide_push_subscriptions').delete().eq('user_id', login.id).throwOnError()
})
afterAll(async () => {
  await db.from('guides').delete().in('id', [KARI, OLA])
  await login.remove()
})
async function inquiry(): Promise<string> {
  const { ids: [id], remove } = await createTestInquiries([{ row: PAID_TRIP }])
  cleanUp.push(remove)
  return id
}
const asPairs = async (id: string) => (await offerForGuide(db, id)).map(l => [l.label, l.text])
const has = async (id: string) => (await inquiriesWithOffer(db, [id])).has(id)

const ALL: Record<OfferFieldName, string> = {
  dates: '2031-08-01/2031-08-04', fishing_days: '4', anglers: '4 anglers', guides: '2', area: 'Hólaá\nBrúará', plan: 'Day 1: Hólaá\nDay 2: Brúará',
  fish_method: 'Brown trout, dry fly', lodging: 'Farm house, 6 nights, you book it', getting_there: 'Keflavík, 8:30', included: 'Boat\nLunch', not_included: 'Flights\nLicence',
}

describe('what the guide reads', () => {
  it('RED: every field but the offer’s own dates, in the agreed order, with the names of the panel and the line breaks', async () => {
    const id = await inquiry()
    await addTestOffer(db, id, { fields: ALL, actor: ADMIN })
    expect(await asPairs(id)).toEqual([
      ['Plan', ALL.plan], ['Fishing days', '4'], ['Anglers', '4 anglers'], ['Guides', '2'], ['Waters', ALL.area], ['Fish and method', ALL.fish_method],
      ['House', ALL.lodging], ['Pick-up', ALL.getting_there], ['Included', ALL.included], ['Not included', ALL.not_included],
    ])
    expect(JSON.stringify(await offerForGuide(db, id))).not.toMatch(/2031|Aug|Dates/)
    expect(await has(id)).toBe(true)
  })

  it('RED: a field without a tick is not there; one changed after "Confirm" reads as it was confirmed', async () => {
    const id = await inquiry()
    const offer = await addTestOffer(db, id, { fields: { lodging: 'Farm house', plan: 'SECRET plan', guides: '2' }, ticked: ['lodging', 'guides'], actor: ADMIN })
    await offer.type('lodging', 'SECRET lodge')
    expect(await asPairs(id)).toEqual([['Guides', '2'], ['House', 'Farm house']])
    await offer.confirm()
    expect(await asPairs(id)).toEqual([['Guides', '2'], ['House', 'SECRET lodge']])
  })

  it('RED: only the dates confirmed, nothing confirmed, the marker off, a classic trip → nothing, on the list too', async () => {
    const [dates, draft, off, classic] = [await inquiry(), await inquiry(), await inquiry(), await inquiry()]
    await addTestOffer(db, dates, { fields: { dates: ALL.dates }, actor: ADMIN })
    await addTestOffer(db, draft, { fields: ALL, confirm: false, actor: ADMIN })
    await addTestOffer(db, off, { fields: ALL, actor: ADMIN })
    expect(await has(off)).toBe(true)
    await db.rpc('client_offer_mark', { p_inquiry_id: off, p_actor: ADMIN.id, p_on: false }).throwOnError()
    for (const id of [dates, draft, off, classic]) expect(await offerForGuide(db, id)).toEqual([])
    expect(await inquiriesWithOffer(db, [dates, draft, off, classic])).toEqual(new Set())
    expect(await inquiriesWithOffer(db, [])).toEqual(new Set())
  })
})

describe('can the guide be told', () => {
  const blocked = async (id: string) => (await readOfferNotice(db, id)).blocked

  it('the first reason that applies, one after another, then nothing in the way', async () => {
    const id = await inquiry()
    expect(await blocked(id)).toBe('offer_not_confirmed')
    const offer = await addTestOffer(db, id, { fields: { dates: ALL.dates }, actor: ADMIN })
    expect(await blocked(id)).toBe('offer_not_confirmed') // only the dates
    await offer.type('lodging', 'Farm house')
    const next = await addTestOffer(db, id, { fields: { lodging: 'Farm house' }, replaces: offer.fileId, actor: ADMIN })
    expect(await blocked(id)).toBe('client_not_visible') // no guide
    await assignTestGuide(db, id, OLA, ADMIN)
    expect(await blocked(id)).toBe('client_not_visible') // neither dates nor amount
    await showToGuide(db, id, { guideId: KARI, dates: DATES, actor: ADMIN })
    expect(await blocked(id)).toBe('notifications_off')
    await addTestDevices(db, login.id, [''])
    expect(await readOfferNotice(db, id)).toMatchObject({ blocked: null, guide: { id: KARI, name: 'Kari Example' }, dates: DATES })

    // A change after "Confirm", and a new file nobody confirmed: the guide still has the version before.
    await next.type('lodging', 'Lodge')
    expect(await blocked(id)).toBeNull()
    await addTestOffer(db, id, { fields: { lodging: 'Other house' }, ticked: [], confirm: false, replaces: next.fileId, actor: ADMIN })
    expect(await blocked(id)).toBeNull()

    await assignTestGuide(db, id, OLA, ADMIN)
    await confirmTestAmount(db, id, ADMIN)
    expect(await blocked(id)).toBe('no_account')
  })

  it('a voucher has no dates to tell', async () => {
    const id = await inquiry()
    await addTestOffer(db, id, { fields: ALL, actor: ADMIN })
    await showToGuide(db, id, { guideId: KARI, dates: 'voucher', actor: ADMIN })
    expect(await readOfferNotice(db, id)).toMatchObject({ blocked: 'notifications_off', dates: null })
  })

  it('"Last notified" is the newest one of this assignment; after a change of guide it is gone, also back to the first guide', async () => {
    const id = await inquiry()
    await showToGuide(db, id, { guideId: KARI, dates: DATES, actor: ADMIN })
    const last = async () => readLastOfferNotice(db, id, await readOfferNotice(db, id))
    const notify = async (at: string) => {
      const { guide, assignmentNo } = await readOfferNotice(db, id)
      await emitEvent(db, { inquiryId: id, type: OFFER_PUSH_EVENT, actor: ADMIN, source: 'app', channel: 'app', occurredAt: at, payload: { guide_id: guide!.id, assignment_no: assignmentNo, sent: 1 } })
    }
    expect(await last()).toBeNull()
    await notify('2026-12-23T14:02:00Z')
    await notify('2026-12-22T14:02:00Z')
    expect(Date.parse((await last())!.at)).toBe(Date.parse('2026-12-23T14:02:00Z'))
    expect((await last())!.by).toEqual(expect.any(String))
    await assignTestGuide(db, id, OLA, ADMIN)
    expect(await last()).toBeNull()
    await assignTestGuide(db, id, KARI, ADMIN)
    expect(await last()).toBeNull()
  })
})
