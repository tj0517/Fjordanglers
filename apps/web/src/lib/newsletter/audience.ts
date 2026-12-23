/**
 * Our list of confirmed addresses, copied to the segment "Newsletter" in Resend (FA-7.22). SERVER-ONLY.
 *
 * Our table decides who is on the list; Resend decides one thing only, that someone has unsubscribed:
 * - unsubscribed and in the segment: left the newsletter. Off our list first, then out of the segment;
 *   in this order a failure in between leaves them out, never in.
 * - unsubscribed and not in the segment, but confirmed with us: an old opt-out (for example from the
 *   Christmas mail) and a newer consent. Subscribed again and added.
 */
import { newsletterRecipients, removeSignups } from '@fa/db/newsletter'
import {
  addToSegment, clearOptOut, contactInSegment, createContact, readContact, removeFromSegment, segmentMembers,
} from './resend'

/** The segment does not hold exactly our list: nothing may be sent. */
export class AudienceIncomplete extends Error {}

/** Makes the segment equal to our list, reads it back, and returns how many people are in it. */
export async function syncAudience(segmentId: string): Promise<number> {
  const before = await segmentMembers(segmentId)
  for (const { email } of before.filter(member => member.unsubscribed)) await removeSignups(email)

  const wanted = new Set(await newsletterRecipients())
  for (const { email } of before) if (!wanted.has(email)) await removeFromSegment(email, segmentId)

  const present = new Set(before.map(member => member.email))
  for (const email of wanted) {
    if (present.has(email)) continue
    const contact = await readContact(email)
    if (contact == null) {
      await createContact(email, segmentId)
      continue
    }
    if (contact.unsubscribed) await clearOptOut(email)
    await addToSegment(email, segmentId)
  }

  const after = await segmentMembers(segmentId)
  const complete = after.length === wanted.size && after.every(member => wanted.has(member.email) && !member.unsubscribed)
  if (!complete) throw new AudienceIncomplete(`the segment holds ${after.length}, our list ${wanted.size}`)
  return wanted.size
}

/**
 * Someone's contact changed in Resend. Decided by what Resend says now, not by the message that told us:
 * the same or an old message a second time finds nothing left to do.
 */
export async function applyOptOut(email: string, segmentId: string): Promise<'removed' | 'nothing'> {
  const contact = await readContact(email)
  if (contact?.unsubscribed !== true || !(await contactInSegment(email, segmentId))) return 'nothing'
  await removeSignups(email)
  await removeFromSegment(email, segmentId)
  return 'removed'
}
