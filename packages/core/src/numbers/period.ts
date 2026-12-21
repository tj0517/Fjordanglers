/**
 * The period picker of Numbers (FA-A.28): Stripe's presets and a custom range, in Europe/Warsaw
 * calendar days, and the period of the same length right before it. Client-safe: the picker uses the
 * labels, the server resolves the period.
 */
import { parseIsoDateStrict } from '../inquiries/dates'

export const PERIOD_PRESETS = [
  { key: 'today',         label: 'Today' },
  { key: 'last_7_days',   label: 'Last 7 days' },
  { key: 'last_4_weeks',  label: 'Last 4 weeks' },
  { key: 'last_3_months', label: 'Last 3 months' },
  { key: 'last_12_months', label: 'Last 12 months' },
  { key: 'month_to_date', label: 'Month to date' },
  { key: 'quarter_to_date', label: 'Quarter to date' },
  { key: 'year_to_date',  label: 'Year to date' },
  { key: 'all_time',      label: 'All time' },
] as const

export type PeriodPreset = (typeof PERIOD_PRESETS)[number]['key']
export type PeriodKey = PeriodPreset | 'custom'

export const DEFAULT_PRESET: PeriodPreset = 'last_4_weeks'

/** Calendar days, both ends included, 'YYYY-MM-DD'. `from` is null only for All time. */
export interface DayRange { from: string | null; to: string }

export interface Period extends DayRange {
  key:      PeriodKey
  /** The same number of days right before; null for All time. */
  previous: { from: string; to: string } | null
}

/** What the address asks for: `?period=last_7_days`, or `?from=2026-11-01&to=2026-11-30`. */
export interface PeriodInput { period?: string; from?: string; to?: string }

function isPreset(value: string | undefined): value is PeriodPreset {
  return PERIOD_PRESETS.some(p => p.key === value)
}

const DAY_MS = 86_400_000
const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`)
const ofMs = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function addDays(day: string, days: number): string {
  return ofMs(toMs(day) + days * DAY_MS)
}

/** The same day `months` months earlier, the end of a shorter month when that day does not exist. */
function monthsBefore(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const index = y * 12 + (m - 1) - months
  const year = Math.floor(index / 12)
  const month = index % 12
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return ofMs(Date.UTC(year, month, Math.min(d, last)))
}

export function daysIn(from: string, to: string): number {
  return Math.round((toMs(to) - toMs(from)) / DAY_MS) + 1
}

function withPrevious(key: PeriodKey, from: string, to: string): Period {
  const length = daysIn(from, to)
  return { key, from, to, previous: { from: addDays(from, -length), to: addDays(from, -1) } }
}

function presetRange(preset: PeriodPreset, today: string): Period {
  const [y, m] = today.split('-').map(Number)
  switch (preset) {
    case 'today':           return withPrevious(preset, today, today)
    case 'last_7_days':     return withPrevious(preset, addDays(today, -6), today)
    case 'last_4_weeks':    return withPrevious(preset, addDays(today, -27), today)
    case 'last_3_months':   return withPrevious(preset, addDays(monthsBefore(today, 3), 1), today)
    case 'last_12_months':  return withPrevious(preset, addDays(monthsBefore(today, 12), 1), today)
    case 'month_to_date':   return withPrevious(preset, `${today.slice(0, 7)}-01`, today)
    case 'quarter_to_date': return withPrevious(preset, `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`, today)
    case 'year_to_date':    return withPrevious(preset, `${y}-01-01`, today)
    case 'all_time':        return { key: preset, from: null, to: today, previous: null }
  }
}

/**
 * The period the address asks for. A custom range needs two real dates, the first not after the
 * second; anything else falls back to the default preset.
 */
export function resolvePeriod(input: PeriodInput, today: string): Period {
  const { from, to } = input
  if (from != null && to != null && parseIsoDateStrict(from) && parseIsoDateStrict(to) && from <= to) {
    return withPrevious('custom', from, to)
  }
  return presetRange(isPreset(input.period) ? input.period : DEFAULT_PRESET, today)
}
