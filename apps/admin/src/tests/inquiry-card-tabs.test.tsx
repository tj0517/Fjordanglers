/** The tabs of the inquiry card (FA-A.32): the address says which part is drawn. Without a database. */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/lib/panel-page', () => ({ staffPage: (page: (props: unknown, caller: { userId: string }) => unknown) => (props: unknown) => page(props, { userId: 'me' }) }))
vi.mock('@/actions/inquiries', () => ({}))
vi.mock('@/actions/offers', () => ({}))
vi.mock('@/actions/reply', () => ({}))
vi.mock('@/actions/client-offer', () => ({}))
vi.mock('@/actions/offer-request', () => ({}))
vi.mock('@/lib/reply-options', () => ({ smsOptionOf: vi.fn(async () => ({ ok: true })) }))
vi.mock('@fa/core/offers/card-offer', () => ({ readCardOffer: vi.fn(async () => ({ offer: null, readOnly: false, linkFresh: false, linkUrl: null, linkBlock: null, choices: { guides: [], entries: [] } })) }))
vi.mock('@fa/core/offers/client-offer', () => ({ readClientOffer: vi.fn(async () => ({ on: true, current: { id: 'f', name: 'Offer.pdf', size: 1000, by: null, at: '2026-12-12T13:02:00Z' }, previous: [] })) }))
vi.mock('@fa/core/offers/offer-reading', () => ({ readCurrentOfferReading: vi.fn(async () => null), readOfferReading: vi.fn(async () => ({ state: 'failed', rev: 0, fields: [], published: null, confirmed: null })) }))
vi.mock('@/lib/offer-notice-read', () => ({ readNoticeView: vi.fn(async () => ({ reason: 'Confirm the offer first', link: null, last: null })) }))
vi.mock('@fa/core/offers/offer-requests', () => ({ readOfferRequests: vi.fn(async () => ({ open: null, canAsk: true, team: [] })) }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => ({ refresh: () => {} }) }))
vi.mock('@fa/core/inquiries/card', () => ({
  readInquiryCard: vi.fn(async () => ({
    id: 'a2300000-0000-4000-8000-000000000001', name: 'John P.', email: 'john@example.test', phone: null, status: 'qualifying', phase: 'qualifying',
    next: [], depositPaid: false, country: null, partySize: null, tripLength: null, postponedUntil: null, clientWrote: false, handedOver: null, refunds: [], twinRefunds: [], refusedRefunds: [], refundable: null,
    summary: null, history: [], seenThrough: '2026-12-12T13:02:00Z', standing: { silence: { client: null, ours: null, guide: null }, due: null, wentSilent: null, steps: [] },
    thread: [{ id: 'm', from: 'client', channel: 'email', at: '2026-12-12T13:02:00Z', text: 'Hello from the thread', files: [] }],
  })),
}))

import { readCardOffer } from '@fa/core/offers/card-offer'
import { smsOptionOf } from '@/lib/reply-options'
import CardPage from '@/app/(panel)/inquiries/[id]/page'

const ID = 'a2300000-0000-4000-8000-000000000001'
const page = CardPage as unknown as (props: object) => Promise<React.ReactElement>
const render = async (query: Record<string, string> = {}) => {
  vi.clearAllMocks()
  return renderToStaticMarkup(await page({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) }))
}

describe('the tabs of the card', () => {
  it('?tab=offer draws the offer, not the thread', async () => {
    const html = await render({ tab: 'offer' })
    expect(html).toContain('No offer yet.')
    expect(html).toContain('This client has a custom offer')
    expect(html).toContain('>Ask for an offer</button>')
    expect(html).not.toContain('Hello from the thread')
    expect(smsOptionOf).not.toHaveBeenCalled()
  })

  it.each<[string, Record<string, string>]>([['no tab', {}], ['an unknown tab', { tab: 'xyz' }]])('%s draws the conversation', async (_name, query) => {
    const html = await render(query)
    expect(html).toContain('Hello from the thread')
    expect(html).toContain('Attach offer')
    expect(html).not.toContain('No offer yet.')
    expect(readCardOffer).not.toHaveBeenCalled()
  })

  it('?tab=history draws the history alone', async () => {
    const html = await render({ tab: 'history' })
    expect(html).toContain('aria-label="History"')
    expect(html).not.toMatch(/Hello from the thread|No offer yet/)
  })

  it('a tab link keeps the way back to the list', async () => {
    const html = await render({ tab: 'offer', list: 'closed', q: 'jo' })
    expect(html).toContain(`href="/inquiries/${ID}?tab=history&amp;list=closed&amp;q=jo"`)
    expect(html).toContain(`href="/inquiries/${ID}?list=closed&amp;q=jo"`)
    expect(html).toContain('href="/inquiries?tab=closed&amp;q=jo"')
  })
})
