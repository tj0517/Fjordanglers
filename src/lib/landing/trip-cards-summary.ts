/**
 * What a page's trip cards add up to, for the one card that stands for the page on /trips (tj
 * 2026-12-14, after FA-7.09: "the other cards have the price and the species; Iceland should too").
 * Every word comes from the page's own visible `trip_cards` sections in the panel, in their order:
 *   species  each card's species line split at commas, a name once (case ignored), first spelling wins
 *   price    the lowest "from" price among the cards, with that card's unit ("/ 2 anglers"); prices in
 *            different currencies are not compared — only the currency of the first priced card counts
 * Items are read leniently (raw JSON): a malformed item adds nothing.
 */
import { mergeSpecies } from './form-species'

export type TripCardsPrice = { cents: number; currency: string; unit: string | null }
export type TripCardsSummary = { species: string[]; price: TripCardsPrice | null }

function record(item: unknown): Record<string, unknown> | null {
  return item != null && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** `sections`: each visible trip_cards section's `items`, in page order. */
export function tripCardsSummary(sections: readonly unknown[]): TripCardsSummary {
  const items = sections.flatMap(s => (Array.isArray(s) ? s : [])).map(record).filter(i => i != null)

  const species = mergeSpecies(items.map(i => (text(i.species) ?? '').split(',').map(n => n.trim()).filter(n => n !== '')))

  const priced = items.flatMap(i => {
    const cents = i.price_from_cents
    const currency = text(i.currency)
    if (typeof cents !== 'number' || !Number.isInteger(cents) || cents <= 0 || currency == null) return []
    return [{ cents, currency, unit: text(i.price_unit) }]
  })
  const currency = priced[0]?.currency
  const price = priced
    .filter(p => p.currency === currency)
    .reduce<TripCardsPrice | null>((low, p) => (low == null || p.cents < low.cents ? p : low), null)

  return { species, price }
}
