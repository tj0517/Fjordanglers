/**
 * The "from" price of an offer that has no price of its own, read from its page in the panel, for its card on
 * the home page and the hubs (tj, 2026-12-30). A page with a price box (`offer_summary`) says its price there,
 * also when the box is empty ("Price on request"). A page without one lists its trips in its first `trip_cards`
 * section: the lowest of those. Later `trip_cards` sections lead to other pages, so their prices are not this page's.
 */
import { formatCents } from '../format-price'
import { tripCardsSummary, type TripCardsPrice } from './trip-cards-summary'

/** `sections`: the page's visible sections, in page order; other types than the two are ignored. */
export function offerPagePrice(sections: readonly { type: string; items: unknown }[]): TripCardsPrice | null {
  const own = sections.find(s => s.type === 'offer_summary') ?? sections.find(s => s.type === 'trip_cards')
  return own == null ? null : tripCardsSummary([own.items]).price
}

/** "from NZ$3,360 / 2 anglers" — as the page's region card on /trips prints it. */
export function pagePriceText({ cents, currency, unit }: TripCardsPrice): string {
  return `from ${formatCents(cents, currency)}${unit == null ? '' : ` ${unit}`}`
}
