/** How many reads of the database wait for one another before a screen is whole (FA-A.43). */
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { emitEvent } from '@fa/core/events/emit'
import { openIncident } from '@fa/core/inquiries/incidents'
import { addTestDevices, addTestOffer, PAID_TRIP, showToGuide } from '@fa/core/testing/guide-offer'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser } from '@fa/db/testing/role-user'
import { chainOf, forgetCalls, readCalls, setRoad, signIn } from './measure'

const db = createServiceClient()
/** The seed accounts (supabase/seed.sql). */
const OWNER = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const actor = { kind: 'admin' as const, id: OWNER }
let id: string
const cleanUp: (() => Promise<unknown>)[] = []

/** A paid client with everything a card can hold, so that no read is skipped for want of data. */
test.beforeAll(async () => {
  const login = await createRoleTestUser('guide')
  const guideId = randomUUID()
  await db.from('guides').insert({ id: guideId, user_id: login.id, full_name: 'Kari Example', country: 'Iceland', slug: `kari-${guideId}` }).throwOnError()
  const inquiries = await createTestInquiries([{
    row: { ...PAID_TRIP, angler_name: `E2E reads ${Date.now()}`, trip_country: 'Iceland' },
    messages: [{ who: 'client', at: new Date().toISOString(), body: 'We are three now' }],
  }])
  id = inquiries.ids[0]
  cleanUp.push(inquiries.remove, async () => db.from('guides').delete().eq('id', guideId), login.remove)
  await showToGuide(db, id, { guideId, dates: { start: '2027-05-06', end: '2027-05-09' }, actor })
  await addTestDevices(db, login.id, [''])
  await addTestOffer(db, id, { fields: { plan: 'Day 1: Hólaá', lodging: 'Farm house' }, actor })
  await db.from('messages').insert({ inquiry_id: id, channel: 'whatsapp', direction: 'inbound', counterpart: 'guide', counterpart_id: guideId, status: 'received', body: 'Yes' }).throwOnError()
  await openIncident(db, id, { what: 'A broken rod', actor })
  await db.from('offer_requests').insert({ inquiry_id: id, assignee_id: STAFF, asked_by: OWNER, deadline: '2027-01-10' }).throwOnError()
  const { data: { guide_assignment_no: assignment } } = await db.from('inquiries').select('guide_assignment_no').eq('id', id).single().throwOnError()
  await emitEvent(db, { inquiryId: id, type: 'guide.offer_push_sent', actor, source: 'app', channel: 'app', payload: { guide_id: guideId, assignment_no: assignment } })
})
test.afterAll(async () => { for (const undo of cleanUp) await undo() })
test.afterEach(async () => { await setRoad(0) })

const SCREENS: [string, () => string, number][] = [
  ['/inquiries', () => '/inquiries', 4],
  ['the card, Conversation', () => `/inquiries/${id}`, 4],
  ['the card, Offer', () => `/inquiries/${id}?tab=offer`, 4],
  ['the card, History', () => `/inquiries/${id}?tab=history`, 4],
  ['/today', () => '/today', 4],
]
for (const [screen, address, most] of SCREENS) {
  test(`${screen}: at most ${most} reads wait for one another`, async ({ page }) => {
    await setRoad(0)
    await page.goto('/login')
    await signIn(page, 'admin@seed.test')
    // Not the first visit of this account to the list: that one also writes when it was.
    await page.request.get('/inquiries')
    // Long enough for calls made together to overlap.
    await setRoad(150)
    await forgetCalls()
    const answer = await page.request.get(address())
    expect(answer.status()).toBe(200)
    expect(await answer.text()).not.toMatch(/could not be (loaded|checked)/)
    // The first call is the proxy's: it checks the session of every request (src/proxy.ts).
    const calls = await readCalls()
    const [session, ...chain] = chainOf(calls)
    expect(session.path).toBe('/auth/v1/user')
    console.log(`READS ${screen}: ${chain.length} (${calls.length} calls) ${chain.map(c => c.path.replace(/^\/(rest|auth)\/v1\//, '')).join(' > ')}`)
    expect(chain.length).toBeLessThanOrEqual(most)
  })
}
