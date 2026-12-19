/**
 * The one price rule of the guide price list (tj, 2026-12-17; FA-A.10) — pure, no I/O.
 *
 * A price-list price P is the amount FA deducts 10% from and adds 20% to:
 *   to the guide  = P − 10%
 *   client price  = P + 20%
 *   FA deposit    = client price − to the guide
 *
 * The deposit is the difference, never a third rounding, so guide + deposit = client to the cent.
 * A half cent is rounded up in both percentages. Not the website's rule: experience pages still
 * use `../pricing/experience-price` (docs/deferred-tasks.md, FA-A.10).
 */

export interface GuidePriceSplit {
  guideCents:   number
  clientCents:  number
  depositCents: number
}

/** `percent`% of a whole number of cents, half a cent up, in integers only. */
function percentOf(cents: number, percent: number): number {
  return Math.floor((cents * percent + 50) / 100)
}

/** Amounts in integer minor units; the currency stays with the price-list entry. */
export function splitGuidePrice(priceCents: number): GuidePriceSplit {
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0 || !Number.isSafeInteger(priceCents * 20)) {
    throw new RangeError(`A price must be a positive whole number of minor units, got ${priceCents}`)
  }
  const guideCents = priceCents - percentOf(priceCents, 10)
  const clientCents = priceCents + percentOf(priceCents, 20)
  return { guideCents, clientCents, depositCents: clientCents - guideCents }
}
