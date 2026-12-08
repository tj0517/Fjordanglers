// @vitest-environment jsdom
/**
 * FA-7.06 — the two section types of /iceland/salmon-day, drawn the way a visitor gets them.
 *
 *   - `salmon_weeks`: the season and a "from" price, never availability (PAGES.md rule 2). A week
 *     without a price draws no price at all — not "from €0", not an empty "from" (red proof in the
 *     PR: drop the guard in weekPriceText and the first test fails). The month grid reads
 *     best_months / good_months the way `where_when.species` does (tj 2026-12-08); a month in
 *     neither list is closed.
 *   - `river_cards`: an empty field is not drawn (no rods → no chip, no photo → no image).
 *   - Nothing to draw → no section, heading included.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, cleanup, within } from '@testing-library/react'
import type { LandingPage, LandingSection } from '@/lib/landing/page'
import { sectionFormSchema, sectionTypeOptions, sectionWidth } from '@/lib/landing/section-types'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import LandingPageView from './landing-page-view'

let n = 0
function section(type: string, overrides: Partial<LandingSection>): LandingSection {
  n += 1
  return {
    id: `s${n}`, type, position: n, visible: true, background: 'cream',
    eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], ...overrides,
  }
}

function page(sections: LandingSection[]): LandingPage {
  return {
    id: 'p', hubSlug: 'iceland', slug: 'salmon-day', metaTitle: 'T', metaDescription: 'D',
    h1: "A Day on Iceland's Best Salmon Rivers", heroDescription: null, heroGallery: [],
    cta: null, visible: true, updatedAt: '2026-12-08T00:00:00Z',
    sections, refs: { guides: {}, offers: {}, testimonial: null, waters: [] },
  }
}

const SALMON = { name: 'Atlantic salmon', best_months: [7, 8], good_months: [6, 9] }

const weeks = (list: unknown[], species: unknown[] = [SALMON]) => section('salmon_weeks', {
  eyebrow: 'When to come', heading: 'The salmon season', subtitle: 'Prices depend on the week.',
  items: [{ species, weeks: list }],
})

let errorSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => { errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup(); errorSpy.mockRestore() })

describe('salmon_weeks — season and a "from" price, no availability', () => {
  it('red: a week without a price (null or 0) draws neither "from €0" nor an empty price', () => {
    const { container } = render(<LandingPageView page={page([weeks([
      { label: '20–26 Jun', price_from_cents: null, currency: 'EUR', note: 'Opening week' },
      { label: '27 Jun – 3 Jul', price_from_cents: 0, currency: 'EUR', note: null },
      { label: '18–24 Jul', price_from_cents: 120000, currency: 'EUR', note: 'Peak' },
    ])])} />)
    const rows = within(container.querySelector('[data-section-type="salmon_weeks"]') as HTMLElement).getAllByTestId('salmon-week')
    expect(rows.map(r => r.textContent)).toEqual(['20–26 JunOpening week', '27 Jun – 3 Jul', '18–24 JulPeakfrom €1,200'])
    expect(within(rows[0]).queryByTestId('salmon-week-price')).toBeNull()
    expect(within(rows[1]).queryByTestId('salmon-week-price')).toBeNull()
    expect(container.textContent).not.toMatch(/from\s*€?0\b/)
    expect(container.textContent).not.toMatch(/from\s*$/m)
    expect(within(rows[2]).getByTestId('salmon-week-price').textContent).toBe('from €1,200')
  })

  it('never says "available" or "availability"', () => {
    const { container } = render(<LandingPageView page={page([weeks([
      { label: '20–26 Jun', price_from_cents: null, currency: 'EUR', note: null },
      { label: '18–24 Jul', price_from_cents: 120000, currency: 'EUR', note: null },
    ])])} />)
    const text = (container.querySelector('[data-section-type="salmon_weeks"]') as HTMLElement).innerHTML
    expect(text).not.toMatch(/availab/i)
  })

  it('the month grid: best_months → best, good_months → in season, the rest closed (where_when’s meaning)', () => {
    const { container } = render(<LandingPageView page={page([weeks([])])} />)
    const s = within(container.querySelector('[data-section-type="salmon_weeks"]') as HTMLElement)
    expect(s.getByRole('img', { name: 'Atlantic salmon, Jul: best' })).toBeTruthy()
    expect(s.getByRole('img', { name: 'Atlantic salmon, Jun: in season' })).toBeTruthy()
    expect(s.getByRole('img', { name: 'Atlantic salmon, Jan: closed' })).toBeTruthy()
    expect(s.getAllByRole('img')).toHaveLength(12)
    expect(s.queryByTestId('salmon-weeks-list')).toBeNull()
  })

  it('no species and no weeks: nothing drawn, heading included', () => {
    const { container } = render(<LandingPageView page={page([weeks([], [])])} />)
    expect(container.querySelector('[data-section-type="salmon_weeks"]')).toBeNull()
    expect(container.textContent).not.toContain('The salmon season')
  })
})

describe('river_cards — an empty field is not drawn', () => {
  it('name, chips and line when filled; no chip and no image when empty', () => {
    const { container } = render(<LandingPageView page={page([section('river_cards', {
      eyebrow: 'The water', heading: 'Rivers and where they are',
      items: [
        { name: 'Ytri Rangá', photo: null, rods: '18 rods a day', best_weeks: 'late July', text: 'About 1.5 hours from Reykjavík.' },
        { name: 'Eystri Rangá', photo: null, rods: null, best_weeks: null, text: null },
      ],
    })])} />)
    const cards = within(container.querySelector('[data-section-type="river_cards"]') as HTMLElement).getByTestId('river-cards').children
    expect(cards[0].textContent).toBe('Ytri Rangá18 rods a dayBest: late JulyAbout 1.5 hours from Reykjavík.')
    expect(cards[1].textContent).toBe('Eystri Rangá')
    expect(cards[1].querySelector('img')).toBeNull()
    expect(container.textContent).not.toMatch(/Best:\s*$/m)
  })
})

describe('the panel offers both types, and the season fields match where_when’s', () => {
  it('both are listed, sit in the column next to the sidebar, and generate a form', () => {
    const types = sectionTypeOptions().map(o => o.type)
    expect(types).toEqual(expect.arrayContaining(['river_cards', 'salmon_weeks']))
    expect(sectionWidth('river_cards')).toBe('flow')
    expect(sectionWidth('salmon_weeks')).toBe('flow')
    expect(sectionFormSchema('river_cards')).not.toBeNull()
  })

  it('species rows: same keys and titles as where_when.species (name, best_months, good_months)', () => {
    type Props = { properties: Record<string, { title?: string; items?: Props }> }
    const speciesOf = (type: string, path: string[]): Props => {
      const schema = sectionFormSchema(type) as unknown as Props
      let node = schema.properties.items.items as Props
      for (const key of path) node = node.properties[key].items as Props
      return node
    }
    const ours = speciesOf('salmon_weeks', ['species'])
    const theirs = speciesOf('where_when', ['species'])
    for (const key of ['name', 'best_months', 'good_months']) {
      expect(ours.properties[key]?.title).toBe(theirs.properties[key]?.title)
    }
  })
})
