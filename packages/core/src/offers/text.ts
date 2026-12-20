/** How the offer of the card reads (FA-A.26) — pure, for the card and for the payment page text alike. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "10–12 Feb 2027", "28 Feb – 2 Mar 2027", "10 Feb 2027"; null without a date. */
export function tripDatesText(from: string | null, to: string | null): string | null {
  if (from == null) return null
  const [y1, m1, d1] = from.split('-').map(Number)
  if (to == null || to === from) return `${d1} ${MONTHS[m1 - 1]} ${y1}`
  const [y2, m2, d2] = to.split('-').map(Number)
  if (y1 === y2 && m1 === m2) return `${d1}–${d2} ${MONTHS[m1 - 1]} ${y1}`
  if (y1 === y2) return `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]} ${y1}`
  return `${d1} ${MONTHS[m1 - 1]} ${y1} – ${d2} ${MONTHS[m2 - 1]} ${y2}`
}

/** "3,960 NZD", "1,250.50 EUR": minor units and the currency code, cents only when there are any. */
export function amountText(cents: number, currency: string): string {
  const decimals = cents % 100 === 0 ? 0 : 2
  const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(cents / 100)
  return `${amount} ${currency}`
}

/**
 * "Full day × 3 days" for a day price over several days; "3-day trip" for an item of the whole trip;
 * "Guide's price · 3 days" for a price a person typed (`entryDays` null).
 */
export function itemText(label: string, tripDays: number | null, entryDays: number | null): string {
  if (tripDays == null || tripDays === 1) return label
  if (entryDays == null) return `${label} · ${tripDays} days`
  return entryDays === 1 ? `${label} × ${tripDays} days` : label
}
