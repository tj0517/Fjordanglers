/**
 * `inquiries.trip_length` — the column's buckets (CHECK inquiries_trip_length_check), as the short
 * forms of pages built from sections ask them: "Get my suggestion" (FA-7.07) and, design pass 2
 * (tj 2026-12-09), "Plan your trip" on multi-day. Client-safe (no zod): the forms and the inquiry
 * API read the same list, so a form's minimum (FORM_MIN_DAYS) means the same on both sides.
 */

const TRIP_LENGTH_OPTIONS = [
  { value: '1', label: '1 day', fromDays: 1 },
  { value: '2-3', label: '2–3 days', fromDays: 2 },
  { value: '4-7', label: '4–7 days', fromDays: 4 },
  { value: '7+', label: 'More than 7 days', fromDays: 8 },
] as const

export type TripLength = (typeof TRIP_LENGTH_OPTIONS)[number]['value']

/** The bucket of a value the form sent, or null for anything else. */
export function tripLengthOf(value: string | null | undefined): TripLength | null {
  return TRIP_LENGTH_OPTIONS.find(o => o.value === value)?.value ?? null
}

/** The fewest days of fishing a bucket stands for ("2-3" → 2). */
export function tripLengthFromDays(value: TripLength): number {
  return TRIP_LENGTH_OPTIONS.find(o => o.value === value)!.fromDays
}

/** The buckets a form with this minimum offers: none shorter than the minimum. */
export function tripLengthOptions(minDays: number) {
  return TRIP_LENGTH_OPTIONS.filter(o => o.fromDays >= minDays)
}
