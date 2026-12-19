// @vitest-environment jsdom
/**
 * `where_when` with the hub's season calendar (tj 2026-12-13), drawn the way a visitor gets it.
 *
 *   - trips, day-trips and multi-day: each section draws its own heading and info cards and the
 *     hub's one calendar (months, species tiles) from `refs.seasonCalendar`; the page's own
 *     `initial_month` picks the month when the calendar offers it, else the first month.
 *   - RED: months / species left in the section's own items are not drawn — only the hub's are.
 *   - No hub calendar: no month picker, no empty calendar; with no info cards either, no section at
 *     all, heading included.
 *   - salmon-day: its salmon_weeks grid draws its own species even when the hub has a calendar.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, within } from '@testing-library/react'
import type { LandingPage, LandingSection } from '@fa/db/shared/landing/page'
import type { HubSeasonCalendar } from '@fa/db/shared/landing/section-types'
import { sectionWidth } from '@fa/db/shared/landing/section-types'
import type { Testimonial } from '@fa/db/testimonials'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import LandingPageView from './landing-page-view'

afterEach(cleanup)

const photo = (name: string) => ({ path: `iceland/trips/${name}.png`, alt: name, focus: '50% 50%' })

const CALENDAR: HubSeasonCalendar = {
  months: [4, 5, 6, 7, 8, 9, 10].map(month => ({ month, note: month === 7 ? 'Long light days and the big salmon runs.' : null, link_label: null, link_href: null })),
  species: [
    { name: 'Atlantic salmon', photo: photo('salmon'), best_months: [7, 8], good_months: [6, 9], notes: [] },
    { name: 'Arctic char', photo: photo('char'), best_months: [6, 7, 8], good_months: [5, 9], notes: [] },
    { name: 'Brown trout', photo: photo('trout'), best_months: [6, 7, 8], good_months: [4, 5, 9], notes: [] },
    { name: 'Sea trout', photo: photo('sea-trout'), best_months: [4, 5, 9], good_months: [8, 10], notes: [] },
  ],
}

let n = 0
function section(type: string, overrides: Partial<LandingSection>): LandingSection {
  n += 1
  return {
    id: `s${n}`, type, position: n, visible: true, background: 'cream',
    eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], ...overrides,
  }
}

function page(slug: string, sections: LandingSection[], seasonCalendar: HubSeasonCalendar | null): LandingPage {
  return {
    id: `p-${slug}`, hubSlug: 'iceland', slug, metaTitle: 'T', metaDescription: 'D',
    h1: `Iceland ${slug}`, heroDescription: null, heroGallery: [], cta: null, visible: true, updatedAt: '2026-12-13T00:00:00Z',
    sections, refs: { guides: {}, offers: {}, testimonial: null, waters: [], seasonCalendar },
  }
}

const PAGES = [
  { slug: 'trips', heading: 'When are you coming?', info: [], initial: 4 },
  { slug: 'day-trips', heading: 'Where it is, and when', info: [{ icon: 'pin', title: 'Pickup', text: 'Hotels in Reykjavík.' }], initial: 7 },
  { slug: 'multi-day', heading: 'When are you coming?', info: [], initial: 7 },
] as const

function pressedMonth(container: HTMLElement): string | null {
  const group = within(container).getByRole('group', { name: 'Month' })
  return within(group).getAllByRole('button').find(b => b.getAttribute('aria-pressed') === 'true')?.textContent ?? null
}

describe('where_when draws the hub’s calendar on every page', () => {
  for (const p of PAGES) {
    it(`${p.slug}: its own heading and info cards, the hub’s months and species, its own opening month`, () => {
      const { container } = render(<LandingPageView page={page(p.slug, [section('where_when', { heading: p.heading, items: [{ info: p.info, initial_month: p.initial }] })], CALENDAR)} />)
      expect(within(container).getByRole('heading', { level: 2, name: p.heading })).toBeTruthy()
      if (p.info.length > 0) expect(within(container).getByText('Pickup')).toBeTruthy()
      const group = within(container).getByRole('group', { name: 'Month' })
      expect(within(group).getAllByRole('button').map(b => b.textContent)).toEqual(['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct'])
      expect(pressedMonth(container)).toBe(p.initial === 4 ? 'Apr' : 'Jul')
      const tiles = within(container).getByTestId('season-species')
      for (const sp of CALENDAR.species) expect(within(tiles).getByRole('heading', { level: 3, name: sp.name })).toBeTruthy()
    })
  }

  it('RED: months and species left in the section’s own items are not drawn — only the hub’s', () => {
    const { container } = render(<LandingPageView page={page('day-trips', [section('where_when', {
        heading: 'Where it is, and when',
        items: [{ info: [], initial_month: 7, months: [{ month: 1, note: null }], species: [{ name: 'Pike', photo: photo('pike'), best_months: [1], good_months: [], notes: [] }] }],
      })], CALENDAR)} />)
    const group = within(container).getByRole('group', { name: 'Month' })
    expect(within(group).queryByText('Jan')).toBeNull()
    expect(within(container).queryByText('Pike')).toBeNull()
    expect(within(container).getByRole('heading', { level: 3, name: 'Atlantic salmon' })).toBeTruthy()
  })

  it('an opening month the calendar does not offer → the first month', () => {
    const { container } = render(<LandingPageView page={page('trips', [section('where_when', { heading: 'When are you coming?', items: [{ info: [], initial_month: 1 }] })], CALENDAR)} />)
    expect(pressedMonth(container)).toBe('Apr')
  })
})

describe('a hub without a calendar draws no empty calendar', () => {
  it('info cards only: the cards are drawn, no month picker, no species tiles', () => {
    const { container } = render(<LandingPageView page={page('day-trips', [section('where_when', { heading: 'Where it is, and when', items: [{ info: PAGES[1].info, initial_month: 7 }] })], null)} />)
    expect(within(container).getByText('Pickup')).toBeTruthy()
    expect(within(container).queryByRole('group', { name: 'Month' })).toBeNull()
    expect(within(container).queryByTestId('season-species')).toBeNull()
  })

  it('no info cards either: no section at all, heading included', () => {
    const { container } = render(<LandingPageView page={page('trips', [section('where_when', { heading: 'When are you coming?', items: [{ info: [], initial_month: 4 }] })], null)} />)
    expect(within(container).queryByText('When are you coming?')).toBeNull()
    expect(within(container).queryByRole('group', { name: 'Month' })).toBeNull()
  })

  it('a calendar with months but no species with a photo: no picker', () => {
    const { container } = render(<LandingPageView page={page('trips', [section('where_when', { heading: 'When are you coming?', items: [{ info: [], initial_month: 4 }] })], {
        months: CALENDAR.months, species: CALENDAR.species.map(sp => ({ ...sp, photo: null })),
      })} />)
    expect(within(container).queryByRole('group', { name: 'Month' })).toBeNull()
  })
})

describe('salmon-day is not changed by the hub calendar', () => {
  it('salmon_weeks draws its own species rows, not the calendar’s', () => {
    const { container } = render(<LandingPageView page={page('salmon-day', [section('salmon_weeks', {
        heading: 'The salmon season',
        items: [{ weeks: [], species: [{ name: 'Atlantic salmon', best_months: [7, 8], good_months: [6, 9] }, { name: 'Sea trout', best_months: [4, 5, 9], good_months: [8, 10] }] }],
      })], CALENDAR)} />)
    expect(within(container).getByText('The salmon season')).toBeTruthy()
    expect(within(container).getAllByText('Atlantic salmon').length).toBeGreaterThan(0)
    expect(within(container).queryByText('Arctic char')).toBeNull()
    expect(within(container).queryByText('Brown trout')).toBeNull()
    expect(within(container).queryByRole('group', { name: 'Month' })).toBeNull()
  })
})

describe('where_when next to the sidebar (tj 2026-12-13: a flow type)', () => {
  const REVIEW: Testimonial = {
    id: 't1', quote: 'They found us a guide.', authorName: 'Jonas', authorCountry: 'DE', tripCountry: 'Iceland',
    rating: 5, photoUrl: null, photoLayout: 'horizontal', source: 'trustpilot', sourceUrl: 'https://www.trustpilot.com/x',
  }
  const INFO = [
    { icon: 'pin', title: 'Pickup', text: 'Hotels in Reykjavík.' },
    { icon: 'not_covered', title: 'Not covered on a day trip', text: 'The East, the North and the Westfjords' },
    { icon: 'calendar', title: 'Season', text: '1 April to about 20 October.' },
  ]
  // day-trips with the calendar moved up: right after "About this trip", before the flow sections.
  const dayTrips = () => page('day-trips', [
    section('offer_summary', { items: [{ facts: ['1 day'], promises: ['We answer within 24 h'], price_label: 'From', price_from_cents: 100000, currency: 'USD', price_unit: '/ 2 anglers' }] }),
    section('fact_grid', { heading: 'At a glance', items: [{ label: 'Pickup', value: 'Your hotel' }] }),
    section('rich_text', { heading: 'About this trip', body: 'A day on the water.' }),
    section('where_when', { heading: 'Where it is, and when', items: [{ info: INFO, initial_month: 7 }] }),
    section('timeline', { heading: 'The day', items: [{ time: null, title: 'Pickup', text: null }] }),
    section('checklist', { heading: 'What to bring', items: ['Waders'] }),
    section('included', { heading: 'Included / Not included', items: [{ kind: 'included', text: 'Guide' }] }),
    section('step_cards', { heading: 'How booking works', items: [{ title: 'Inquiry', text: null, label: null }] }),
    section('price_list', { heading: 'Price', body: null, items: [{ label: 'Day', amount_cents: 100000, currency: 'USD' }] }),
    section('testimonial', { heading: 'What anglers said' }),
    section('faq', { heading: 'Questions anglers ask', items: [{ question: 'Q?', answer: 'A.' }] }),
  ], CALENDAR)

  it('where_when is a flow type', () => {
    expect(sectionWidth('where_when')).toBe('flow')
  })

  it('day-trips: the sidebar runs next to every flow section up to the testimonial, the calendar included', () => {
    const p = dayTrips()
    p.refs.testimonial = REVIEW
    const { container } = render(<LandingPageView page={p} />)
    const aside = container.querySelector('aside')!
    const column = aside.previousElementSibling!
    const inColumn = [...column.querySelectorAll('[data-section-type]')].map(el => el.getAttribute('data-section-type'))
    expect(inColumn).toEqual(['offer_summary', 'fact_grid', 'rich_text', 'where_when', 'timeline', 'checklist', 'included', 'step_cards', 'price_list'])
    expect(column.querySelector('[data-section-type="testimonial"]')).toBeNull()
    expect(container.querySelector('[data-section-type="testimonial"]')).not.toBeNull()
    expect(container.querySelector('[data-section-type="faq"]')).not.toBeNull()
  })

  it('in the column: three info cards stop at two per row, the species tiles too', () => {
    const { container } = render(<LandingPageView page={dayTrips()} />)
    const calendar = container.querySelector('aside')!.previousElementSibling!.querySelector('[data-section-type="where_when"]')!
    const info = within(calendar as HTMLElement).getByTestId('where-when-info').className.split(' ')
    expect(info).toContain('sm:grid-cols-2')
    expect(info).not.toContain('md:grid-cols-3')
    const tiles = within(calendar as HTMLElement).getByTestId('season-species').className.split(' ')
    expect(tiles).toContain('sm:grid-cols-2')
    expect(tiles).not.toContain('xl:grid-cols-4')
  })

  for (const slug of ['trips', 'multi-day']) {
    it(`${slug} (no sidebar): full width as before — three info cards in a row, four tiles on a wide screen`, () => {
      const { container } = render(<LandingPageView page={page(slug, [
        section('where_when', { heading: 'When are you coming?', items: [{ info: INFO, initial_month: 4 }] }),
      ], CALENDAR)} />)
      expect(container.querySelector('aside')).toBeNull()
      expect(within(container).getByTestId('where-when-info').className.split(' ')).toContain('md:grid-cols-3')
      expect(within(container).getByTestId('season-species').className.split(' ')).toContain('xl:grid-cols-4')
    })
  }
})
