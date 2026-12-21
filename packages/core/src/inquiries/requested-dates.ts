/**
 * The dates the client asked for (`inquiries.requested_dates`), changed by a person of the team (FA-A.27:
 * the "Ask guide" dialog, before the request goes out, so the guide and the rest of the system see them).
 *
 * The database function `set_inquiry_requested_dates` writes the dates and `inquiry.brief_updated`
 * ("Trip details changed", the field's name, never its value, as the Trip Brief save does, FA-M.07) in one
 * transaction (CLAUDE.md rule 5). The same dates again write nothing. SERVER-ONLY, guarded by the caller.
 */
import { z } from 'zod'
import type { DbClient } from '@fa/db/db-client'
import { parseIsoDateStrict } from './dates'

/** At most this many days; the guide's answer page lists them one by one. */
const MAX_REQUESTED_DATES = 31

export const RequestedDatesSchema = z.array(z.string().refine(parseIsoDateStrict, 'not a date'))
  .max(MAX_REQUESTED_DATES)
  .transform(dates => [...new Set(dates)].sort())

/** Returns whether anything changed. Throws when the inquiry is not there or the change was not saved. */
export async function saveRequestedDates(
  client: DbClient,
  params: { inquiryId: string; dates: readonly string[]; adminId: string },
): Promise<boolean> {
  const dates = RequestedDatesSchema.parse(params.dates)
  const { data, error } = await client.rpc('set_inquiry_requested_dates', {
    p_inquiry_id: params.inquiryId,
    p_dates:      dates,
    p_admin_id:   params.adminId,
  })
  if (error != null) throw new Error(`Could not save the dates of ${params.inquiryId}: ${error.message}`)
  return data === true
}
