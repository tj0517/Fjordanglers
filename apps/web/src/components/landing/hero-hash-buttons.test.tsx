// @vitest-environment jsdom
/**
 * tj 2026-12-09 — the hub's hero buttons: "Get my suggestion" (#suggest) must open the suggestion
 * form, as "Suggest a trip" in the CTA band does. The form opens on `hashchange`; Next's Link
 * handles a click itself and changes the hash with pushState, which fires none — so the button,
 * drawn as a Link, scrolled nowhere and opened nothing (seen in the browser). `next/link` is
 * modelled here as it behaves in the app (preventDefault + pushState), because jsdom with no
 * router lets the click through as a plain link and would hide the bug.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { AnchorHTMLAttributes } from 'react'
import type { LandingPage, LandingSection } from '@fa/db/shared/landing/page'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a {...rest} href={href} data-next-link="" onClick={e => { e.preventDefault(); window.history.pushState(null, '', href) }}>{children}</a>
  ),
}))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/lib/gtag', () => ({ trackSubmitLeadForm: vi.fn() }))

import LandingPageView from './landing-page-view'

afterEach(() => { cleanup(); window.location.hash = '' })

const suggestion: LandingSection = {
  id: 's1', type: 'suggestion', position: 1, visible: true, background: 'grain',
  eyebrow: null, heading: 'Let a local guide pick the trip for you', subtitle: null, body: null, photos: [],
  items: [{ button_label: 'Get my suggestion', button_note: null, benefits: [{ icon: 'clock', title: 'Soon', text: null }] }],
}

const PAGE: LandingPage = {
  id: 'p1', hubSlug: 'iceland', slug: 'trips', metaTitle: 't', metaDescription: 'd', h1: 'Fly fishing in Iceland with local guides',
  heroDescription: null, heroGallery: [], heroStyle: 'full_bleed',
  cta: { label: 'Get my suggestion', href: '#suggest' }, cta2: { label: 'Meet the guides', href: '#guides' },
  visible: false, updatedAt: '2026-12-09T00:00:00Z', sections: [suggestion],
  refs: { guides: {}, offers: {}, testimonial: null, waters: [], species: [] },
}

describe('the hub hero\'s buttons', () => {
  it('"Get my suggestion" (#suggest) opens the suggestion form; both are plain in-page links', async () => {
    render(<LandingPageView page={PAGE} />)
    const hero = screen.getByTestId('hero-buttons')
    expect([...hero.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href'), a.getAttribute('target'), a.hasAttribute('data-next-link')]))
      .toEqual([['Get my suggestion', '#suggest', null, false], ['Meet the guides', '#guides', null, false]])
    expect(screen.queryByTestId('suggestion-form')).toBeNull()
    fireEvent.click(within(hero).getByText('Get my suggestion'))
    await waitFor(() => expect(screen.getByTestId('suggestion-form')).toBeTruthy())
  })
})
