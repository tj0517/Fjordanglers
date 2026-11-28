// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))

import { SiteFooter } from '../footer'

afterEach(cleanup)

/** The footer's Journal column opens the blog list filtered to each category (FA-1.97 reads `?category=`). */
describe('SiteFooter — Journal column', () => {
  it('links each topic to /blog?category=<topic>', () => {
    render(<SiteFooter />)
    const hrefs = ['Regulations', 'Seasons', 'Species', 'Planning'].map(label =>
      screen.getByRole('link', { name: label }).getAttribute('href'))
    expect(hrefs).toEqual([
      '/blog?category=regulations',
      '/blog?category=seasons',
      '/blog?category=species',
      '/blog?category=planning',
    ])
  })
})

/** "Become a guide" and "For guides" lead to /for-guides (tj, 2026-11-28). */
describe('SiteFooter — for guides', () => {
  it('"Become a guide" next to "Plan your trip", and "For guides" in the FjordAnglers column → /for-guides', () => {
    render(<SiteFooter />)
    expect(screen.getByRole('link', { name: 'Plan your trip' }).getAttribute('href')).toBe('/trips')
    expect(screen.getByRole('link', { name: 'Become a guide' }).getAttribute('href')).toBe('/for-guides')
    expect(screen.getByRole('link', { name: 'For guides' }).getAttribute('href')).toBe('/for-guides')
  })
})
