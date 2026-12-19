// @vitest-environment jsdom
/**
 * FA-1.66 — the country hub in GA4, on the real hub markup (fixture data).
 *
 * FA-7.14: the hub is a page built from sections, whose blocks are async Server Components. The page
 * is rendered on the server (react-dom/static `prerender`) and its HTML mounted inside the real
 * HubFunnelProvider, next to the live trips block (a client component: its card clicks need React's
 * handlers, which static HTML does not carry). The markers the funnel watches are the real page's.
 *
 * What is proven here:
 *   • hub_view, section_view and hub_card_click go to GA4 (send_to) with the hub's page_slug;
 *   • hub_view and each section_view fire once per page load — a re-render and a section seen
 *     again do not send them again (red proof: without the guard in hub-funnel.tsx the
 *     "seen again" assertion fails, because the observer keeps watching counted sections);
 *   • exactly season / trips / faq / reviews are watched;
 *   • hub_card_click carries experience_slug and the card's slot among the cards shown;
 *   • nothing on the hub sends the Ads conversion or SUBMIT_LEAD_FORM.
 */

import { describe, it, expect, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { render, cleanup, fireEvent, act } from '@testing-library/react'
import { prerender } from 'react-dom/static'
import type { LandingPage, LandingSection } from '@fa/db/shared/landing/page'

const live = vi.hoisted(() => ({ data: null as unknown }))
vi.mock('@fa/db/landing-hub', () => ({
  hubSlugOfPage: async () => 'new-zealand',
  hubLiveData: async () => live.data,
  hubGuidesByIds: async () => [],
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/' }))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import { HubFunnelProvider } from './hub-funnel'
import HubPageView from '@/components/destination-hub/hub-page-view'
import HubTrips from '@/components/destination-hub/hub-trips'
import { completeHub } from '@/components/destination-hub/hub.fixture'

const pageSection = (type: string, over: Partial<LandingSection> = {}): LandingSection => ({
  id: `id-${type}`, type, position: 0, visible: true, background: 'cream',
  eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], ...over,
})

/** The hub page's server HTML, minus the trips block (mounted live below). */
let pageHtml = ''
beforeAll(async () => {
  live.data = completeHub()
  const page: LandingPage = {
    id: 'p', kind: 'hub', hubSlug: 'fixture-hub', slug: null, metaTitle: 't', metaDescription: 'd', h1: 'Fixture hub',
    heroDescription: null, heroGallery: [], cta: null, visible: true, updatedAt: '',
    sections: [
      pageSection('hub_season', { heading: 'Season' }),
      pageSection('hub_reviews'),
      pageSection('faq', { background: 'grain', heading: 'FAQ', items: [{ question: 'Q?', answer: 'A.' }] }),
    ],
    refs: { guides: {}, offers: {}, testimonial: null, waters: [] },
  }
  // preview: the server HTML without the provider — the test mounts the real one around it.
  const { prelude } = await prerender(<HubPageView page={page} data={completeHub()} place="New Zealand" preview />)
  pageHtml = (await new Response(prelude).text()).replace(/<div role="status"[\s\S]*?<\/div>/, '')
})

function Hub() {
  const data = completeHub()
  return (
    <HubFunnelProvider slug="fixture-hub">
      <HubTrips offers={data.offers} species={data.species} eyebrow="Trips" heading="Guided fishing trips" />
      <div dangerouslySetInnerHTML={{ __html: pageHtml }} />
    </HubFunnelProvider>
  )
}

type GtagCall = [command: string, action: string, params: Record<string, unknown>]

let gtag: ReturnType<typeof vi.fn>

/** IntersectionObserver stand-in: the test decides what is on screen. */
let observers: { callback: IntersectionObserverCallback; targets: Element[] }[] = []

class FakeIntersectionObserver {
  private readonly entry: { callback: IntersectionObserverCallback; targets: Element[] }
  constructor(callback: IntersectionObserverCallback) {
    this.entry = { callback, targets: [] }
    observers.push(this.entry)
  }
  observe(target: Element) { this.entry.targets.push(target) }
  unobserve(target: Element) { this.entry.targets = this.entry.targets.filter(t => t !== target) }
  disconnect() { this.entry.targets = [] }
}

/** Puts `el` `ratio` on screen, in a 1000 px viewport. */
function show(el: Element, ratio: number) {
  for (const o of observers) {
    if (!o.targets.includes(el)) continue
    const entry = {
      target:            el,
      isIntersecting:    ratio > 0,
      intersectionRatio: ratio,
      intersectionRect:  { height: 300 * ratio },
      rootBounds:        { height: 1000 },
    } as unknown as IntersectionObserverEntry
    act(() => o.callback([entry], {} as IntersectionObserver))
  }
}

const section = (container: HTMLElement, name: string) => container.querySelector(`[data-section="${name}"]`)!
const events  = () => (gtag.mock.calls as GtagCall[]).map(([, action]) => action)
const callsOf = (action: string) => (gtag.mock.calls as GtagCall[]).filter(([, a]) => a === action).map(([, , p]) => p)

const HUB = { send_to: 'G-Z3Y8GMHR4J', page_slug: 'fixture-hub' }

beforeEach(() => {
  observers = []
  gtag = vi.fn()
  vi.stubGlobal('gtag', gtag)
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the hub funnel', () => {
  it('sends hub_view once per page load, re-renders included', () => {
    const view = render(<Hub />)
    view.rerender(<Hub />)
    expect(callsOf('hub_view')).toEqual([HUB])
  })

  it('watches exactly season, trips, faq and reviews', () => {
    render(<Hub />)
    const watched = observers.flatMap(o => o.targets).map(t => t.getAttribute('data-section'))
    expect(watched).toEqual(['season', 'trips', 'faq', 'reviews'])
  })

  it('sends section_view once per section, only when half of it is on screen', () => {
    const { container } = render(<Hub />)
    show(section(container, 'season'), 0.3)
    expect(callsOf('section_view')).toEqual([])
    show(section(container, 'season'), 0.6)
    show(section(container, 'trips'), 1)
    show(section(container, 'faq'), 0.5)
    show(section(container, 'reviews'), 0.8)
    expect(callsOf('section_view')).toEqual([
      { ...HUB, section: 'season' },
      { ...HUB, section: 'trips' },
      { ...HUB, section: 'faq' },
      { ...HUB, section: 'reviews' },
    ])
  })

  it('does not send section_view again when the visitor comes back to a section', () => {
    const { container } = render(<Hub />)
    show(section(container, 'season'), 0.9)
    show(section(container, 'season'), 0)
    show(section(container, 'season'), 0.9)
    expect(callsOf('section_view')).toEqual([{ ...HUB, section: 'season' }])
  })

  it('sends hub_card_click with experience_slug and the card slot among the cards shown', () => {
    const { container, getByRole } = render(<Hub />)
    // jsdom does not navigate; the click only has to reach the card's handler.
    container.addEventListener('click', e => e.preventDefault())
    const cards = () => [...container.querySelectorAll('[data-testid="hub-cards"] > article > a')]

    fireEvent.click(cards()[1]!)
    fireEvent.click(getByRole('button', { name: 'Kingfish' }))
    fireEvent.click(cards()[0]!)

    expect(callsOf('hub_card_click')).toEqual([
      { ...HUB, experience_slug: 'slug-b', position: 2 },
      { ...HUB, experience_slug: 'slug-b', position: 1 },
    ])
  })

  it('never sends the Ads conversion or SUBMIT_LEAD_FORM', () => {
    const { container } = render(<Hub />)
    container.addEventListener('click', e => e.preventDefault())
    for (const name of ['season', 'trips', 'faq', 'reviews']) show(section(container, name), 1)
    fireEvent.click(container.querySelector('[data-testid="hub-cards"] > article > a')!)
    expect(events()).not.toContain('conversion')
    expect(events()).not.toContain('SUBMIT_LEAD_FORM')
    expect(new Set(events())).toEqual(new Set(['hub_view', 'section_view', 'hub_card_click']))
  })
})
