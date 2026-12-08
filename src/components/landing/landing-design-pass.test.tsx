// @vitest-environment jsdom
/**
 * Design pass of /iceland/day-trips (tj 2026-12-08), what the sections now draw:
 *
 *   - pkt 3: under the hero a trust strip of at most three items — the rating of the review the page
 *     shows (its testimonial), then the panel's "Promises"; the "Facts" chips are gone (At a glance
 *     is the one place with facts). Red: no testimonial → no stars, and still never more than three.
 *   - pkt 4: "Check availability" opens the page's full-screen form with a trip picked (the first
 *     choice), without leaving its place on the page. Red: with no offer to choose there is no form
 *     to open — the link stays a link to the form section.
 *   - pkt 6: species cards with the photo on top, two to a row (design pass 2).
 *   - pkt 11: the month's species tiles go best → good → out of season, panel order within a rating.
 *
 * Design pass 2 (tj 2026-12-08):
 *   - pkt 2: the dense trip card draws no meta line.
 *
 * Design pass 3 (tj 2026-12-08):
 *   - pkt 1: the sidebar's CTA card is a navy 3D card with the trust strip's items as a list; the
 *     rating links to #reviews. Red: no review → no stars there either.
 *   - pkt 2: "Planned by <first name>" from the card's own guide (guide_id), never the offer's guide;
 *     a card never links to an offer page.
 *   - pkt 5: the pins default to the small FA pin; `?pins=color` is the old dot.
 *   - pkt 7: `?best=navy` draws best tiles on navy; otherwise a white card with the navy edge.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { LandingPage, LandingRefs, LandingSection } from '@/lib/landing/page'
import type { Testimonial } from '@/lib/supabase/testimonials'
import { bestLookFrom, orderForMonth } from '@/components/site/season-picker'
import { TripCard } from '@/components/site/trip-card'
import { pinStyleFrom } from './water-map/pin-style'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import LandingPageView from './landing-page-view'

const CLASSIC = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202'
const BIG_FISH = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101'

function offer(id: string, guideFirstName: string) {
  return {
    id, guideFirstName, country: 'Iceland', offerMode: 'custom' as const, currency: 'EUR',
    priceFromCents: null, priceToCents: null, minDays: 1, maxDays: 1, maxAnglersPerGuide: 3, responseSlaHours: 24,
  }
}

const REVIEW: Testimonial = {
  id: 't1', quote: 'They found us a guide.', authorName: 'Jonas', authorCountry: 'DE', tripCountry: 'Iceland',
  rating: 5, photoUrl: null, photoLayout: 'horizontal', source: 'trustpilot', sourceUrl: 'https://www.trustpilot.com/x',
}

const JON = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'
const REFS: LandingRefs = {
  guides: { [JON]: { id: JON, firstName: 'Jon', base: null, photo: null } },
  offers: { [CLASSIC]: offer(CLASSIC, 'Jon'), [BIG_FISH]: offer(BIG_FISH, 'Hana') },
  testimonial: null,
  waters: [],
}

let n = 0
function section(type: string, overrides: Partial<LandingSection>): LandingSection {
  n += 1
  return {
    id: `s${n}`, type, position: n, visible: true, background: 'cream',
    eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], ...overrides,
  }
}

const summary = (promises: string[]) => section('offer_summary', {
  items: [{ facts: ['South & West Iceland', '1 day'], promises, price_label: 'From', price_from_cents: 100000, currency: 'USD', price_unit: '/ 2 anglers' }],
})
const form = () => section('inquiry_form', {
  background: 'grain', heading: 'Send your inquiry',
  items: [{ label: 'Classic', offer_id: CLASSIC }, { label: 'Big fish', offer_id: BIG_FISH }],
})

function page(sections: LandingSection[], refs: LandingRefs = REFS): LandingPage {
  return {
    id: 'p', hubSlug: 'iceland', slug: 'day-trips', metaTitle: 'T', metaDescription: 'D',
    h1: 'Guided Fishing Day Trips from Reykjavík', heroDescription: null, heroGallery: [],
    cta: { label: 'Check availability', href: '#zapytanie' }, visible: true, updatedAt: '2026-12-08T00:00:00Z',
    sections, refs,
  }
}

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('pkt 3 — the trust strip under the hero', () => {
  const PROMISES = ['Secure payment through Stripe', 'Deposit only once the guide confirms', 'We answer within 24 h']

  it('the review’s stars first, then the promises, three items at most; no fact chips', () => {
    const { container } = render(<LandingPageView page={page([summary(PROMISES)], { ...REFS, testimonial: REVIEW })} />)
    const strip = screen.getByTestId('trust-strip')
    const items = strip.querySelectorAll(':scope > li')
    expect(items).toHaveLength(3)
    expect(items[0]!.textContent).toBe('5/5 from Jonas on Trustpilot')
    expect(within(strip).getByRole('img', { name: '5 out of 5' })).toBeTruthy()
    expect(items[1]!.textContent).toBe('Secure payment through Stripe')
    expect(items[2]!.textContent).toBe('Deposit only once the guide confirms')
    expect(container.textContent).not.toContain('We answer within 24 h')
    expect(container.textContent).not.toContain('South & West Iceland')
  })

  it('red: no review on the page → no stars, the promises fill the three places', () => {
    render(<LandingPageView page={page([summary(PROMISES)])} />)
    const strip = screen.getByTestId('trust-strip')
    expect(within(strip).queryByTestId('trust-rating')).toBeNull()
    expect([...strip.querySelectorAll(':scope > li')].map(li => li.textContent)).toEqual(PROMISES)
  })

})

describe('pkt 4 — "Check availability" opens the full-screen form', () => {
  // The wizard's month strip watches its own scroll; jsdom has no IntersectionObserver.
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('opens the v2 wizard with the first trip picked, and the page does not jump to the form', async () => {
    render(<LandingPageView page={page([summary([]), form()])} />)
    const cta = within(document.querySelector('aside')!).getByRole('link', { name: 'Check availability' })
    expect(fireEvent.click(cta)).toBe(false) // default (the jump to #zapytanie) prevented
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull())
    const picked = document.querySelector<HTMLInputElement>('input[name="offer-choice"]:checked')
    expect(picked?.value).toBe(CLASSIC)
  })

  it('red: no offer to choose → no form to open, the link stays a link', () => {
    render(<LandingPageView page={page([summary([]), section('inquiry_form', { heading: 'Send your inquiry', items: [{ label: 'Classic', offer_id: null }] })])} />)
    const cta = within(document.querySelector('aside')!).getByRole('link', { name: 'Check availability' })
    expect(fireEvent.click(cta)).toBe(true)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
})

describe('pkt 6 — species cards', () => {
  it('the photo on top of each card, two to a row (2×2)', () => {
    render(<LandingPageView page={page([
      section('species_cards', { heading: 'What you fish for', items: [
        { name: 'Brown trout', season: 'Apr – Oct', text: 'Wild fish.', photo: { path: 'iceland/day-trips/fish-brown-trout.jpg', alt: 'Brown trout', focus: '50% 50%' } },
        { name: 'Arctic char', season: null, text: null, photo: null },
      ] }),
    ])} />)
    const list = screen.getByTestId('species-cards')
    expect(list.className).toContain('sm:grid-cols-2')
    const [first, second] = [...list.querySelectorAll(':scope > li')]
    expect(first!.firstElementChild!.querySelector('img')).not.toBeNull()
    expect(first!.firstElementChild!.nextElementSibling!.textContent).toContain('Brown trout')
    expect(second!.querySelector('img')).toBeNull()
  })
})

describe('pkt 11 — the month’s tiles, best first', () => {
  it('best → good → out of season; equal ratings keep the panel’s order', () => {
    const sp = (name: string, july?: 'best' | 'good') => ({ name, ratings: july == null ? {} : { 7: july } })
    const ordered = orderForMonth([sp('Brown trout', 'good'), sp('Arctic char'), sp('Salmon', 'best'), sp('Sea trout', 'good')], 7)
    expect(ordered.map(s => s.name)).toEqual(['Salmon', 'Brown trout', 'Sea trout', 'Arctic char'])
  })
})

describe('design pass 2 — pkt 2: the dense trip card', () => {
  it('no meta line; "Planned by" with the first name; description and species stay', () => {
    const { container } = render(<TripCard dense trip={{
      slug: 'x', name: 'Classic', region: '', cover: null, species: ['Brown trout'], priceText: 'From $1,000',
      description: 'Lakes near Reykjavík.', meta: '1 day · hotel pickup', guideName: 'Jon Seed', href: null,
    }} />)
    expect(container.textContent).toContain('Lakes near Reykjavík.')
    expect(container.textContent).toContain('Brown trout')
    expect(container.textContent).not.toContain('hotel pickup')
    expect(container.querySelector('[data-testid="trip-card-planned-by"]')!.textContent).toBe('Planned by Jon')
  })

  it('red: the card without `dense` still draws them (/hub cards)', () => {
    const { container } = render(<TripCard trip={{
      slug: 'x', name: 'Classic', region: '', cover: null, species: ['Brown trout'], priceText: 'From $1,000',
      meta: '1 day · hotel pickup', guideName: 'Jon Seed', href: null,
    }} />)
    expect(container.textContent).toContain('hotel pickup')
    expect(container.querySelector('[data-testid="trip-card-guide"]')).not.toBeNull()
  })
})

describe('design pass 3 — pkt 5: the pin look from the address', () => {
  it('the small FA pin by default; ?pins=color is the old dot; anything else → the default', () => {
    expect(pinStyleFrom('')).toBe('fa')
    expect(pinStyleFrom('?pins=color')).toBe('color')
    expect(pinStyleFrom('?pins=fa')).toBe('fa')
    expect(pinStyleFrom('?pins=dot')).toBe('fa')
  })
})

describe('design pass 3 — pkt 7: ?best=navy', () => {
  it('navy only for ?best=navy', () => {
    expect(bestLookFrom('?best=navy')).toBe('navy')
    expect(bestLookFrom('')).toBe('edge')
    expect(bestLookFrom('?best=orange')).toBe('edge')
  })
})

describe('design pass 3 — pkt 1: the sidebar CTA card', () => {
  const PROMISES = ['Secure payment through Stripe', 'Deposit only after your guide confirms the date', 'We answer within 24 h']

  it('a navy 3D card: the button, then the strip’s three items as a list; the rating links to #reviews', () => {
    render(<LandingPageView page={page([summary(PROMISES)], { ...REFS, testimonial: REVIEW })} />)
    const aside = document.querySelector('aside')!
    const card = within(aside).getByTestId('sidebar-cta-card')
    expect(card.className).toMatch(/(^| )b3d( |$)/)
    expect(within(card).getByRole('link', { name: 'Check availability' })).toBeTruthy()
    const items = [...within(card).getByTestId('sidebar-trust').querySelectorAll(':scope > li')].map(li => li.textContent)
    expect(items).toEqual(['5/5 from Jonas on Trustpilot', 'Secure payment through Stripe', 'Deposit only after your guide confirms the date'])
    expect(within(card).getByRole('link', { name: /5\/5 from Jonas/ }).getAttribute('href')).toBe('#reviews')
    // the strip under the hero holds the same items
    expect([...screen.getByTestId('trust-strip').querySelectorAll(':scope > li')].map(li => li.textContent)).toEqual(items)
  })

  it('red: no review → no stars in the card; the promises fill the list', () => {
    render(<LandingPageView page={page([summary(PROMISES)])} />)
    const card = within(document.querySelector('aside')!).getByTestId('sidebar-cta-card')
    expect(within(card).queryByTestId('trust-rating')).toBeNull()
    expect(card.querySelectorAll('[data-testid="sidebar-trust"] > li')).toHaveLength(3)
  })
})

describe('design pass 3 — pkt 2: "What kind of day?" cards', () => {
  const cards = (items: unknown[]) => section('trip_cards', { heading: 'What kind of day?', subtitle: 'Pick the kind of day you want.', items })
  const card = (over: Record<string, unknown>) => ({
    title: 'Classic', text: null, photo: null, tags: [], species: null, price_from_cents: null, currency: 'USD',
    price_unit: null, guide_id: null, offer_id: null, link_href: null, cta_label: 'Check dates', ...over,
  })

  it('"Planned by" is the card’s own guide, not the offer’s; the subtitle is drawn', () => {
    render(<LandingPageView page={page([cards([card({ guide_id: JON, offer_id: BIG_FISH })]), form()])} />)
    expect(screen.getByTestId('trip-card-planned-by').textContent).toBe('Planned by Jon')
    expect(screen.getByText('Pick the kind of day you want.')).toBeTruthy()
  })

  it('red: no guide on the card → no line, even when its offer has a guide (Hana)', () => {
    render(<LandingPageView page={page([cards([card({ offer_id: BIG_FISH })]), form()])} />)
    expect(screen.queryByTestId('trip-card-planned-by')).toBeNull()
    expect(document.querySelector('[data-section-type="trip_cards"]')!.textContent).not.toContain('Hana')
  })

  it('no link to an offer page; a card with a link gets its button', () => {
    const { container } = render(<LandingPageView page={page([cards([
      card({ offer_id: CLASSIC }),
      card({ title: 'Premium salmon', link_href: '/iceland/salmon-day', cta_label: 'See salmon day' }),
    ]), form()])} />)
    const hrefs = [...container.querySelectorAll('a')].map(a => a.getAttribute('href'))
    expect(hrefs.some(h => h != null && h.startsWith('/experiences/'))).toBe(false)
    expect(screen.getByRole('link', { name: 'See salmon day' }).getAttribute('href')).toBe('/iceland/salmon-day')
  })
})
