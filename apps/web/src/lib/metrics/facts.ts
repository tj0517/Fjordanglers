// PERMANENT shared facts — the one definition of "is it a booking" for every screen
// (CLAUDE.md rule 7: booking = deposit_paid_at is set, never a status).
//
// FA-1.35: before this file, /admin/weekly, /admin/finances and /admin/pipeline each
// answered "booking?" differently — one from the payment date, one from statuses
// dropped in FA-1.03, one from status/stage_reached. Every screen now calls isBooked /
// bookedAt here, and reuses rowCommissionEur from ./commission for the money side —
// no screen computes either fact on its own.

import { STATUSES, type InquiryStatus } from '@fa/core/inquiries/state'

export type BookingRow = { deposit_paid_at: string | null }

/** Booking = a paid deposit. Independent of `status` — a row can carry any status. */
export function isBooked(row: BookingRow): boolean {
  return row.deposit_paid_at !== null
}

/** The booking's date, or null when it is not booked. */
export function bookedAt(row: BookingRow): string | null {
  return row.deposit_paid_at
}

const WARSAW = 'Europe/Warsaw'

/**
 * The booking's calendar month in Europe/Warsaw, 'YYYY-MM' — or null when unbooked.
 * `deposit_paid_at` is an instant (UTC ISO string); slicing it directly gives the UTC
 * month, which disagrees with Warsaw around midnight CET/CEST (e.g. 22:30 UTC on the
 * last day of the month is already the 1st in Warsaw). Every screen bucketing a
 * booking by month must go through this, not a raw `.slice(0, 7)`.
 */
export function bookedMonthWarsaw(row: BookingRow): string | null {
  if (row.deposit_paid_at === null) return null
  return new Date(row.deposit_paid_at).toLocaleDateString('en-CA', { timeZone: WARSAW }).slice(0, 7)
}

// Money has moved, the deal is over, or the client put it off to a later date (tj, 2026-12-19:
// a postponed inquiry is not counted until it is restored) — never "open".
const NOT_OPEN: readonly InquiryStatus[] = ['paid', 'completed', 'lost', 'cancelled', 'postponed']

/** Every status that is neither paid, over nor postponed — an inquiry being worked now. */
export const OPEN_DEAL_STATUSES: readonly InquiryStatus[] =
  STATUSES.filter(s => !NOT_OPEN.includes(s))
