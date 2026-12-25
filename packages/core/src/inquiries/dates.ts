/** Calendar dates of an inquiry. Europe/Warsaw is the one clock FA works by. */

/** The calendar date in Europe/Warsaw at a moment, now when left out: 'YYYY-MM-DD'. */
export function warsawToday(at: number = Date.now()): string {
  return new Date(at).toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })
}

/** Strict 'YYYY-MM-DD' parse — rejects both malformed strings and non-existent dates (e.g. Feb 30). */
export function parseIsoDateStrict(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (m == null) return false
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const dt = new Date(Date.UTC(year, month - 1, day))
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}
