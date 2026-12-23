/**
 * The client price of a location, worked out from its guides' price lists (FA-A.17) — pure, no I/O.
 * One line per entry name, area, trip length, currency and number of anglers, never mixed; each from the
 * lowest to the highest client price (`splitGuidePrice`) across the guides.
 */
import { splitGuidePrice } from '../guides/price'

export interface PricedEntry {
  name:     string
  /** The guide's own area the price is pinned to; null = all areas. */
  area:     string | null
  currency: string
  days:     number
  state:    string
  /** YYYY-MM-DD; null = no end. */
  validTo:  string | null
  prices:   { anglers: number; priceCents: number }[]
}

export interface PriceLine {
  name:      string
  area:      string | null
  currency:  string
  days:      number
  anglers:   number
  fromCents: number
  toCents:   number
}

/** `today` as YYYY-MM-DD: an entry is good on its last day and expired after it. */
export function clientPriceLines(entries: PricedEntry[], today: string): PriceLine[] {
  const lines = new Map<string, PriceLine>()
  for (const { name, area, currency, days, state, validTo, prices } of entries) {
    if (state !== 'confirmed' || (validTo != null && validTo < today)) continue
    for (const { anglers, priceCents } of prices) {
      const { clientCents } = splitGuidePrice(priceCents)
      const same = JSON.stringify([days, name.trim().toLowerCase(), area?.trim().toLowerCase() ?? null, currency, anglers])
      const line = lines.get(same)
      if (line == null) lines.set(same, { name: name.trim(), area, currency, days, anglers, fromCents: clientCents, toCents: clientCents })
      else {
        line.fromCents = Math.min(line.fromCents, clientCents)
        line.toCents = Math.max(line.toCents, clientCents)
      }
    }
  }
  return [...lines.values()].sort((a, b) =>
    a.days - b.days || a.name.localeCompare(b.name) || (a.area ?? '').localeCompare(b.area ?? '')
    || a.currency.localeCompare(b.currency) || a.anglers - b.anglers)
}
