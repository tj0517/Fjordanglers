/**
 * The order of an offer (FA-A.42), against the real local Auth and database: who may call the actions and
 * open "Today", and what a member of the team gets. The site is a fake: no model and no mail provider.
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
const site = vi.hoisted(() => ({ read: vi.fn(), mail: vi.fn() }))
vi.mock('@/lib/core-deps', async original => ({
  ...await original<typeof import('@/lib/core-deps')>(), readOfferBriefOnSite: site.read, mailOfferRequestFromSite: site.mail,
}))

import { readOfferRequests, settleOfferEmail } from '@fa/core/offers/offer-requests'
import { signIn } from '@/actions/auth'
import * as actions from '@/actions/offer-request'
import TodayPage from '@/app/(panel)/today/page'
import { SiteError } from '@/lib/cms/public-site'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026' }
const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ADMIN_ID = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'

const db = createServiceClient()
let guide: RoleTestUser
let cleanUp: (() => Promise<void>)[] = []
beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => { await guide.remove() })
beforeEach(() => { jar.clear(); site.read.mockReset(); site.mail.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(async () => {
  vi.restoreAllMocks()
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

async function signInAs({ email, password }: { email: string; password: string }) {
  jar.clear()
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
async function make(name = 'Test Client'): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { angler_name: name } }])
  cleanUp.push(remove)
  return ids[0]
}
const order = (inquiryId: string, change: object = {}) =>
  actions.acceptAndAsk({ inquiryId, assigneeId: STAFF_ID, deadline: '2099-01-10', wants: 'Trout', dates: '', anglers: 2, budget: '', ...change })
const openOf = async (inquiryId: string) => (await readOfferRequests(db, inquiryId))!.open
const eventsOf = async (id: string) => (await db.from('inquiry_events').select('type').eq('inquiry_id', id)).data!.map(e => e.type).sort()
const addFile = (inquiryId: string) => db.rpc('client_offer_file_add', {
  p_inquiry_id: inquiryId, p_actor: STAFF_ID, p_path: `${inquiryId}/${randomUUID()}/offer.pdf`, p_name: 'offer.pdf', p_mime_type: 'application/pdf', p_size_bytes: 10,
})

/** One valid call of every action; a new one without a line here fails the type check. */
const calls: Record<keyof typeof actions, (inquiryId: string, requestId: string) => Promise<unknown>> = {
  readBriefForOffer:    inquiryId => actions.readBriefForOffer({ inquiryId }),
  acceptAndAsk:         inquiryId => order(inquiryId),
  sendRequestMailAgain: (inquiryId, requestId) => actions.sendRequestMailAgain({ inquiryId, requestId }),
  changeDeadline:       (inquiryId, requestId) => actions.changeDeadline({ inquiryId, requestId, deadline: '2099-02-01' }),
  withdrawRequest:      (inquiryId, requestId) => actions.withdrawRequest({ inquiryId, requestId }),
  offerIsReady:         (inquiryId, requestId) => actions.offerIsReady({ inquiryId, requestId }),
  offerWasSent:         (inquiryId, requestId) => actions.offerWasSent({ inquiryId, requestId }),
}

it.each(Object.keys(calls) as (keyof typeof calls)[])('RED: %s is refused without a session, to a guide and to an angler, and changes nothing', async name => {
  const [free, taken] = [await make(), await make()]
  await signInAs(ADMIN)
  await order(taken)
  const before = await openOf(taken)
  site.mail.mockClear()
  const refused = async () => {
    await expect(calls[name](free, randomUUID())).rejects.toThrow()
    await expect(calls[name](taken, before!.id)).rejects.toThrow()
  }
  jar.clear()
  await refused()
  for (const outsider of [guide, ANGLER]) { await signInAs(outsider); await refused() }
  expect([await openOf(free), await openOf(taken), await eventsOf(free), await eventsOf(taken)]).toEqual([null, before, [], ['offer.requested']])
  expect([site.read.mock.calls, site.mail.mock.calls]).toEqual([[], []])
})

it('RED: "Today" shows a guide, an angler and a visitor nothing', async () => {
  await signInAs(ADMIN)
  await order(await make('Anna Example'))
  jar.clear()
  expect(await TodayPage({})).toBeNull()
  for (const outsider of [guide, ANGLER]) { await signInAs(outsider); expect(await TodayPage({})).toBeNull() }
})

