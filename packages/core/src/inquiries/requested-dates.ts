/**
 * The dates the client asked for (`inquiries.requested_dates`), changed by a person of the team (FA-A.27:
 * the "Ask guide" dialog, before the request goes out, so the guide and the rest of the system see them).
 *
 * The change is recorded as `inquiry.brief_updated` ("Trip details changed") with the field's name, never
 * its value, as the Trip Brief save does (FA-M.07). There is no database function for this write: the dates
 * are written, then the event; when the event cannot be written the old dates are put back and the call
 * throws, so a change never stands without its event. SERVER-ONLY, guarded by the caller.
 */
import { z } from 'zod'
import type { DbClient } from '@fa/db/db-client'
import { emitEvent, type EventActor } from '../events/emit'
import { parseIsoDateStrict } from './dates'

/** At most this many days; the guide's answer page lists them one by one. */
const MAX_REQUESTED_DATES = 31

export const RequestedDatesSchema = z.array(z.string().refine(parseIsoDateStrict, 'not a date'))
  .max(MAX_REQUESTED_DATES)
  .transform(dates => [...new Set(dates)].sort())

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((d, i) => d === b[i])

/** Returns whether anything changed. Throws when the inquiry cannot be read or the change not recorded. */
export async function saveRequestedDates(
  client: DbClient,
  params: { inquiryId: string; dates: readonly string[]; actor: EventActor },
): Promise<boolean> {
  const dates = RequestedDatesSchema.parse(params.dates)
  const { data, error } = await client.from('inquiries').select('requested_dates').eq('id', params.inquiryId).maybeSingle()
  if (error != null) throw new Error(`Could not read inquiry ${params.inquiryId}: ${error.message}`)
  if (data == null) throw new Error(`Inquiry ${params.inquiryId} not found`)
  const before = [...(data.requested_dates ?? [])].sort()
  if (same(before, dates)) return false

  const write = (value: string[]) => client.from('inquiries').update({ requested_dates: value }).eq('id', params.inquiryId)
  const written = await write(dates)
  if (written.error != null) throw new Error(`Could not save the dates of ${params.inquiryId}: ${written.error.message}`)

  try {
    await emitEvent(client, {
      inquiryId: params.inquiryId,
      type:      'inquiry.brief_updated',
      actor:     params.actor,
      source:    'app',
      channel:   'app',
      payload:   { fields: ['requested_dates'] },
    })
  } catch (eventError) {
    const restored = await write(before)
    if (restored.error != null) console.error(`[requested-dates] ${params.inquiryId}: the event failed and the old dates could not be put back`)
    throw eventError
  }
  return true
}
