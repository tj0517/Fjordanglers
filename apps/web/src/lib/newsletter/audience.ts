/**
 * Our list of confirmed addresses, copied to the segment "Newsletter" in Resend (FA-7.22). SERVER-ONLY.
 *
 * Our table decides who is on the list; Resend decides one thing only, that someone has unsubscribed.
 * Confirming a sign-up clears an older opt-out and puts the address in the segment (consent.ts), so:
 * - unsubscribed and in the segment: opted out after the last consent. Off our list first, then out of
 *   the segment; in this order a failure in between leaves them out, never in.
 * - unsubscribed and not in the segment: the confirmation never reached Resend, so nothing says which
 *   came first. Not written to; the sign-up stays, and signing up again settles it.
 */
import { newsletterRecipients, removeSignups } from '@fa/db/newsletter'
import { addToSegment, createContact, readContact, removeFromSegment, segmentMembers } from './resend'

/** The segment does not hold exactly the people we may write to: nothing may be sent. */
class AudienceIncomplete extends Error {}

/** Makes the segment equal to our list without those who opted out, reads it back, and returns how many are in it. */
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
    if (contact.unsubscribed) {
      wanted.delete(email)
      continue
    }
    await addToSegment(email, segmentId)
  }

  const after = await segmentMembers(segmentId)
  const complete = after.length === wanted.size && after.every(member => wanted.has(member.email) && !member.unsubscribed)
  if (!complete) throw new AudienceIncomplete(`the segment holds ${after.length}, it should hold ${wanted.size}`)
  return wanted.size
}
