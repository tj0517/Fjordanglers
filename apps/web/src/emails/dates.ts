/**
 * Requested dates as a person reads them (FA-7.19). `inquiries.requested_dates` is a list of single
 * days; days in a row become one range.
 *
 *   ['2027-01-12']                      → "12 January 2027"
 *   ['2027-03-22' … '2027-03-26']       → "22–26 March 2027"
 *   ['2027-03-30' … '2027-04-02']       → "30 March – 2 April 2027"
 *   ['2026-12-30' … '2027-01-02']       → "30 December 2026 – 2 January 2027"
 *   two separate runs in one year       → "12 January, 22–26 March 2027"
 *
 * An older row can hold free text instead of days ("10–13 Aug 2026"): it is shown as written.
 */
import { parseIsoDateStrict } from '@fa/core/inquiries/dates'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

interface Day {
  year: number
  /** 0–11 */
  month: number
  day: number
  /** Days since 1970 — two days in a row differ by one. */
  ordinal: number
}

function toDay(iso: string): Day {
  const [year, month, day] = iso.split('-').map(Number)
  return { year, month: month - 1, day, ordinal: Math.round(Date.UTC(year, month - 1, day) / 86_400_000) }
}

function runsOf(dates: readonly string[]): Array<[Day, Day]> | null {
  const cleaned = dates.map(date => date.trim()).filter(date => date !== '')
  if (cleaned.length === 0 || !cleaned.every(parseIsoDateStrict)) return null
  const runs: Array<[Day, Day]> = []
  for (const day of [...new Set(cleaned)].sort().map(toDay)) {
    const last = runs.at(-1)
    if (last != null && day.ordinal === last[1].ordinal + 1) last[1] = day
    else runs.push([day, day])
  }
  return runs
}

function formatRun([from, to]: [Day, Day], withYear: boolean): string {
  const year = (day: Day) => (withYear ? ` ${day.year}` : '')
  if (from.ordinal === to.ordinal) return `${from.day} ${MONTHS[from.month]}${year(from)}`
  if (from.year !== to.year) return `${from.day} ${MONTHS[from.month]} ${from.year} – ${to.day} ${MONTHS[to.month]} ${to.year}`
  if (from.month === to.month) return `${from.day}–${to.day} ${MONTHS[from.month]}${year(from)}`
  return `${from.day} ${MONTHS[from.month]} – ${to.day} ${MONTHS[to.month]}${year(to)}`
}

function formatRuns(runs: Array<[Day, Day]>): string {
  const oneYear = runs.every(([from, to]) => from.year === runs[0][0].year && to.year === runs[0][0].year)
  return runs.map((run, i) => formatRun(run, !oneYear || i === runs.length - 1)).join(', ')
}

/** What was written, on one line — for a row that holds text instead of days. */
function asWritten(dates: readonly string[]): string {
  return dates.map(date => date.replace(/\s+/g, ' ').trim()).filter(date => date !== '').join(', ')
}

/** Every requested day, days in a row as ranges. Empty when there are no dates. */
export function formatTripDates(dates: readonly string[]): string {
  const runs = runsOf(dates)
  return runs == null ? asWritten(dates) : formatRuns(runs)
}

/**
 * The dates for a sentence or a subject: the same as `formatTripDates` for one or two ranges, and
 * for more of them the window from the first day to the last — a line of five dates is no subject.
 */
export function formatTripWindow(dates: readonly string[]): string {
  const runs = runsOf(dates)
  if (runs == null) return asWritten(dates)
  if (runs.length <= 2) return formatRuns(runs)
  return formatRun([runs[0][0], runs[runs.length - 1][1]], true)
}
