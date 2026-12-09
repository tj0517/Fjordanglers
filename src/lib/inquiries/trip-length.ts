/**
 * `inquiries.trip_length` — the column's buckets (CHECK inquiries_trip_length_check), as the short
 * forms of pages built from sections ask them: "Get my suggestion" (FA-7.07) and, design pass 2
 * (tj 2026-12-09), "Plan your trip" on multi-day. Client-safe (no zod). Every bucket from 1 day:
 * no form on these pages has a minimum (LANDING_MIN_DAYS).
 */

export const TRIP_LENGTH_OPTIONS = [
  { value: '1', label: '1 day' },
  { value: '2-3', label: '2–3 days' },
  { value: '4-7', label: '4–7 days' },
  { value: '7+', label: 'More than 7 days' },
] as const

export type TripLength = (typeof TRIP_LENGTH_OPTIONS)[number]['value']

/** The bucket of a value the form sent, or null for anything else. */
export function tripLengthOf(value: string | null | undefined): TripLength | null {
  return TRIP_LENGTH_OPTIONS.find(o => o.value === value)?.value ?? null
}
