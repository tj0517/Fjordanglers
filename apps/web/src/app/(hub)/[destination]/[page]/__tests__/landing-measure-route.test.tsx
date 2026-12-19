// @vitest-environment jsdom
/**
 * Measurement before the IS campaign (tj 2026-12-14), on the two routes of a page built from
 * sections, with the data read mocked (the read itself is landing-route.test.tsx, on the local stack):
 *
 *   ‣ the public route sends `page_view` for its own path (as the hub and /experiences/* do) and
 *     carries its JSON-LD: BreadcrumbList Home → Iceland (/iceland/trips) → the page, FAQPage from its visible FAQ;
 *   ‣ the admin preview sends nothing and carries no page JSON-LD.
 *
 * Red proofs: before the fix the public route sent no page_view and had no ld+json of its own.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import type { LandingPage, LandingSection } from '@fa/db/shared/landing/page'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@fa/db/auth/guards', () => ({ isAdminRequest: async () => true }))

const faq = (visible: boolean, question: string): LandingSection => ({
  id: `faq-${question}`, type: 'faq', position: 1, visible, background: 'cream',
  eyebrow: null, heading: 'Questions', subtitle: null, body: null, photos: [],
  items: [{ question, answer: 'Yes — <b>bring</b> waders.' }],
})

const PAGE: LandingPage = {
  id: 'p', hubSlug: 'iceland', slug: 'day-trips', metaTitle: 'T', metaDescription: 'D',
  h1: 'Guided Fishing Day Trips from Reykjavík', heroDescription: null, heroGallery: [], cta: null,
  visible: true, updatedAt: '2026-12-14T00:00:00Z',
  sections: [faq(true, 'Do I need waders?'), faq(false, 'Hidden question?')],
  refs: { guides: {}, offers: {}, testimonial: null, waters: [], species: [] },
}

vi.mock('@fa/db/landing-queries', () => ({
  getLandingPage: async () => PAGE,
  getLandingPagePreview: async () => PAGE,
  getPrerenderableLandingParams: async () => [],
}))

import LandingPageRoute from '../page'
import LandingPagePreviewRoute from '../preview/page'

const params = Promise.resolve({ destination: 'iceland', page: 'day-trips' })
let beacons: Record<string, unknown>[]

beforeEach(() => {
  beacons = []
  window.history.replaceState(null, '', '/iceland/day-trips?gclid=test-day-trips')
  Object.defineProperty(navigator, 'sendBeacon', {
    value: (_url: string, data: Blob) => { void data.text().then(t => beacons.push(JSON.parse(t) as Record<string, unknown>)); return true },
    configurable: true,
  })
})
afterEach(() => { cleanup(); Reflect.deleteProperty(navigator, 'sendBeacon') })

const settle = () => new Promise(r => setTimeout(r, 0))
const ldJson = (container: HTMLElement) =>
  [...container.querySelectorAll('script[type="application/ld+json"]')].map(s => JSON.parse(s.textContent ?? '') as Record<string, unknown>)

describe('/<hub>/<page> — public route', () => {
  it('RED (was missing): sends page_view for /iceland/day-trips with the country', async () => {
    render(await LandingPageRoute({ params }))
    await settle()
    expect(beacons.filter(b => b.event === 'page_view')).toEqual([
      expect.objectContaining({ event: 'page_view', path: '/iceland/day-trips', country: 'Iceland' }),
    ])
  })

  it('RED (was missing): BreadcrumbList Home → Iceland (/iceland/trips) → the page, FAQPage from the visible FAQ only', async () => {
    const { container } = render(await LandingPageRoute({ params }))
    const [crumbs, faqPage, more] = ldJson(container)
    expect(more).toBeUndefined()
    expect(crumbs).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { position: 1, name: 'Home', item: 'https://www.fjordanglers.com' },
        { position: 2, name: 'Iceland', item: 'https://www.fjordanglers.com/iceland/trips' },  // not the 301ing /iceland
        { position: 3, name: 'Guided Fishing Day Trips from Reykjavík', item: 'https://www.fjordanglers.com/iceland/day-trips' },
      ],
    })
    expect(faqPage).toMatchObject({ '@type': 'FAQPage', mainEntity: [{ name: 'Do I need waders?', acceptedAnswer: { text: 'Yes — <b>bring</b> waders.' } }] })
    // Escaped in the HTML (serializeJsonLd): no raw "<" inside the script tag.
    expect(container.querySelectorAll('script[type="application/ld+json"]')[1]!.innerHTML).not.toContain('<b>')
  })
})

describe('/<hub>/<page>/preview — the admin preview does not measure', () => {
  it('RED (the preview measured): no page_view, no web_events at all, no page JSON-LD', async () => {
    window.history.replaceState(null, '', '/iceland/day-trips/preview')
    const { container } = render(await LandingPagePreviewRoute({ params }))
    await settle()
    expect(beacons).toEqual([])
    expect(ldJson(container)).toEqual([])
  })
})
