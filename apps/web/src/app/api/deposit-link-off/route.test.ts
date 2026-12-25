/** The route the new panel calls to switch off a deposit link (FA-A.23). The database is real, Stripe is not. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestInquiries } from '@fa/db/testing/inquiries'

const h = vi.hoisted(() => ({ update: vi.fn(), pages: vi.fn(), expire: vi.fn() }))
vi.mock('@fa/core/stripe/client', () => ({ createStripeClient: () => ({ paymentLinks: { update: h.update }, checkout: { sessions: { list: h.pages, expire: h.expire } } }) }))

import { env } from '@fa/db/env'
import { POST } from './route'

const SECRET = 'test-secret-for-the-link-off-route-0001'
const [LINK, OTHER] = ['plink_faa23mine', 'plink_faa23other']

let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
beforeAll(async () => {
  inquiries = await createTestInquiries([{ row: { deposit_payment_link_id: LINK } }, { row: { deposit_payment_link_id: OTHER } }, {}])
})
afterAll(() => inquiries.remove())
beforeEach(() => { vi.clearAllMocks(); h.update.mockResolvedValue({}); env.PANEL_SITE_SECRET = SECRET })

const call = (body: unknown, authorization: string | null = `Bearer ${SECRET}`) => POST(new Request('http://localhost/api/deposit-link-off', {
  method: 'POST', headers: authorization == null ? {} : { authorization }, body: typeof body === 'string' ? body : JSON.stringify(body),
}))
const good = () => ({ inquiryId: inquiries.ids[0], linkId: LINK })

it('switches off the link the inquiry holds, and only does that', async () => {
  expect((await call(good())).status).toBe(200)
  expect(h.update.mock.calls).toEqual([[LINK, { active: false }]])
  expect(h.pages).not.toHaveBeenCalled()
})

describe('before an inquiry is deleted (FA-A.38) the open payment pages are closed too', () => {
  const pages = (complete: string[], open: string[]) => h.pages.mockImplementation(({ payment_link, status }: { payment_link: string; status: string }) => {
    expect(payment_link).toBe(LINK)
    const data = (status === 'open' ? open : complete).map(id => ({ id }))
    return Object.assign(Promise.resolve({ data }), { async *[Symbol.asyncIterator]() { yield* data } })
  })
  const closing = () => call({ ...good(), closePages: true })

  it('the link first, then each open page', async () => {
    pages([], ['cs_open'])
    expect((await closing()).status).toBe(200)
    expect(h.update).toHaveBeenCalledTimes(1)
    expect(h.expire.mock.calls).toEqual([['cs_open']])
  })
  it('RED: paid already → 409 with the reason for a person', async () => {
    pages(['cs_paid'], [])
    const response = await closing()
    expect([response.status, await response.json()]).toEqual([409, { error: 'The client has just paid through this link. Reload the page in a minute.' }])
  })
  it('RED: a page that cannot be closed → 502', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    pages([], ['cs_open'])
    h.expire.mockRejectedValueOnce(new Error('secret detail'))
    expect((await closing()).status).toBe(502)
    log.mockRestore()
  })
})

describe('RED: refused, and Stripe is not called', () => {
  it.each<[string, string | null]>([
    ['no signature', null], ['a wrong one', `Bearer ${SECRET}x`], ['an empty one', 'Bearer '], ['the secret without Bearer', SECRET],
  ])('%s → 401', async (_name, authorization) => {
    expect((await call(good(), authorization)).status).toBe(401)
    expect(h.update).not.toHaveBeenCalled()
  })

  it.each([undefined, 'short'])('the site has no usable secret (%s) → 401', async (configured) => {
    env.PANEL_SITE_SECRET = configured
    expect((await call(good(), `Bearer ${configured}`)).status).toBe(401)
    expect(h.update).not.toHaveBeenCalled()
  })

  it.each<[string, () => unknown]>([
    ['not JSON', () => 'hello'],
    ['not a payment link', () => ({ ...good(), linkId: 'prod_123' })],
    ['a path in the id', () => ({ ...good(), linkId: 'plink_a/../../refunds' })],
    ['an order to switch it on', () => ({ ...good(), active: true })],
  ])('%s → 400', async (_name, body) => {
    expect((await call(body())).status).toBe(400)
    expect(h.update).not.toHaveBeenCalled()
  })

  it.each<[string, () => unknown]>([
    ['the link of another inquiry', () => ({ ...good(), linkId: OTHER })],
    ['an inquiry without a link', () => ({ ...good(), inquiryId: inquiries.ids[2] })],
    ['an unknown inquiry', () => ({ ...good(), inquiryId: 'a2300000-0000-4000-8000-00000000dead' })],
  ])('%s → 404', async (_name, body) => {
    expect((await call(body())).status).toBe(404)
    expect(h.update).not.toHaveBeenCalled()
  })
})

it('Stripe refuses → 502, without its message', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  h.update.mockRejectedValue(new Error('secret detail'))
  const response = await call(good())
  expect([response.status, await response.json()]).toEqual([502, { error: 'Stripe did not switch the link off' }])
  log.mockRestore()
})
