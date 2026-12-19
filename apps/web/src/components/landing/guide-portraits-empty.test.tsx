// @vitest-environment jsdom
/**
 * tj 2026-12-15 (from FA-7.15): "Your guides" (`guide_portraits`) accepts an empty guide list. On an
 * `experience` page the guide comes from the offer at render (FA-7.13), and the content files carry
 * `items: []`: it validates and renders without an error log. On a `page` page visitors see what they
 * saw before (the section is not drawn), and the panel still asks for at least one guide.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { EMPTY_LANDING_REFS, type LandingPage, type LandingSection } from '@fa/db/shared/landing/page'
import { guidePortraitsSchema, sectionFormSchema, sectionSchema } from '@fa/db/shared/landing/section-types'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import LandingPageView from './landing-page-view'

let errorSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => { errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup(); errorSpy.mockRestore() })

const EMPTY = { eyebrow: null, heading: 'Your guides', subtitle: null, body: null, photos: [], items: [] }

function guides(): LandingSection {
  return { id: 'guides', type: 'guide_portraits', position: 1, visible: true, background: 'grain', ...EMPTY }
}
function text(): LandingSection {
  return {
    id: 'text', type: 'rich_text', position: 0, visible: true, background: 'cream',
    eyebrow: null, heading: 'About this trip', subtitle: null, body: 'A day on the river.', photos: [], items: [],
  }
}
function page(kind: 'page' | 'experience'): LandingPage {
  return {
    id: 'p', kind, hubSlug: 'iceland', slug: kind === 'page' ? 'example' : null,
    experienceId: kind === 'experience' ? 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101' : undefined,
    experienceSlug: kind === 'experience' ? 'seed-backcountry-day-nz' : undefined,
    metaTitle: 'T', metaDescription: 'D', h1: 'Example page', heroDescription: null, heroGallery: [], cta: null,
    visible: true, updatedAt: '2026-12-15T00:00:00Z', sections: [text(), guides()], refs: EMPTY_LANDING_REFS,
  }
}

describe('guide_portraits with no guides', () => {
  it('the stored content is valid on every kind of page', () => {
    expect(guidePortraitsSchema.safeParse(EMPTY).success).toBe(true)
    expect(sectionSchema('guide_portraits', 'experience')?.safeParse(EMPTY).success).toBe(true)
    expect(sectionSchema('guide_portraits', 'hub')?.safeParse(EMPTY).success).toBe(true)
  })

  it('an experience page: renders, draws no guides section, logs nothing', () => {
    const { container } = render(<LandingPageView page={page('experience')} />)
    expect(container.textContent).toContain('A day on the river.')
    expect(container.querySelector('[data-section-type="guide_portraits"]')).toBeNull()
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('a page page: visitors see what they saw before — the section is not drawn — and nothing is logged', () => {
    const { container } = render(<LandingPageView page={page('page')} />)
    expect(container.textContent).toContain('A day on the river.')
    expect(container.querySelector('[data-section-type="guide_portraits"]')).toBeNull()
    expect(container.textContent).not.toContain('Your guides')
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('a page page with waters on the map: still not drawn — no map appears where none was before', () => {
    const withWaters: LandingPage = {
      ...page('page'),
      refs: { ...EMPTY_LANDING_REFS, waters: [{ id: 'w1', name: 'Sog', kind: 'river', marker: [-21, 64], description: null, photos: [], guideIds: [] }] },
    }
    const { container } = render(<LandingPageView page={withWaters} />)
    expect(container.querySelector('[data-section-type="guide_portraits"]')).toBeNull()
    expect(container.querySelector('[data-slot="water-map"]')).toBeNull()
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('red: the panel on a page page still asks for at least one guide (schema and form)', () => {
    for (const kind of ['page', undefined]) {
      const parsed = sectionSchema('guide_portraits', kind)?.safeParse(EMPTY)
      expect(parsed?.success).toBe(false)
      expect(parsed?.error?.issues.map(i => `${i.path.join('.')}: ${i.message}`)).toEqual(['items: Add at least one guide'])
    }
    const items = (form: Record<string, unknown> | null) => (form?.properties as Record<string, { minItems?: number }>).items
    expect(items(sectionFormSchema('guide_portraits', 'page')).minItems).toBe(1)
    expect(items(sectionFormSchema('guide_portraits', 'experience')).minItems).toBeUndefined()
  })

  it('a list with a guide is still valid on a page page (nothing else changes there)', () => {
    const one = { ...EMPTY, items: [{ guide_id: '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03' }] }
    expect(sectionSchema('guide_portraits', 'page')?.safeParse(one).success).toBe(true)
  })
})
