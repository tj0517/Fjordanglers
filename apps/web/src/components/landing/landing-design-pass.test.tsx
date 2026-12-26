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
 *   (pkt 5 and 7, the ?pins and ?best comparisons, were closed by tj's picks at the PR's close: the
 *   small FA pin only; best tiles navy with the orange edge — style-3d.test.tsx.)
 *
 * Design pass 4 (tj 2026-12-08):
 *   - pkt 1: a "What kind of day?" card with a pop-up gallery or points opens its pop-up from the photo
 *     or the name: the gallery, the points, "Ask about this day" → the form with the card's offer
 *     picked. Red: a card with neither has no pop-up and no trigger.
 *   - pkt 2: a species has a photo list; the first is on the card, a click opens them all.
 *   - pkt 7: the hero's back button leads where the page's `back_href` says; none → no button.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { LandingPage, LandingRefs, LandingSection } from '@fa/db/shared/landing/page'
import type { Testimonial } from '@fa/db/testimonials'
import { orderForMonth } from '@/components/site/season-picker'
import { TripCard } from '@/components/site/trip-card'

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

const summary = (own: Record<string, unknown> = {}) => section('offer_summary', {
  items: [{ facts: ['South & West Iceland', '1 day'], price_from_cents: 100000, currency: 'USD', price_unit: '/ 2 anglers', ...own }],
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

describe('the price box (FA-7.25)', () => {
  const POINTS = ['Free, non-binding inquiry', 'Reply within 24 h, personalised offer in a few days', 'Deposit only after your guide confirms the date']
  const points = () => screen.getAllByTestId('price-box-point').map(li => li.textContent)

  it('the three points once on the page, under the button; no row under the photos', () => {
    const { container } = render(<LandingPageView page={page([summary()])} />)
    expect(points()).toEqual(POINTS)
    expect(within(document.querySelector('aside')!).getAllByTestId('price-box-point')).toHaveLength(3)
    expect(screen.queryByTestId('trust-strip')).toBeNull()
    expect(container.textContent).not.toContain('South & West Iceland')
  })

  it('a rating is added above the points and never takes the place of one', () => {
    render(<LandingPageView page={page([summary()], { ...REFS, testimonial: REVIEW })} />)
    const items = [...screen.getByTestId('sidebar-trust').querySelectorAll(':scope > li')].map(li => li.textContent)
    expect(items).toEqual(['5/5 from Jonas on Trustpilot', ...POINTS])
  })

  it('“From” once, even where the old label is still stored', () => {
    const { container } = render(<LandingPageView page={page([summary({ price_label: 'From', promises: ['Inquiry is free and non-binding'] })])} />)
    expect(screen.getByTestId('price-box-price').textContent).toBe('From $1,000 / 2 anglers')
    expect(container.textContent).not.toMatch(/from\s*from/i)
    expect(container.textContent).not.toContain('Inquiry is free and non-binding')
  })

  it('no known price: “Price on request”, with the button and the points', () => {
    render(<LandingPageView page={page([summary({ price_from_cents: null })])} />)
    expect(screen.getByTestId('price-box-price').textContent).toBe('Price on request')
    expect(within(document.querySelector('aside')!).getByRole('link', { name: 'Check availability' })).toBeTruthy()
    expect(points()).toEqual(POINTS)
  })

  it('on a phone it is on the page too, before the sections', () => {
    render(<LandingPageView page={page([summary(), section('fact_grid', { heading: 'At a glance', items: [{ label: 'Pickup', value: 'Your hotel' }] })])} />)
    const aside = document.querySelector('aside')!
    expect(aside.className).not.toMatch(/(^| )hidden( |$)/)
    expect(aside.nextElementSibling!.querySelector('[data-section-type="fact_grid"]')).not.toBeNull()
  })
})

describe('pkt 4 — "Check availability" opens the full-screen form', () => {
  // The wizard's month strip watches its own scroll; jsdom has no IntersectionObserver.
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('opens the v2 wizard with the first trip picked, and the page does not jump to the form', async () => {
    render(<LandingPageView page={page([summary(), form()])} />)
    const cta = within(document.querySelector('aside')!).getByRole('link', { name: 'Check availability' })
    expect(fireEvent.click(cta)).toBe(false) // default (the jump to #zapytanie) prevented
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull())
    const picked = document.querySelector<HTMLInputElement>('input[name="offer-choice"]:checked')
    expect(picked?.closest('label')?.textContent).toContain('Classic')
  })

  it('an option with no offer (design pass 2, tj 2026-12-09): the CTA still opens the form, the option picked', async () => {
    render(<LandingPageView page={page([summary(), section('inquiry_form', { heading: 'Send your inquiry', items: [{ label: 'Classic', offer_id: null }] })])} />)
    const cta = within(document.querySelector('aside')!).getByRole('link', { name: 'Check availability' })
    expect(fireEvent.click(cta)).toBe(false)
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull())
    expect(document.querySelector<HTMLInputElement>('input[name="offer-choice"]:checked')?.closest('label')?.textContent).toBe('Classic')
  })

  it('red: no inquiry form on the page → no form to open, the link stays a link', () => {
    render(<LandingPageView page={page([summary()])} />)
    const cta = within(document.querySelector('aside')!).getByRole('link', { name: 'Check availability' })
    expect(fireEvent.click(cta)).toBe(true)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
})

describe('pkt 6 — species cards', () => {
  it('the photo on top of each card, two to a row (2×2)', () => {
    render(<LandingPageView page={page([
      section('species_cards', { heading: 'What you fish for', items: [
        { name: 'Brown trout', season: 'Apr – Oct', text: 'Wild fish.', photos: [{ path: 'iceland/day-trips/fish-brown-trout.jpg', alt: 'Brown trout', focus: '50% 50%' }] },
        { name: 'Arctic char', season: null, text: null, photos: [] },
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

describe('design pass 3 — pkt 1: the sidebar CTA card', () => {
  it('a navy 3D card with the button; the rating links to #reviews', () => {
    render(<LandingPageView page={page([summary()], { ...REFS, testimonial: REVIEW })} />)
    const card = within(document.querySelector('aside')!).getByTestId('sidebar-cta-card')
    expect(card.className).toMatch(/(^| )b3d( |$)/)
    expect(within(card).getByRole('link', { name: 'Check availability' })).toBeTruthy()
    expect(within(card).getByRole('link', { name: /5\/5 from Jonas/ }).getAttribute('href')).toBe('#reviews')
  })

  it('red: no review → no stars in the card', () => {
    render(<LandingPageView page={page([summary()])} />)
    expect(screen.queryByTestId('trust-rating')).toBeNull()
  })
})

describe('the map of a country hub (FA-7.25)', () => {
  const choose = () => section('trip_cards', { heading: 'What are you looking for?', items: [{
    title: 'Day Trips', text: null, photo: null, tags: [], species: null, price_from_cents: null, currency: 'USD',
    price_unit: null, guide_id: null, offer_id: null, link_href: '/iceland/day-trips', cta_label: 'View trip',
  }] })

  it('stands between the heading and the cards; a click opens the full-size file', () => {
    render(<LandingPageView page={{ ...page([choose()]), slug: 'trips' }} />)
    const map = screen.getByTestId('hub-map')
    expect(map.getAttribute('alt')).toBe('Map of Iceland: fly fishing with local guides')
    expect(map.closest('a')!.getAttribute('href')).toBe('/maps/iceland-fly-fishing-map.svg')
    const follows = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    expect(follows(screen.getByRole('heading', { name: 'What are you looking for?' }), map)).toBe(true)
    expect(follows(map, screen.getByText('Day Trips'))).toBe(true)
  })

  it('in an admin’s preview a card opens the preview of its page, which may be hidden', () => {
    const hrefs = () => screen.getAllByRole('link', { name: 'View trip' }).map(a => a.getAttribute('href'))
    render(<LandingPageView page={{ ...page([choose()]), slug: 'trips' }} preview />)
    expect(hrefs()).toEqual(['/iceland/day-trips/preview'])
    cleanup()
    // Red: the public page keeps the public address.
    render(<LandingPageView page={{ ...page([choose()]), slug: 'trips' }} />)
    expect(hrefs()).toEqual(['/iceland/day-trips'])
    cleanup()
    // Opened with a signed one-page link: through the panel, which signs the next page for staff.
    render(<LandingPageView page={{ ...page([choose()]), slug: 'trips' }} preview previewLink="signed" />)
    expect(hrefs()).toEqual(['https://admin.fjordanglers.com/pages/preview?path=%2Ficeland%2Fday-trips'])
  })

  it('red: no map on any other page', () => {
    render(<LandingPageView page={page([choose()])} />)
    expect(screen.queryByTestId('hub-map')).toBeNull()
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

describe('design pass 4 — pkt 1: the pop-up of a "What kind of day?" card', () => {
  const PHOTOS = [
    { path: 'iceland/day-trips/a.jpg', alt: 'A lake', focus: '50% 50%' },
    { path: 'iceland/day-trips/b.jpg', alt: 'A river', focus: '50% 50%' },
  ]
  const POINTS = [
    { label: 'The water', text: 'Lakes near Reykjavík.' },
    { label: 'What you catch', text: 'Brown trout and char.' },
    { label: 'A typical day', text: 'Seven hours on the water.' },
    { label: 'Who it suits', text: 'Anyone with a rod.' },
  ]
  const card = (over: Record<string, unknown>) => ({
    title: 'Classic', text: 'Lakes and streams.', photo: null, tags: [], species: null, price_from_cents: 100000, currency: 'USD',
    price_unit: '/ 2 anglers', guide_id: JON, offer_id: CLASSIC, link_href: null, cta_label: 'Check dates', ...over,
  })
  const cards = (items: unknown[]) => section('trip_cards', { heading: 'What kind of day?', items })

  it('a click on the name opens the gallery, the four points and "Ask about this day"; no offer-page link', async () => {
    render(<LandingPageView page={page([cards([card({ photos: PHOTOS, details: POINTS, ask_label: 'Ask about this day' })]), form()])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Classic' }))
    const popup = await screen.findByTestId('trip-day-popup')
    expect(within(popup).getByRole('heading', { name: 'Classic' })).toBeTruthy()
    expect(within(popup).getByText('Planned by').textContent).toBe('Planned by Jon')
    expect(within(popup).getAllByRole('button', { name: /^Classic — photo \d of 2$/ })).toHaveLength(2)
    expect([...popup.querySelectorAll('dt')].map(d => d.textContent)).toEqual(POINTS.map(p => p.label))
    expect(within(popup).getByRole('link', { name: 'Ask about this day' }).getAttribute('href')).toBe('#zapytanie')
    expect([...popup.querySelectorAll('a')].some(a => (a.getAttribute('href') ?? '').startsWith('/experiences/'))).toBe(false)
  })

  it('"Ask about this day" closes the pop-up and opens the form with this card’s offer (Big fish) picked', async () => {
    render(<LandingPageView page={page([cards([card({ title: 'Big fish', offer_id: BIG_FISH, details: POINTS, ask_label: 'Ask about this day' })]), form()])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Big fish' }))
    fireEvent.click(within(await screen.findByTestId('trip-day-popup')).getByRole('link', { name: 'Ask about this day' }))
    await waitFor(() => expect(screen.queryByTestId('trip-day-popup')).toBeNull())
    const picked = document.querySelector<HTMLInputElement>('input[name="offer-choice"]:checked')
    expect(picked?.closest('label')?.textContent).toContain('Big fish')
  })

  it('red: a card with no pop-up photos and no points has no pop-up and no trigger', () => {
    render(<LandingPageView page={page([cards([card({ photos: [], details: [] })]), form()])} />)
    expect(document.querySelector('[data-trip-open]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Classic' })).toBeNull()
  })
})

describe('design pass 4 — pkt 2: a species’ photos', () => {
  it('the first photo on the card with "1 / n"; a click opens the lightbox with all of them', async () => {
    render(<LandingPageView page={page([section('species_cards', { heading: 'What you fish for', items: [
      { name: 'Brown trout', season: null, text: null, photos: [
        { path: 'iceland/day-trips/a.jpg', alt: 'One', focus: '50% 50%' },
        { path: 'iceland/day-trips/b.jpg', alt: 'Two', focus: '50% 50%' },
        { path: 'iceland/day-trips/c.jpg', alt: 'Three', focus: '50% 50%' },
      ] },
      { name: 'Arctic char', season: null, text: null, photos: [{ path: 'iceland/day-trips/d.jpg', alt: 'Char', focus: '50% 50%' }] },
    ] })])} />)
    const [trout, char] = screen.getAllByTestId('gallery-cover')
    expect(trout!.getAttribute('aria-label')).toBe('Brown trout — show all 3 photos')
    expect(trout!.textContent).toContain('1 / 3')
    expect(char!.textContent).not.toContain('1 /')
    fireEvent.click(trout!)
    expect((await screen.findByTestId('story-lightbox-counter')).textContent).toBe('1 / 3')
  })

  it('red: a species without photos has no photo button (text-only card)', () => {
    render(<LandingPageView page={page([section('species_cards', { items: [{ name: 'Sea trout', season: null, text: 'Late summer.', photos: [] }] })])} />)
    expect(screen.queryByTestId('gallery-cover')).toBeNull()
    expect(screen.getByText('Sea trout')).toBeTruthy()
  })
})

describe('design pass 4 — pkt 7: the hero’s back button', () => {
  it('a small cream button with an arrow, leading where the page says', () => {
    render(<LandingPageView page={{ ...page([]), backHref: '/iceland/trips' }} />)
    const back = screen.getByTestId('hero-back')
    expect(back.getAttribute('href')).toBe('/iceland/trips')
    expect(back.textContent).toBe('Iceland')
    expect(back.querySelector('svg')).not.toBeNull()
  })

  it('red: no back link on the page → no button (it is never built from the hub)', () => {
    render(<LandingPageView page={{ ...page([]), backHref: null }} />)
    expect(screen.queryByTestId('hero-back')).toBeNull()
    expect(document.querySelector('a[href="/iceland"]')).toBeNull()
  })
})
