/**
 * The mail to the person who prepares an offer, and the read of the conversation for its form (FA-A.42):
 * who may call, whose address it goes to, what is recorded. The database is real; Resend is replaced at
 * HTTP and the model is not called. Invented clients only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { askForOffer, readOfferRequests, retryOfferEmail, withdrawOfferRequest } from '@fa/core/offers/offer-requests'

const h = vi.hoisted(() => ({ ask: vi.fn() }))
vi.mock('@fa/core/ai/read-offer-brief', async original => ({ ...await original<typeof import('@fa/core/ai/read-offer-brief')>(), claudeOfferBrief: () => h.ask }))

import { env } from '@fa/db/env'
import { env as siteEnv } from '@/lib/env'
import { POST as readBrief } from '../offer-brief-read/route'
import { POST as sendMail } from './route'

const SECRET = 'test-secret-for-the-offer-request-routes'
const ADMIN = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const actor = { kind: 'admin' as const, id: ADMIN }
const db = createServiceClient()

let mails: { to: string[]; subject: string; html: string; text: string }[] = []
let providerFails = false
const realFetch = globalThis.fetch
let remove: () => Promise<void>
let inquiryId: string
beforeEach(async () => {
  mails = []
  providerFails = false
  env.PANEL_SITE_SECRET = SECRET
  siteEnv.RESEND_API_KEY = 're_test_not_real'
  vi.stubEnv('RESEND_DEV_FAKE', '')
  vi.stubEnv('PROVIDERS_DEV_FAKE', '')
  h.ask.mockReset()
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!url.startsWith('https://api.resend.com/')) return realFetch(input, init)
    if (providerFails) return Response.json({ message: 'refused by the test' }, { status: 422 })
    mails.push(JSON.parse(String(init?.body)))
    return Response.json({ id: 'mail-1' })
  })
  const made = await createTestInquiries([{
    row: { angler_name: 'Anna Example', trip_country: 'Iceland', message: 'A week of trout. Could you send it before the 30th?' },
  }])
  ;[inquiryId] = made.ids
  remove = made.remove
})
afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await remove()
})

const order = () => askForOffer(db, { inquiryId, assigneeId: STAFF, deadline: '2099-12-29', wants: 'Trout', dates: null, anglers: 2, budget: null, actor })
const post = (route: typeof sendMail, body: unknown, authorization: string | null = `Bearer ${SECRET}`) => route(new Request('http://localhost/api/x', {
  method: 'POST', headers: authorization == null ? {} : { authorization }, body: JSON.stringify(body),
}))
const emailOf = async () => (await readOfferRequests(db, inquiryId))!.open?.email
const emailEvents = async () => (await db.from('inquiry_events').select('actor_kind, payload').eq('inquiry_id', inquiryId).eq('type', 'offer.request_emailed').order('created_at')).data!

describe.each([['the mail', sendMail], ['the read of the conversation', readBrief]] as const)('RED: %s is refused', (_name, route) => {
  it.each<[string, number, Record<string, unknown>, string | null]>([
    ['without the secret', 401, {}, null], ['with a wrong one', 401, {}, `Bearer ${SECRET}x`],
    ['to someone who is not on the team', 403, { actorId: ANGLER }, `Bearer ${SECRET}`],
    ['with an address in the request', 400, { to: 'x@example.test' }, `Bearer ${SECRET}`],
    ['without a person', 400, { actorId: undefined }, `Bearer ${SECRET}`],
  ])('%s → %i, nothing sent, nothing asked', async (_why, status, change, authorization) => {
    const requestId = await order()
    const good = route === sendMail ? { inquiryId, requestId, actorId: ADMIN } : { inquiryId, actorId: ADMIN }
    expect((await post(route, { ...good, ...change }, authorization)).status).toBe(status)
    expect(mails).toEqual([])
    expect(h.ask).not.toHaveBeenCalled()
    expect(await emailOf()).toBe('sending')
  })
})

describe('the mail', () => {
  it('one order, one mail, to the account of the person who prepares it; a second call sends nothing', async () => {
    const requestId = await order()
    expect((await post(sendMail, { inquiryId, requestId, actorId: ADMIN })).status).toBe(200)
    expect(mails).toHaveLength(1)
    expect([mails[0].to].flat()).toEqual(['staff@seed.test'])
    expect(mails[0].subject).toBe('[Offer] Anna Example · Iceland · due 29 Dec 2099')
    expect(mails[0].html).toContain(`href="https://admin.fjordanglers.com/inquiries/${inquiryId}?tab=offer"`)
    expect(await emailOf()).toBe('sent')
    expect((await post(sendMail, { inquiryId, requestId, actorId: ADMIN })).status).toBe(409)
    expect(mails).toHaveLength(1)
    expect(await emailEvents()).toEqual([{ actor_kind: 'system', payload: { request_id: requestId, sent: true } }])
  })

  it('a client without an e-mail, the country and the number of people not known: the mail goes to the person of the team all the same', async () => {
    await db.from('inquiries').update({ angler_email: null, angler_instagram: 'anna.example', party_size: null, trip_country: null }).eq('id', inquiryId).throwOnError()
    const requestId = await order()
    expect((await post(sendMail, { inquiryId, requestId, actorId: ADMIN })).status).toBe(200)
    expect(mails.map(m => m.to.toString())).toEqual(['staff@seed.test'])
    expect(mails[0].subject).toContain('[Offer] Anna Example · due 29 Dec 2099')
    expect(mails[0].text).toContain('Country: Not known')
    expect(mails[0].html + mails[0].text).not.toMatch(/null|undefined|anna\.example/)
  })

  it('the provider refuses: the order stays, and the next try goes out, still one order', async () => {
    const requestId = await order()
    providerFails = true
    expect((await post(sendMail, { inquiryId, requestId, actorId: ADMIN })).status).toBe(502)
    expect(await emailOf()).toBe('failed')
    providerFails = false
    expect((await post(sendMail, { inquiryId, requestId, actorId: ADMIN })).status).toBe(409)
    await retryOfferEmail(db, { inquiryId, requestId, actor })
    expect((await post(sendMail, { inquiryId, requestId, actorId: ADMIN })).status).toBe(200)
    expect(mails).toHaveLength(1)
    expect(await emailOf()).toBe('sent')
    expect((await db.from('offer_requests').select('id').eq('inquiry_id', inquiryId)).data).toHaveLength(1)
  })

  it('RED: a withdrawn order sends nothing, and RESEND_DEV_FAKE sends nothing', async () => {
    const withdrawn = await order()
    await withdrawOfferRequest(db, { inquiryId, requestId: withdrawn, actor })
    expect((await post(sendMail, { inquiryId, requestId: withdrawn, actorId: ADMIN })).status).toBe(409)
    vi.stubEnv('RESEND_DEV_FAKE', '1')
    expect((await post(sendMail, { inquiryId, requestId: await order(), actorId: ADMIN })).status).toBe(200)
    expect(mails).toEqual([])
  })
})

describe('the read of the conversation', () => {
  const empty = { wants: null, dates: null, anglers: null, budget: null, deadline: null }

  it('answers with the checked proposal, and writes nothing', async () => {
    h.ask.mockResolvedValue({ ...empty, wants: 'A week of trout', approve: true })
    const answer = await post(readBrief, { inquiryId, actorId: ADMIN })
    expect([answer.status, await answer.json()]).toEqual([200, { ...empty, wants: 'A week of trout' }])
    expect((await readOfferRequests(db, inquiryId))!.open).toBeNull()
    expect((await db.from('inquiry_events').select('type').eq('inquiry_id', inquiryId)).data).toEqual([])
  })

  it('the model fails → 502 without its words; with PROVIDERS_DEV_FAKE it is not asked at all', async () => {
    h.ask.mockRejectedValue(new Error('Anna wrote something private'))
    const answer = await post(readBrief, { inquiryId, actorId: ADMIN })
    expect([answer.status, await answer.json()]).toEqual([502, { error: 'The conversation could not be read' }])
    h.ask.mockClear()
    vi.stubEnv('PROVIDERS_DEV_FAKE', '1')
    expect(await (await post(readBrief, { inquiryId, actorId: ADMIN })).json()).toEqual(empty)
    expect(h.ask).not.toHaveBeenCalled()
  })
})
