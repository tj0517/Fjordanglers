// @vitest-environment jsdom
/**
 * "Check availability" stays on screen in the desktop column (tj, 2026-11-29): with the exact-dates
 * calendar open the card runs past the bottom of the screen, so the CTA is sticky to the bottom of
 * the screen. Only the desktop column pins it — the in-page widget on mobile keeps it in the flow.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, screen } from '@testing-library/react'
import OfferWidget, { type OfferWidgetProps } from './offer-widget'
import { CurrencyProvider } from './currency-context'
import { fixedPage } from './v2-page.fixture'

afterEach(cleanup)

function renderWidget(extra: Partial<OfferWidgetProps> = {}) {
  const page = fixedPage()
  const props: OfferWidgetProps = {
    offerMode: page.offerMode, prices: page.prices, feePct: page.feePct, currency: page.currency,
    maxAnglersPerGuide: page.maxAnglersPerGuide, minDays: page.minDays, maxDays: page.maxDays,
    priceFromCents: page.priceFromCents, priceToCents: page.priceToCents,
    responseSlaHours: page.responseSlaHours, inquiryHref: '#zapytanie', guide: null,
    ...extra,
  }
  render(<CurrencyProvider baseCurrency={page.currency} rates={{}}><OfferWidget {...props} /></CurrencyProvider>)
  return screen.getByRole('link', { name: 'Check availability' }).parentElement as HTMLElement
}

describe('OfferWidget — pinned CTA', () => {
  it('pinCta: the CTA sticks to the bottom of the screen, on a cream strip', () => {
    const wrap = renderWidget({ pinCta: true })
    expect(wrap.style.position).toBe('sticky')
    expect(wrap.style.bottom).toBe('0px')
    expect(wrap.style.background).not.toBe('')
  })

  it('without pinCta (the mobile in-page widget): the CTA stays in the flow', () => {
    const wrap = renderWidget()
    expect(wrap.style.position).toBe('')
  })
})
