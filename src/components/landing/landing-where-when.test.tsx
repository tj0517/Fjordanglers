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
import type { LandingPage, LandingSection } from '@/lib/landing/page'
import type { HubSeasonCalendar } from '@/lib/landing/section-types'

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
