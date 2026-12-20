// @vitest-environment jsdom
/**
 * Design pass 2, batch 7 (tj 2026-12-09) — the hero style of a page built from sections
 * (`landing_pages.hero_style`, /admin/pages → "Hero style"): `gallery` keeps the trip pages' hero;
 * `full_bleed` draws the country hub's hero (site/photo-hero) with the first hero photo at its crop
 * point, the H1, the description and the page's buttons — no breadcrumb, no back button, no gallery.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, screen, within } from '@testing-library/react'
import { landingPageFromRows, type LandingPage } from '@fa/db/shared/landing/page'
import { landingPageColumns, landingPagePayloadSchema } from '@fa/db/shared/landing/editor'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/lib/gtag', () => ({ trackSubmitLeadForm: vi.fn() }))

import LandingPageView from './landing-page-view'

afterEach(cleanup)

const PHOTO = { path: 'pages/trips/canyon.jpg', alt: 'A canyon river', focus: '30% 70%', url: 'https://example.test/canyon.jpg' }
const SECOND = { path: 'pages/trips/lake.jpg', alt: 'A lake', focus: '50% 50%', url: 'https://example.test/lake.jpg' }

function page(over: Partial<LandingPage> = {}): LandingPage {
  return {
    id: 'p1', hubSlug: 'iceland', slug: 'trips', metaTitle: 't', metaDescription: 'd', h1: 'Fly fishing in Iceland with local guides',
    heroDescription: 'Brown trout, Arctic char and Atlantic salmon.', heroGallery: [PHOTO, SECOND],
    cta: { label: 'Plan your trip', href: '#ask' }, cta2: null, backHref: '/iceland',
    visible: true, updatedAt: '2026-12-09T00:00:00Z', sections: [], refs: { guides: {}, offers: {}, testimonial: null, waters: [] }, ...over,
  }
}

describe('hero style — full-bleed (the country hub\'s hero)', () => {
  it('red: the first hero photo is the background at its crop point; H1, description and the button sit on it', () => {
    const { container } = render(<LandingPageView page={page({ heroStyle: 'full_bleed' })} />)
    const hero = container.querySelector('section[data-block="hero"]#page-hero')!
    expect(hero).toBeTruthy()
    const img = hero.querySelector('img')!
    expect(img.getAttribute('src')).toContain('canyon.jpg')
    expect((img as HTMLImageElement).style.objectPosition).toBe('30% 70%')
    const content = within(screen.getByTestId('hero-full-bleed'))
    const h1 = content.getByRole('heading', { level: 1 })
    expect(h1.textContent).toBe('Fly fishing in Iceland with local guides')
    // The H1 is the site's background colour (#F3EDE4), not white.
    expect(h1.style.color).toBe('rgb(243, 237, 228)')
    expect(content.getByText('Brown trout, Arctic char and Atlantic salmon.')).toBeTruthy()
    expect(within(screen.getByTestId('hero-buttons')).getAllByRole('link').map(a => a.textContent)).toEqual(['Plan your trip'])
    // Not the trip pages' hero: no breadcrumb, no "← Iceland", no 1 + 4 gallery.
    expect(container.querySelector('nav[aria-label="Breadcrumb"]')).toBeNull()
    expect(screen.queryByTestId('hero-back')).toBeNull()
    expect(screen.queryByTestId('hero-gallery')).toBeNull()
    expect(container.querySelectorAll('h1')).toHaveLength(1)
  })

  it('no button set in /admin → no button; no description → no paragraph; the second button when set', () => {
    render(<LandingPageView page={page({ heroStyle: 'full_bleed', cta: null, heroDescription: null })} />)
    expect(screen.queryByTestId('hero-buttons')).toBeNull()
    expect(screen.getByTestId('hero-full-bleed').querySelector('p')).toBeNull()
    cleanup()
    render(<LandingPageView page={page({ heroStyle: 'full_bleed', cta2: { label: 'Book a call', href: 'https://cal.example/fa' } })} />)
    expect(within(screen.getByTestId('hero-buttons')).getAllByRole('link').map(a => a.textContent)).toEqual(['Plan your trip', 'Book a call'])
  })

  it('no hero photo → the navy frame, still no gallery', () => {
    const { container } = render(<LandingPageView page={page({ heroStyle: 'full_bleed', heroGallery: [] })} />)
    expect(container.querySelector('#page-hero img')).toBeNull()
    expect(screen.getByTestId('hero-full-bleed')).toBeTruthy()
  })

  it('gallery (the default) keeps the trip pages\' hero', () => {
    const { container } = render(<LandingPageView page={page()} />)
    expect(screen.queryByTestId('hero-full-bleed')).toBeNull()
    expect(screen.getByTestId('hero-gallery')).toBeTruthy()
    expect(screen.getByTestId('hero-back').getAttribute('href')).toBe('/iceland')
    expect(container.querySelector('header#page-hero')).toBeTruthy()
  })
})

describe('hero style — the page setting', () => {
  const base = { metaTitle: 'T', metaDescription: 'D', h1: 'H', heroDescription: '', heroGallery: [], ctaLabel: '', ctaHref: '', visible: false }

  it('absent = gallery; full_bleed is saved as is', () => {
    expect(landingPageColumns(landingPagePayloadSchema.parse(base)).hero_style).toBe('gallery')
    expect(landingPageColumns(landingPagePayloadSchema.parse({ ...base, heroStyle: 'full_bleed' })).hero_style).toBe('full_bleed')
  })

  it('red: an unknown style is refused (as CHECK landing_pages_hero_style_check)', () => {
    const r = landingPagePayloadSchema.safeParse({ ...base, heroStyle: 'carousel' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.path).toEqual(['heroStyle'])
  })

  it('the row maps to the page; anything but full_bleed reads as gallery', () => {
    const row = (hero_style: string): Parameters<typeof landingPageFromRows>[0] => ({
      id: 'p1', hub_slug: 'iceland', slug: 'trips', meta_title: 't', meta_description: 'd', h1: 'h', hero_description: null,
      hero_gallery: [], cta_label: null, cta_href: null, cta2_label: null, cta2_href: null, back_href: null, hero_style, visible: true,
      created_at: '2026-12-09T00:00:00Z', updated_at: '2026-12-09T00:00:00Z',
    })
    expect(landingPageFromRows(row('full_bleed'), [], 'http://localhost:54321').heroStyle).toBe('full_bleed')
    expect(landingPageFromRows(row('gallery'), [], 'http://localhost:54321').heroStyle).toBe('gallery')
  })
})
