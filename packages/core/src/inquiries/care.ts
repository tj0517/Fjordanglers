/**
 * Care after the deposit (FA-A.29) — the rules, without the database.
 *
 * A paid trip owes five things, each done once by a person (tj 2026-12-21):
 *   confirm_dates — the trip dates, prefilled from the client's dates; due as soon as the trip is paid
 *                   (and on a Completed trip that has none); not while a voucher is allowed without dates;
 *   cared         — "zaopiekowane"; due as soon as the trip is paid (not the handover tick of FA-A.20);
 *   before_30     — from 30 days before the confirmed start;
 *   before_7      — from 7 days before it;
 *   after_trip    — from the day after the confirmed end.
 * The last three, and the automatic Completed, need dates a person confirmed; a prefill never starts
 * them. A due contact stays due until it is ticked. The database enforces the same in
 * care_confirm_dates / care_mark_done (20261221120000_fa_a29_post_deposit_care.sql).
 */
import { parseIsoDateStrict } from './dates'
import { canonicalStatus } from './state'

export const CARE_CONTACTS = ['cared', 'before_30', 'before_7', 'after_trip'] as const
export type CareContact = typeof CARE_CONTACTS[number]
export type CareDue = 'confirm_dates' | CareContact

/** What a row of "Na dziś" says. */
export const CARE_DUE_LABELS: Record<CareDue, string> = {
  confirm_dates: 'Potwierdź daty wyjazdu',
  cared:         'Potwierdź zaopiekowanie',
  before_30:     '30 dni przed: logistyka, sprzęt',
  before_7:      '7 dni przed: potwierdzenie',
  after_trip:    'Po wyjeździe: opinia, zgoda na zdjęcia',
}

/** The four checkmarks of the list, in order. */
export const CARE_TICK_LABELS: Record<CareContact, string> = {
  cared:      'zaopiekowane',
  before_30:  '30 dni',
  before_7:   '7 dni',
  after_trip: 'po wyjeździe',
}

export interface TripDates { start: string; end: string }

export interface CareState {
  /** The inquiry's status as stored. */
  status:       string
  /** Completed before FA-A.29 shipped: off the page (tj 2026-12-21). */
  predatesCare: boolean
  /** Confirmed by a person; null until then. */
  dates:        TripDates | null
  /** We allowed it without dates: a voucher (FA-A.34). Counts only while there are no confirmed dates. */
  noDates:      boolean
  /** Which contacts are ticked. */
  done:         Record<CareContact, boolean>
}

/** 'YYYY-MM-DD' plus `days`, by the calendar. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * The prefill of the two date fields: the earliest and the latest ISO date the client asked for;
 * one date gives both; none gives null. Anything that is not a real 'YYYY-MM-DD' is ignored.
 */
export function prefillDates(requested: readonly string[] | null | undefined): TripDates | null {
  const dates = (requested ?? []).map(d => d.trim()).filter(parseIsoDateStrict).sort()
  return dates.length === 0 ? null : { start: dates[0], end: dates[dates.length - 1] }
}

/** "Krzysztof Nowak" → "KN"; an e-mail → its first letter. */
export function initialsOf(name: string | undefined): string {
  if (name == null || name.trim() === '') return '?'
  // Words that start with a letter: "Adam Seed (admin)" is "AS", not "AS(".
  const words = name.trim().split(/[\s@._-]+/).filter(w => /^\p{L}/u.test(w))
  const letters = name.includes('@') ? words.slice(0, 1) : words.slice(0, 3)
  return letters.length === 0 ? '?' : letters.map(w => w[0].toUpperCase()).join('')
}

/** Is the trip on the "Opieka" page: paid, or completed by this feature until "po wyjeździe" is ticked. */
export function isOnCarePage(state: Pick<CareState, 'status' | 'predatesCare' | 'done'>): boolean {
  const status = canonicalStatus(state.status)
  if (status === 'paid') return true
  return status === 'completed' && !state.predatesCare && !state.done.after_trip
}

/** When a contact becomes due, given confirmed dates; null for the two that are due at once. */
function dueFrom(contact: CareContact, dates: TripDates): string | null {
  switch (contact) {
    case 'cared':      return null
    case 'before_30':  return addDays(dates.start, -30)
    case 'before_7':   return addDays(dates.start, -7)
    case 'after_trip': return addDays(dates.end, 1)
  }
}

/** What is due today for one trip, in the order of the list of labels. `today`: 'YYYY-MM-DD', Europe/Warsaw. */
export function dueToday(state: CareState, today: string): CareDue[] {
  if (!isOnCarePage(state)) return []
  const due: CareDue[] = []
  // Also a trip a person moved to Completed by hand before its dates were confirmed: without dates it
  // would never reach "po wyjeździe" and never leave the page.
  if (state.dates == null && !state.noDates) due.push('confirm_dates')
  for (const contact of CARE_CONTACTS) {
    if (state.done[contact]) continue
    if (contact === 'cared') { due.push(contact); continue }
    if (state.dates == null) continue
    const from = dueFrom(contact, state.dates)
    if (from != null && today >= from) due.push(contact)
  }
  return due
}

/**
 * The order of the list (tj 2026-12-21): trips without confirmed dates on top, by the client's
 * earliest date and those without any date last; then confirmed ones by start date.
 */
export function compareTrips(
  a: { dates: TripDates | null; prefill: TripDates | null; id: string },
  b: { dates: TripDates | null; prefill: TripDates | null; id: string },
): number {
  const group = (t: typeof a) => (t.dates == null ? 0 : 1)
  const key = (t: typeof a) => t.dates?.start ?? t.prefill?.start ?? '9999-12-31'
  return group(a) - group(b) || key(a).localeCompare(key(b)) || a.id.localeCompare(b.id)
}

/** Paid trips the cron completes: confirmed end before today. Statuses as stored. */
export function isTripOver(state: Pick<CareState, 'status' | 'dates'>, today: string): boolean {
  return canonicalStatus(state.status) === 'paid' && state.dates != null && state.dates.end < today
}
