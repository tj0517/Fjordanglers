/**
 * The return date of a postponed inquiry, changed in place (FA-A.23): it stays Postponed, the "client
 * wrote" mark stays as it is, and the history gets the old date, the new one and who changed it.
 */

import { emitEvent, type EventActor, type EventClient } from '../events/emit'
import { requireReturnDate, TransitionError } from './state'

export async function changeReturnDate(
  client: EventClient,
  inquiryId: string,
  /** `from`: the date the person saw; with any other on the inquiry the change is refused. */
  { from, to, actor }: { from: string; to: string; actor: EventActor },
): Promise<void> {
  const until = requireReturnDate(to)
  if (until === from) throw new TransitionError('This is already the return date.')

  const write = (date: string, over: string) => client
    .from('inquiries')
    .update({ postponed_until: date })
    .eq('id', inquiryId)
    .eq('status', 'postponed')
    .eq('postponed_until', over)
    .select('id')
    .maybeSingle()

  // Compare-and-set: not postponed any more, or another date meanwhile, writes nothing.
  const { data: updated, error } = await write(until, from)
  if (error != null) throw new TransitionError(`Could not change the return date of ${inquiryId}: ${error.message}`)
  if (updated == null) {
    throw new TransitionError(`Inquiry ${inquiryId} changed underneath us — it is not postponed until ${from}`, true)
  }

  try {
    await emitEvent(client, {
      inquiryId, type: 'inquiry.return_date_changed', actor, source: 'app', channel: 'app', payload: { from, to: until },
    })
  } catch (eventError) {
    await write(from, until)
    throw new TransitionError(`Could not record the new return date, so it was rolled back: ${(eventError as Error).message}`)
  }
}
