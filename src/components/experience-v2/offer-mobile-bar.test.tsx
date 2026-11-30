// @vitest-environment jsdom
/**
 * FA-1.99 — the mobile bottom bar. It has no fields, so its CTA opens the form at step 1 like
 * the hero CTA (D4); before, it handed over the card's untouched defaults, which passed step 1
 * and dropped the visitor on step 2. The desktop card keeps handing over what was picked in it.
 *
 * Also: the bar is out of sight at the top of the page, while S14 `#zapytanie` is on screen at
 * all, and while the form is open; step 1 of the form carries the WhatsApp line on a phone (D5).
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, cleanup, screen, fireEvent, within, act } from '@testing-library/react'
import type { ExperienceV2 } from '@/lib/supabase/queries'
import { ExperienceFunnelProvider } from '@/components/analytics/experience-funnel'
import { InquiryWizardProvider, type InquiryWizardPage } from '@/components/inquiry-wizard/inquiry-wizard'
import OfferWidget, { type OfferWidgetProps } from './offer-widget'
import OfferMobileBar from './offer-mobile-bar'
import { CurrencyProvider } from './currency-context'
import { customPage, fixedPage } from './v2-page.fixture'

const WHATSAPP = 'https://wa.me/000?text=hi'

// jsdom has no IntersectionObserver: this one lets a test say whether S14 is on screen.
let reportS14: (onScreen: boolean) => void = () => {}
class FakeIntersectionObserver {
  constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() { reportS14 = onScreen => this.callback([{ isIntersecting: onScreen }]) }
  disconnect() {}
}

beforeEach(() => {
  window.sessionStorage.clear()
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.getElementById('zapytanie')?.remove()
  window.scrollY = 0
})

function scrollTo(y: number) {
  act(() => {
    window.scrollY = y
    window.dispatchEvent(new Event('scroll'))
  })
}

function renderPage(page: ExperienceV2, { whatsappUrl = WHATSAPP as string | null } = {}) {
  // The anchor S14 renders on the real page: the bar looks for it on mount.
  const s14 = document.createElement('section')
  s14.id = 'zapytanie'
  document.body.appendChild(s14)

  const widget: OfferWidgetProps = {
    offerMode: page.offerMode, prices: page.prices, feePct: page.feePct, currency: page.currency,
    maxAnglersPerGuide: page.maxAnglersPerGuide, minDays: page.minDays, maxDays: page.maxDays,
    priceFromCents: page.priceFromCents, priceToCents: page.priceToCents,
    responseSlaHours: page.responseSlaHours, inquiryHref: '#zapytanie', guide: null, whatsappUrl,
  }
  const wizardPage: InquiryWizardPage = {
    experiencePageId: page.id, experienceName: page.experienceName, country: page.country,
    responseSlaHours: page.responseSlaHours, licenseUrl: null, offerMode: page.offerMode,
    currency: page.currency, fromTotalCents: page.offerMode === 'fixed' ? 150000 : null,
    priceFromCents: page.priceFromCents, priceToCents: page.priceToCents, minDays: page.minDays,
    maxDays: page.maxDays, maxAnglersPerGuide: page.maxAnglersPerGuide, whatsappUrl,
  }

  return render(
    <ExperienceFunnelProvider version={2} slug="seed-backcountry-day" sections={{}}>
      <CurrencyProvider baseCurrency={page.currency} rates={{ EUR: 0.55 }}>
        <InquiryWizardProvider page={wizardPage}>
          <aside data-testid="desktop-column"><OfferWidget {...widget} /></aside>
          <OfferMobileBar><OfferWidget {...widget} compact /></OfferMobileBar>
        </InquiryWizardProvider>
      </CurrencyProvider>
    </ExperienceFunnelProvider>,
  )
}

const bar      = () => screen.getByTestId('offer-mobile-bar')
const progress = () => screen.getByTestId('wizard-progress').textContent

/** Past the hero, where the bar is shown (it is aria-hidden above), then its CTA. */
function clickBar(name: string) {
  scrollTo(1500)
  fireEvent.click(within(bar()).getByRole('link', { name }))
}

