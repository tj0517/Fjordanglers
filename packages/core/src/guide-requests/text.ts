/** How a guide request words its dates (FA-M.05; pure, so the panel's history can use it too — FA-A.27). */

const DAY_MS = 86_400_000

function utc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`)
}

function day(iso: string): string {
  return String(utc(iso).getUTCDate())
}

/** "10 Feb". */
export function dayMonth(iso: string): string {
  return utc(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
}

/** "14–15 Jan", "30 Jan – 2 Feb", "12 Jun, 14 Jun", "14 Jan"; empty → "flexible dates". */
export function shortDates(dates: readonly string[]): string {
  if (dates.length === 0) return 'flexible dates'
  const sorted = [...new Set(dates)].sort()
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (sorted.length === 1) return dayMonth(first)
  const consecutive = sorted.every((d, i) => i === 0 || utc(d).getTime() - utc(sorted[i - 1]).getTime() === DAY_MS)
  if (!consecutive) return sorted.map(dayMonth).join(', ')
  const sameMonth = first.slice(0, 7) === last.slice(0, 7)
  return sameMonth ? `${day(first)}–${dayMonth(last)}` : `${dayMonth(first)} – ${dayMonth(last)}`
}
