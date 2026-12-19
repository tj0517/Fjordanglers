// @vitest-environment jsdom
/**
 * FA-7.13 — `LandingPageView` with the `offerPage` input (an offer's CMS page at /experiences/<slug>):
 *   ‣ public: the experience funnel runs as page_version '3' under the plain offer slug (GA4
 *     experience_view), the offer's price table and "from" price are drawn;
 *   ‣ preview: nothing is sent at all (no GA4 call), and a hidden page's banner says the public sees the
 *     old page;
 *   ‣ without the input (a page at /<hub>/<slug>): no experience funnel event, the banner says 404 — as before.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, screen } from '@testing-library/react'
import type { LandingPage, LandingSection } from '@fa/db/shared/landing/page'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import LandingPageView from './landing-page-view'

const OFFER = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101'
const s = (id: string, type: string, items: unknown, over: Partial<LandingSection> = {}): LandingSection => ({
  id, type, position: 1, visible: true, background: 'cream', eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items, formTexts: {}, ...over,
})

const PAGE: LandingPage = {
  id: 'p1', kind: 'experience', hubSlug: 'new-zealand', slug: null, experienceId: OFFER, experienceSlug: 'seed-backcountry-day-nz',
  metaTitle: 't', metaDescription: 'd', h1: 'Backcountry day', heroDescription: null, heroGallery: [],
  cta: { label: 'Check availability', href: '#zapytanie' }, visible: false, updatedAt: '2026-12-16T00:00:00Z',
  sections: [
    s('s1', 'offer_summary', [{ facts: [], promises: [], price_label: null, price_from_cents: 78_000, currency: 'NZD', price_unit: null, cta_note: null, footnote: null }]),
    s('s2', 'offer_prices', [{ days: 1, anglers: 2, total_cents: 78_000, currency: 'NZD' }], { heading: 'Price' }),
    s('s3', 'inquiry_form', [], { heading: 'Send your inquiry' }),
  ],
  refs: { guides: {}, offers: {}, testimonial: null, waters: [], species: [] },
}

const offerPage = {
  slug: 'seed-backcountry-day-nz',
  wizard: { experiencePageId: OFFER, experienceName: 'Backcountry day', country: 'New Zealand', responseSlaHours: 24, licenseUrl: null, minDays: 1, maxDays: 3, maxAnglersPerGuide: 2, whatsappUrl: null },
}

let gtag: ReturnType<typeof vi.fn>
beforeEach(() => {
  gtag = vi.fn()
  vi.stubGlobal('gtag', gtag)
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.defineProperty(navigator, 'sendBeacon', { value: vi.fn(() => true), configurable: true })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const actions = () => (gtag.mock.calls as [string, string, Record<string, unknown>][]).map(([, a, p]) => [a, p.page_version, p.page_slug])

describe('offer page — public', () => {
  it('measures as page_version 3 under the plain offer slug; draws the price table and the "from" price', () => {
    render(<LandingPageView page={{ ...PAGE, visible: true }} offerPage={offerPage} />)
    expect(actions()).toEqual([['experience_view', '3', 'seed-backcountry-day-nz']])
    expect(screen.getByTestId('offer-prices').textContent).toContain('NZ$780')
    expect(document.body.textContent).toContain('from NZ$780')
  })
})

describe('offer page — preview', () => {
  it('sends nothing; a hidden page says the public sees the old page', () => {
    render(<LandingPageView page={PAGE} preview offerPage={offerPage} />)
    expect(gtag).not.toHaveBeenCalled()
    expect(navigator.sendBeacon).not.toHaveBeenCalled()
    expect(screen.getAllByRole('status').map(e => e.textContent)).toContain('Admin preview — this page is not live: the public sees the old page')
  })
})

describe('without the input — as before', () => {
  it('no experience funnel event; the hidden-page banner says 404', () => {
    render(<LandingPageView page={{ ...PAGE, kind: 'page', slug: 'day-trips', hubSlug: 'iceland' }} preview />)
    expect(gtag).not.toHaveBeenCalled()
    expect(screen.getAllByRole('status').map(e => e.textContent)).toContain('Admin preview — this page is hidden: the public gets a 404')
  })
  it('public: no experience_view', () => {
    render(<LandingPageView page={{ ...PAGE, kind: 'page', slug: 'day-trips', hubSlug: 'iceland', visible: true }} />)
    expect(actions().map(a => a[0])).not.toContain('experience_view')
  })
})