describe('the bar opens the form at step 1 (D4)', () => {
  it('fixed page: "Check availability" in the bar → Step 1 of 3, the trip', () => {
    renderPage(fixedPage())
    clickBar('Check availability')
    expect(progress()).toBe('Step 1 of 3')
    expect(screen.getByTestId('wizard-step-1')).toBeTruthy()
  })

  it('custom page: "Plan your trip" in the bar → Step 1 of 3', () => {
    renderPage(customPage())
    clickBar('Plan your trip')
    expect(progress()).toBe('Step 1 of 3')
    expect(screen.getByTestId('wizard-step-1')).toBeTruthy()
  })

  it('the desktop card still hands over its trip and opens at step 2, as before', () => {
    renderPage(fixedPage())
    fireEvent.click(within(screen.getByTestId('desktop-column')).getByRole('link', { name: 'Check availability' }))
    expect(progress()).toBe('Step 2 of 3')
  })

  it('a bar click is form_open and step 1 in the funnel, exactly once', () => {
    const gtag = vi.fn()
    vi.stubGlobal('gtag', gtag)
    renderPage(fixedPage())
    clickBar('Check availability')

    const calls = gtag.mock.calls as [string, string, Record<string, unknown>][]
    expect(calls.filter(([, a]) => a === 'form_open')).toHaveLength(1)
    expect(calls.filter(([, a]) => a === 'form_step').map(([, , p]) => p.step)).toEqual(['trip'])
  })
})

describe('the bar in the page currency, price only on a custom page (D5, D6)', () => {
  it('no currency switch in the bar, the amount in the page currency', () => {
    renderPage(fixedPage())
    expect(within(bar()).queryByTestId('currency-picker')).toBeNull()
    expect(bar().textContent).toContain('from NZ$1,080')
    expect(bar().textContent).toContain('free inquiry · 24 h')
  })

  it('custom: the range and the CTA, no second line', () => {
    renderPage(customPage())
    expect(bar().textContent).toBe('€450.50–€3,200Plan your trip')
  })
})

describe('when the bar is out of sight', () => {
  it('at the top of the page; past the hero it shows', () => {
    renderPage(fixedPage())
    expect(bar().getAttribute('data-visible')).toBe('false')
    expect(bar().getAttribute('aria-hidden')).toBe('true')
    scrollTo(601)
    expect(bar().getAttribute('data-visible')).toBe('true')
  })

  it('while any of S14 is on screen', () => {
    renderPage(fixedPage())
    scrollTo(4000)
    act(() => reportS14(true))
    expect(bar().getAttribute('data-visible')).toBe('false')
    act(() => reportS14(false))
    expect(bar().getAttribute('data-visible')).toBe('true')
  })

  it('while the form is open', () => {
    renderPage(fixedPage())
    clickBar('Check availability')
    expect(bar().getAttribute('data-visible')).toBe('false')
    fireEvent.click(screen.getByLabelText('Close'))
    expect(bar().getAttribute('data-visible')).toBe('true')
  })
})

describe('WhatsApp under step 1 of the form, on a phone (D5)', () => {
  it('step 1 shows the card\'s WhatsApp line, hidden from md up; step 2 does not', () => {
    renderPage(fixedPage())
    clickBar('Check availability')
    const wizard = screen.getByTestId('inquiry-wizard')
    const line = within(wizard).getByTestId('whatsapp-line')
    expect(line.className).toContain('md:hidden')
    expect(within(line).getByRole('link', { name: 'Write to us on WhatsApp' }).getAttribute('href')).toBe(WHATSAPP)

    // Nothing was handed over from the bar: step 1 wants its month before "Next" moves on.
    fireEvent.click(within(wizard).getAllByRole('radio', { name: /\d{4}/ })[0]!)
    fireEvent.click(screen.getByTestId('wizard-next'))
    expect(progress()).toBe('Step 2 of 3')
    expect(within(wizard).queryByTestId('whatsapp-line')).toBeNull()
  })

  it('no line when the page has no WhatsApp link', () => {
    renderPage(fixedPage(), { whatsappUrl: null })
    clickBar('Check availability')
    expect(within(screen.getByTestId('inquiry-wizard')).queryByTestId('whatsapp-line')).toBeNull()
  })
})
