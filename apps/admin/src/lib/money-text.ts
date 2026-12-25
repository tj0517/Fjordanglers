/** How the panel writes money and days on the owner's screens. */
export const spaced = (value: number) => Math.round(value).toLocaleString('en-US').replace(/,/g, ' ')
/** Whole euros, "18 400 €". The sum is in cents; only the display rounds. */
export const euros = (cents: number) => `${spaced(cents / 100)} €`

/** An amount in its own currency, to the cent: "1250.00 USD", as the rest of the panel writes deposits. */
export const amountText = ({ cents, currency }: { cents: number; currency: string }) => `${(cents / 100).toFixed(2)} ${currency}`

/** Amounts left out of the sums: no day rate yet, or a payment saved without its amount. */
export const leftOut = (count: number) => `${count} without a known amount in EUR, not in the sums.`

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 'YYYY-MM…' → "Dec" */
export const monthName = (value: string) => MONTHS[Number(value.slice(5, 7)) - 1]
/** 'YYYY-MM…' → "Dec 2026" */
export const monthYear = (value: string) => `${monthName(value)} ${value.slice(0, 4)}`
/** "10 Dec", with the year when it is not `year`. */
export const dayText = (day: string, year: string) => `${Number(day.slice(8, 10))} ${monthName(day)}${day.startsWith(year) ? '' : ` ${day.slice(0, 4)}`}`
/** "15–21 Dec", "28 Dec – 3 Jan" */
export function weekText({ from, to }: { from: string; to: string }): string {
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${Number(from.slice(8, 10))}–${Number(to.slice(8, 10))} ${monthName(to)}`
    : `${Number(from.slice(8, 10))} ${monthName(from)} – ${Number(to.slice(8, 10))} ${monthName(to)}`
}
