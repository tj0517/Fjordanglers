// @vitest-environment jsdom
/**
 * tj 2026-12-09 — "Get my suggestion" on /iceland/trips is folded by default:
 *   - on load only the block shows (heading, benefits, button); the steps are not there;
 *   - the button unfolds the form in the same card, from step 1, with aria-expanded / aria-controls,
 *     and the focus goes to the first field;
 *   - "Close" folds it back, keeping what was typed (until a reload);
 *   - a link to #suggest unfolds it, also when the hash already is #suggest;
 *   - after sending it stays unfolded with the thank-you.
 */
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import type { LandingPage, LandingSection } from '@fa/db/shared/landing/page'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/lib/gtag', () => ({ trackSubmitLeadForm: vi.fn() }))

import LandingPageView from './landing-page-view'
import { loadPhoneField } from '@/lib/forms/phone'

// The phone field is fetched on demand; here it is loaded before the forms are drawn (its plain stand-in: phone-field.test.tsx).
beforeAll(() => loadPhoneField())

const suggestion: LandingSection = {
  id: 's1', type: 'suggestion', position: 1, visible: true, background: 'grain',
  eyebrow: 'Not sure which trip?', heading: 'Let a local guide pick the trip for you', subtitle: null, body: null, photos: [],
  items: [{ button_label: 'Get my suggestion', button_note: '4 questions · about a minute', benefits: [
    { icon: 'clock', title: 'A suggestion soon', text: null }, { icon: 'list', title: 'Guide, water and price', text: null }, { icon: 'check', title: 'Free', text: null },
  ] }],
}
const band: LandingSection = {
  id: 's2', type: 'cta_band', position: 2, visible: true, background: 'salmon_band',
  eyebrow: null, heading: 'Still not sure?', subtitle: null, body: null, photos: [], items: [{ label: 'Suggest a trip', href: '#suggest' }],
}

const PAGE: LandingPage = {
  id: 'p1', hubSlug: 'iceland', slug: 'trips', metaTitle: 't', metaDescription: 'd', h1: 'Fly fishing in Iceland',
  heroDescription: null, heroGallery: [], cta: null, cta2: null,
  visible: false, updatedAt: '2026-12-09T00:00:00Z', sections: [suggestion, band],
  refs: { guides: {}, offers: {}, testimonial: null, waters: [], species: [] },
}

beforeEach(() => {
  // Reduced motion: no animation delay to wait for.
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/') })

const button = () => screen.getByTestId('suggestion-open')
const panel = () => screen.getByTestId('suggestion-panel')
const form = () => screen.getByTestId('suggestion-form')

describe('"Get my suggestion" — folded by default', () => {
  it('on load: the block only; the panel is folded, out of reach, and named by the button', () => {
    render(<LandingPageView page={PAGE} />)
    expect(screen.getByText('Let a local guide pick the trip for you')).toBeTruthy()
    expect(button().getAttribute('aria-expanded')).toBe('false')
    expect(button().getAttribute('aria-controls')).toBe(panel().id)
    expect(panel().hasAttribute('inert')).toBe(true)
    expect(panel().style.gridTemplateRows).toBe('0fr')
    expect(screen.queryByTestId('suggestion-form')).toBeNull()
  })

  it('the button unfolds it from step 1 and puts the focus on the first field', async () => {
    render(<LandingPageView page={PAGE} />)
    fireEvent.click(button())
    expect(button().getAttribute('aria-expanded')).toBe('true')
    expect(panel().hasAttribute('inert')).toBe(false)
    expect(panel().style.gridTemplateRows).toBe('1fr')
    expect(form().getAttribute('data-step')).toBe('1')
    await waitFor(() => expect(document.activeElement).toBe(form().querySelector('[data-form-step="1"] input:checked')))
  })

  it('"Close" folds it, back to the button; what was typed is still there when it opens again, from step 1', async () => {
    render(<LandingPageView page={PAGE} />)
    fireEvent.click(button())
    fireEvent.click(within(form()).getByLabelText('2–3 days'))
    fireEvent.change(within(form()).getByLabelText(/How many anglers/), { target: { value: '3' } })
    fireEvent.click(within(form()).getByTestId('suggestion-close'))
    expect(button().getAttribute('aria-expanded')).toBe('false')
    expect(panel().hasAttribute('inert')).toBe(true)
    expect(document.activeElement).toBe(button())

    fireEvent.click(button())
    expect(form().getAttribute('data-step')).toBe('1')
    expect((within(form()).getByLabelText('2–3 days') as HTMLInputElement).checked).toBe(true)
    expect((within(form()).getByLabelText(/How many anglers/) as HTMLInputElement).value).toBe('3')
  })

  it('a link to #suggest unfolds it — also when the URL already ends in #suggest', async () => {
    render(<LandingPageView page={PAGE} />)
    act(() => {
      window.location.hash = '#suggest'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(button().getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(within(form()).getByTestId('suggestion-close'))
    expect(button().getAttribute('aria-expanded')).toBe('false')
    // Close takes the hash off, so the band's link is a change again; and a click on it opens anyway.
    expect(window.location.hash).toBe('')
    window.history.replaceState(null, '', '#suggest')
    fireEvent.click(screen.getByText('Suggest a trip'))
    expect(button().getAttribute('aria-expanded')).toBe('true')
  })

  it('after sending it stays unfolded, with the thank-you', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'i1', status: 'new' }), { status: 201 }))
    render(<LandingPageView page={PAGE} />)
    fireEvent.click(button())
    const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1))
    const month = next.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
    fireEvent.click(within(within(form()).getByTestId('month-grid')).getAllByText(month)[0]!)
    fireEvent.click(within(form()).getByLabelText('2–3 days'))
    fireEvent.change(within(form()).getByLabelText(/How many anglers/), { target: { value: '2' } })
    const cont = () => fireEvent.click(within(form()).getByTestId('form-steps-continue'))
    cont(); cont()
    fireEvent.change(within(form()).getByLabelText(/Your name/), { target: { value: 'Ann Angler' } })
    fireEvent.change(within(form()).getByLabelText(/E-mail/), { target: { value: 'ann@example.com' } })
    fireEvent.change(within(form()).getByLabelText(/^Phone/), { target: { value: '+44 7400 123456' } })
    await act(async () => { cont() })
    await screen.findByTestId('suggestion-done')
    expect(button().getAttribute('aria-expanded')).toBe('true')
    expect(panel().hasAttribute('inert')).toBe(false)
  })
})
