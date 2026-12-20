/**
 * The amounts of an offer drafted on the inquiry card (FA-A.26) — pure, integers only. Every amount
 * goes through `splitGuidePrice()` (FA-A.10: the guide gets the price −10%, the client pays +20%, the FA
 * deposit is the difference); this file only decides which price goes in, and what a person's change of
 * the client price does.
 *
 *   • An entry for a whole trip of exactly this length: its price.
 *   • A day price (an entry of 1 day): the price × the days of the trip.
 *   • No usable entry: the guide's price for the whole trip that a person typed. It stays in the offer.
 *   • A client price a person changed: the guide keeps the same amount and the deposit moves by the
 *     difference (tj, 2026-12-20). A deposit of zero or less is refused.
 */
import { splitGuidePrice, type GuidePriceSplit } from '@fa/db/shared/guides/price'

/** The price-list entry an offer can use, as it is stored. */
export interface UsableEntry {
  id:        string
  guideId:   string
  name:      string
  areaId:    string | null
  currency:  string
  days:      number
  state:     string
  validFrom: string | null
  validTo:   string | null
  prices:    { anglers: number; priceCents: number }[]
}

export type PriceBasis =
  /** An entry of the price list; `priceCents` is its price for the number of anglers of the trip. */
  | { kind: 'entry'; priceCents: number; entryDays: number }
  /** The guide's price for the whole trip, typed by a person. */
  | { kind: 'typed'; priceCents: number }

export class OfferPriceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OfferPriceError'
  }
}

/** The price the guide's rule is applied to, for the whole trip. Null: this entry cannot price this trip. */
export function tripBasisCents(basis: PriceBasis, tripDays: number): number | null {
  if (!Number.isSafeInteger(tripDays) || tripDays < 1) return null
  if (basis.kind === 'typed') return basis.priceCents
  if (basis.entryDays === tripDays) return basis.priceCents
  if (basis.entryDays === 1) return basis.priceCents * tripDays
  return null
}

/**
 * Client price, deposit and the guide's amount. `clientCents`: a client price a person typed instead of
 * the computed one; the guide's amount does not change with it.
 */
export function offerAmounts(basis: PriceBasis, tripDays: number, clientCents?: number | null): GuidePriceSplit {
  const tripCents = tripBasisCents(basis, tripDays)
  if (tripCents == null) {
    throw new OfferPriceError(`This entry is for ${basis.kind === 'entry' ? basis.entryDays : '?'} days and cannot price a trip of ${tripDays} days.`)
  }
  const split = splitGuidePrice(tripCents)
  if (clientCents == null || clientCents === split.clientCents) return split
  if (!Number.isSafeInteger(clientCents) || clientCents <= split.guideCents) {
    throw new OfferPriceError('The client price must be more than the guide\'s amount, so that a deposit is left.')
  }
  return { guideCents: split.guideCents, clientCents, depositCents: clientCents - split.guideCents }
}

/** An entry counts when it is confirmed and valid on the first day of the trip; without a date only an entry without dates counts. */
export function entryValidOn(entry: Pick<UsableEntry, 'state' | 'validFrom' | 'validTo'>, tripDate: string | null): boolean {
  if (entry.state !== 'confirmed') return false
  if (entry.validFrom == null && entry.validTo == null) return true
  if (tripDate == null) return false
  return (entry.validFrom == null || entry.validFrom <= tripDate) && (entry.validTo == null || tripDate <= entry.validTo)
}

export interface PricedEntry {
  entry:      UsableEntry
  priceCents: number
}

/**
 * The entry that prices the trip, starting from the one chosen (by the AI or a person): it must be
 * usable on the trip date and have a price for this number of anglers. A day entry gives way to the one
 * usable entry of the same guide, area and currency that covers exactly the trip's days, when there is
 * exactly one; two such entries are not a certain match and the day price stays. Null: no confirmed
 * price — a person types one.
 */
export function priceFromList(
  entries: readonly UsableEntry[],
  chosenId: string,
  trip: { anglers: number; days: number; date: string | null },
): PricedEntry | null {
  const priceOf = (e: UsableEntry) => e.prices.find(p => p.anglers === trip.anglers)?.priceCents ?? null
  const usable = (e: UsableEntry) => entryValidOn(e, trip.date) && priceOf(e) != null
  const priced = (e: UsableEntry): PricedEntry | null => {
    const priceCents = priceOf(e)
    return priceCents == null ? null : { entry: e, priceCents }
  }

  const chosen = entries.find(e => e.id === chosenId)
  if (chosen == null || !usable(chosen)) return null
  if (chosen.days === trip.days) return priced(chosen)
  if (chosen.days !== 1) return null
  const wholeTrip = trip.days > 1
    ? entries.filter(e => e.id !== chosen.id && e.guideId === chosen.guideId && e.days === trip.days
        && e.areaId === chosen.areaId && e.currency === chosen.currency && usable(e))
    : []
  return priced(wholeTrip.length === 1 ? wholeTrip[0] : chosen)
}