describe('a member of the team', () => {
  beforeEach(() => signInAs(ADMIN))

  it('RED: reading the conversation orders nothing, mails nothing and leaves no event; a failed reading says so', async () => {
    const id = await make()
    const brief = { wants: 'Trout', dates: null, anglers: 2, budget: null, deadline: null }
    site.read.mockResolvedValueOnce(brief).mockRejectedValueOnce(new Error('down'))
    expect(await actions.readBriefForOffer({ inquiryId: id })).toEqual({ ok: true, brief })
    expect(site.read).toHaveBeenCalledWith(id, ADMIN_ID)
    expect(await actions.readBriefForOffer({ inquiryId: id })).toEqual({ ok: false })
    expect([await openOf(id), await eventsOf(id), site.mail.mock.calls]).toEqual([null, [], []])
  })

  it('RED: two clicks on "Accept and ask": one order, one event, one mail', async () => {
    const id = await make()
    const answers = await Promise.all([order(id), order(id)])
    expect(answers.filter(a => a.ok)).toHaveLength(1)
    expect(answers.find(a => !a.ok)).toEqual({ ok: false, reason: 'stale', message: 'An offer for this client has already been asked for.' })
    expect(site.mail).toHaveBeenCalledExactlyOnceWith(id, (await openOf(id))!.id, ADMIN_ID)
    expect(await eventsOf(id)).toEqual(['offer.requested'])
    expect((await db.from('inquiries').select('has_custom_offer').eq('id', id).single()).data).toEqual({ has_custom_offer: true })
  })

  it.each([['no deadline', { deadline: '' }], ['a past one', { deadline: '2020-01-01' }], ['nobody chosen', { assigneeId: '' }], ['someone outside the team', { assigneeId: '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02' }]])(
    'RED: with %s nothing is ordered', async (_why, change) => {
      const id = await make()
      expect(await order(id, change)).toMatchObject({ ok: false })
      expect([await openOf(id), await eventsOf(id), site.mail.mock.calls]).toEqual([null, [], []])
    })

  it('the mail does not go out: the order stays, "Send again" sends it, once', async () => {
    const id = await make()
    site.mail.mockRejectedValueOnce(new SiteError(502, 'The e-mail did not go out'))
    expect(await order(id)).toEqual({ ok: true })
    const { id: requestId, email } = (await openOf(id))!
    expect(email).toBe('failed')
    site.mail.mockImplementation(async () => { await settleOfferEmail(db, { inquiryId: id, requestId }, true) })
    const answers = await Promise.all([actions.sendRequestMailAgain({ inquiryId: id, requestId }), actions.sendRequestMailAgain({ inquiryId: id, requestId })])
    expect(answers.filter(a => a.ok)).toHaveLength(1)
    expect(site.mail).toHaveBeenCalledTimes(2)
    expect((await openOf(id))!.email).toBe('sent')
    expect((await db.from('offer_requests').select('id').eq('inquiry_id', id)).data).toHaveLength(1)
  })

  it('the site does not answer in time: it may still send, so nothing is called failed yet', async () => {
    const id = await make()
    site.mail.mockRejectedValueOnce(new DOMException('too long', 'TimeoutError'))
    await order(id)
    expect((await openOf(id))!.email).toBe('sending')
  })

  it('each person sees their own "Today"; "Offer ready" without a new file is refused by the server', async () => {
    const name = `Anna <i>Example</i> ${randomUUID().slice(0, 6)}`
    const shown = name.replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    const id = await make(name)
    const html = async () => renderToStaticMarkup(await TodayPage({}))
    await order(id, { wants: 'A week of trout <b>and</b> salmon' })
    const ref = { inquiryId: id, requestId: (await openOf(id))!.id }
    const waiting = await html()
    expect(waiting).toContain(shown)
    expect(waiting).toContain('Waiting for an offer')
    expect(waiting).toContain('Ready to send')

    await signInAs(STAFF)
    const toPrepare = await html()
    for (const text of [shown, 'A week of trout &lt;b&gt;and&lt;/b&gt; salmon. Budget: not known.', '2 anglers', 'due 10 Jan 2099', `href="/inquiries/${id}?tab=offer"`, 'Upload the offer first']) expect(toPrepare).toContain(text)
    expect(await actions.offerIsReady(ref)).toEqual({ ok: false, reason: 'refused', message: 'Upload the offer first.' })
    await addFile(id)
    expect(await actions.offerIsReady(ref)).toEqual({ ok: true })
    expect(await html()).not.toContain(shown)

    await signInAs(ADMIN)
    expect(await html()).toContain('offer from Stefan')
    expect(await actions.offerWasSent(ref)).toEqual({ ok: true })
    expect(await html()).not.toContain(shown)
  })
})
