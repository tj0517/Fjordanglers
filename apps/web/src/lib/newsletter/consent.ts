/**
 * The last click wins (FA-7.22, tj 2026-12-23). Resend keeps one "unsubscribed" switch per address and
 * no time, so the order is made at the moment of consent: confirming a sign-up, by the link
 * or by the checkbox of an inquiry form (FA-7.23), clears an older opt-out
 * and puts the address in the segment "Newsletter". An opt-out found there later is a newer one.
 *
 * SERVER-ONLY. Neither function throws: a sign-up never fails because of Resend. What could not be done
 * is settled on the safe side before a send (audience.ts): that person is not written to.
 */
import { unconfirmSignup } from '@fa/db/newsletter'
import type { NewsletterList } from '@fa/db/shared/newsletter'
import { addToSegment, clearOptOut, createContact, newsletterSegment, readContact } from './resend'

const log = (what: string, error: unknown) =>
  console.error(`[newsletter] ${what}:`, error instanceof Error ? error.message : 'unknown error')

/** Right after a sign-up of `email` was confirmed. */
export async function recordConsent(email: string): Promise<void> {
  try {
    const segmentId = newsletterSegment()
    if (segmentId == null) throw new Error('no segment is set')
    const contact = await readContact(email)
    if (contact == null) {
      await createContact(email, segmentId)
      return
    }
    // In this order: in the segment and still unsubscribed would read as having left.
    if (contact.unsubscribed) await clearOptOut(email)
    await addToSegment(email, segmentId)
  } catch (error) {
    log('a confirmation was not passed on to Resend', error)
  }
}

/**
 * Before a sign-up: a confirmed address that has opted out since is unconfirmed, so its old consent does
 * not count any more and it can give a new one. Without this a new link would only say "you are on the
 * list", with nothing left to click, and a ticked checkbox would change nothing.
 */
export async function askAgainIfOptedOut(email: string, list: NewsletterList): Promise<void> {
  try {
    const address = email.trim().toLowerCase()
    if ((await readContact(address, { quick: true }))?.unsubscribed === true) await unconfirmSignup(address, list)
  } catch (error) {
    log('the opt-out was not read', error)
  }
}
