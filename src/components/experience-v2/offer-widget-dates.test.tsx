// @vitest-environment jsdom
/**
 * "Exact dates" opens the calendar in a pop-up (tj, 2026-11-29). Inline it made the desktop card
 * taller than the screen and pushed "Check availability" off it. The pop-up opens beside the card
 * in the desktop column and under the field elsewhere, and closes on a whole range, Escape or a
 * click outside; the field then shows the range.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react'
import OfferWidget, { type OfferWidgetProps } from './offer-widget'
import { CurrencyProvider } from './currency-context'
import { fixedPage } from './v2-page.fixture'

afterEach(cleanup)

function openExactDates(extra: Partial<OfferWidgetProps> = {}) {
  const page = fixedPage()
  const props: OfferWidgetProps = {
    offerMode: page.offerMode, prices: page.prices, feePct: page.feePct, currency: page.currency,
    maxAnglersPerGuide: page.maxAnglersPerGuide, minDays: page.minDays, maxDays: page.maxDays,
    priceFromCents: page.priceFromCents, priceToCents: page.priceToCents,
    responseSlaHours: page.responseSlaHours, inquiryHref: '#zapytanie', guide: null,
    ...extra,
  }
  render(<CurrencyProvider baseCurrency={page.currency} rates={{}}><OfferWidget {...props} /></CurrencyProvider>)
  fireEvent.click(screen.getByTestId('widget-when-summary'))
  fireEvent.click(screen.getByText('Exact dates'))
}

/** Next month, so no day is in the past: the 1st and 3rd days that can be picked. */
function pickRange() {
  const dialog = screen.getByRole('dialog', { name: 'Pick your dates' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Next month' }))
  const days = within(within(dialog).getByRole('group')).getAllByRole('button').filter(b => !(b as HTMLButtonElement).disabled)
  fireEvent.click(days[0]!)
  fireEvent.click(days[2]!)
}

describe('OfferWidget — exact dates in a pop-up', () => {
  it('"Exact dates" opens the calendar in a pop-up, not in the card', () => {
    openExactDates()
    const dialog = screen.getByRole('dialog', { name: 'Pick your dates' })
    expect(within(dialog).getByTestId('date-range-calendar')).toBeTruthy()
    expect(screen.getAllByTestId('date-range-calendar')).toHaveLength(1)
    expect(screen.getByTestId('widget-dates-trigger').getAttribute('aria-expanded')).toBe('true')
  })

  it('a whole range closes it, and the field shows the range', () => {
    openExactDates()
    pickRange()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('widget-dates-trigger').textContent).toMatch(/^\d{1,2} \w{3} – \d{1,2} \w{3} \d{4}$/)
    expect(screen.getByRole('link', { name: 'Check availability' })).toBeTruthy()
  })

  it('the first click alone keeps it open', () => {
    openExactDates()
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Next month' }))
    fireEvent.click(within(within(dialog).getByRole('group')).getAllByRole('button').find(b => !(b as HTMLButtonElement).disabled)!)
    expect(screen.queryByRole('dialog')).not.toBeNull()
  })

  it('Escape and a click outside close it; the field opens it again', () => {
    openExactDates()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByTestId('widget-dates-trigger'))
    expect(screen.queryByRole('dialog')).not.toBeNull()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('beside the card in the desktop column, under the field elsewhere', () => {
    openExactDates({ calendarBeside: true })
    expect(screen.getByTestId('widget-dates-popover').getAttribute('data-placement')).toBe('beside')
    cleanup()
    openExactDates()
    expect(screen.getByTestId('widget-dates-popover').getAttribute('data-placement')).toBe('below')
  })
})
