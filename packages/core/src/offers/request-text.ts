/** The order of an offer (FA-A.42): its limits, its days and its address. Pure, for the panel's screens too. */

export const WANTS_MAX = 2000
/** Dates and budget. */
export const SHORT_MAX = 200
export const ANGLERS_MAX = 99

/** The card of an inquiry on its Offer tab, inside the panel: "Open" and the link in the e-mail. */
export const offerCardPath = (inquiryId: string) => `/inquiries/${inquiryId}?tab=offer`

const DAY_MS = 86_400_000
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`)

export type DeadlineGroup = 'overdue' | 'week' | 'later'

/** Both days are 'YYYY-MM-DD' by the Warsaw clock. The day of the deadline is still in time; the week ends on Sunday. */
export function deadlineGroup(deadline: string, today: string): DeadlineGroup {
  if (deadline < today) return 'overdue'
  const weekday = new Date(utc(today)).getUTCDay()
  const sunday = utc(today) + ((7 - weekday) % 7) * DAY_MS
  return utc(deadline) <= sunday ? 'week' : 'later'
}

/** Whole days after the deadline; 0 while it is in time. */
export const daysLate = (deadline: string, today: string) => Math.max(0, Math.round((utc(today) - utc(deadline)) / DAY_MS))
