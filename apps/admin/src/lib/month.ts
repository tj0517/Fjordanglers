/** Months as 'YYYY-MM' and days as 'YYYY-MM-DD', for the panel's calendars. No time zone is involved. */

export const monthOf = (day: string) => day.slice(0, 7)

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7)
}

export function monthText(month: string): string {
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))
}

/** The days of a month from its first Monday-to-Sunday row on; null for the places before the 1st. */
export function monthDays(month: string): (string | null)[] {
  const [year, number] = month.split('-').map(Number)
  const before = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return [...Array<null>(before).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
}
