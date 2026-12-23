/**
 * Test, schedule and send a newsletter (FA-7.22). SERVER-ONLY. The caller has checked the role.
 *
 * A send is: claim the row, copy the list to Resend, note that the campaign is being asked for, ask
 * once. Anything that fails before the note has sent nothing. Anything unclear after it ends as
 * "failed" and is never tried again: the mail may be out.
 */
import { newsletterRecipients } from '@fa/db/newsletter'
import {
  claimDraft, claimScheduled, dueNewsletters, getNewsletter, markCampaignRequested, markFailed, markSent, recordTest,
  reopenNewsletter, scheduleNewsletter, type Newsletter,
} from '@fa/db/newsletters'
import { campaignOf, problemsOf } from '@fa/db/shared/newsletter/content'
import { SITE_URL } from '@fa/db/shared/site'
import { UNSUBSCRIBE_URL } from '@/emails/newsletter'
import { isEmailFaked } from '@/lib/email-fake'
import { env } from '@/lib/env'
import { syncAudience } from './audience'
import { buildNewsletter, draftOf, type BuiltMail } from './mail'
import { ResendError, sendCampaign, sendTest } from './resend'

type Refused = { ok: false; message: string }
const refuse = (message: string): Refused => ({ ok: false, message })

const GONE = 'This draft has changed or is no longer a draft. Reload the page.'
const NOT_TESTED = 'This version was not sent as a test. Send a test to yourself first.'
const NOT_SET_UP = 'Sending is not set up: RESEND_NEWSLETTER_SEGMENT_ID is missing on the site. Tell Tymon.'
const NOBODY = 'Nobody has confirmed a sign-up yet, so there is no one to send to.'
const LIST_FAILED = 'Nothing was sent: the list of people could not be copied to Resend completely. Try again in a few minutes.'
const UNCLEAR = 'Resend gave no clear answer, so this newsletter may have gone out. Look in Resend before you send it again.'
const REFUSED_BY_RESEND = 'Nothing was sent: Resend refused the newsletter. Tell Tymon.'
const INTERRUPTED = 'Nothing was sent: sending was interrupted while the list of people was being copied.'
/** Longer than any send can run (the routes stop after 5 minutes). */
const STUCK_MS = 15 * 60_000
const YEAR_MS = 366 * 86_400_000

const log = (what: string, id: string, error: unknown) =>
  console.error(`[newsletter] ${what} (${id}):`, error instanceof Error ? error.message : 'unknown error')

/** Null when nothing can be sent. With RESEND_DEV_FAKE=1 the pretend Resend needs no real segment. */
export const newsletterSegment = (): string | null => env.RESEND_NEWSLETTER_SEGMENT_ID?.trim() || (isEmailFaked() ? 'fake-segment' : null)

async function openDraft(id: string): Promise<{ ok: true; row: Newsletter; mail: BuiltMail } | Refused> {
  const row = await getNewsletter(id)
  if (row?.status !== 'draft') return refuse(GONE)
  const draft = draftOf(row)
  if (draft == null) return refuse('The content of this draft cannot be read. Make a new one.')
  if (Object.keys(problemsOf(draft)).length > 0) return refuse('Correct the marked fields first.')
  return { ok: true, row, mail: await buildNewsletter(row.createdAt, draft) }
}

/** Sends the stored draft to one panel account and remembers exactly what was sent. */
export async function testNewsletter(id: string, actorId: string, to: string): Promise<{ ok: true; hash: string; version: string } | Refused> {
  const opened = await openDraft(id)
  if (!opened.ok) return opened
  const { row, mail } = opened
  // Resend fills the personal link only in a campaign; in a test it leads to the policy that describes it.
  const instead = (part: string) => part.replaceAll(UNSUBSCRIBE_URL, `${SITE_URL}/legal/privacy-policy#newsletter`)
  try {
    await sendTest(to, { subject: mail.subject, html: instead(mail.html), text: instead(mail.text) })
  } catch (error) {
    log('test not sent', id, error)
    return refuse('The test was not sent. Try again.')
  }
  const version = await recordTest(id, row.updatedAt, mail, mail.hash, actorId)
  return version == null ? refuse(GONE) : { ok: true, hash: mail.hash, version }
}

export async function schedule(id: string, actorId: string, at: string): Promise<{ ok: true } | Refused> {
  const wait = new Date(at).getTime() - Date.now()
  if (!(wait > 0)) return refuse('This time has passed. Choose a later one.')
  if (wait > YEAR_MS) return refuse('Choose a day within a year.')
  if (newsletterSegment() == null) return refuse(NOT_SET_UP)
  const opened = await openDraft(id)
  if (!opened.ok) return opened
  if (opened.mail.hash !== opened.row.testedHash) return refuse(NOT_TESTED)
  return (await scheduleNewsletter(id, opened.row.updatedAt, new Date(at).toISOString(), actorId)) == null ? refuse(GONE) : { ok: true }
}

/** Sends the draft now. Pressed twice at once, or by two people, it goes out once. */
export async function sendNow(id: string, actorId: string): Promise<{ ok: true } | Refused> {
  const segmentId = newsletterSegment()
  if (segmentId == null) return refuse(NOT_SET_UP)
  const opened = await openDraft(id)
  if (!opened.ok) return opened
  if (opened.mail.hash !== opened.row.testedHash) return refuse(NOT_TESTED)
  if ((await newsletterRecipients()).length === 0) return refuse(NOBODY)
  if ((await claimDraft(id, opened.row.updatedAt, actorId)) == null) return refuse(GONE)
  const result = await deliver(id, segmentId)
  if (result.ok || result.campaignAsked) return result.ok ? { ok: true } : refuse(result.message)
  // Nothing went out: the draft opens again, with the message.
  if ((await reopenNewsletter(id, 'sending', actorId)) == null) log('draft not reopened', id, new Error('not in sending'))
  return refuse(result.message)
}

type Delivery = { ok: true } | { ok: false; message: string; campaignAsked: boolean }

/** Everything after the claim. Sends the HTML and text stored in the row: the ones that were tested. */
async function deliver(id: string, segmentId: string): Promise<Delivery> {
  let recipients: number
  let row: Newsletter | null
  try {
    row = await getNewsletter(id)
    if (row?.html == null || row.text == null) return { ok: false, message: NOT_TESTED, campaignAsked: false }
    recipients = await syncAudience(segmentId)
  } catch (error) {
    log('the list was not copied', id, error)
    return { ok: false, message: LIST_FAILED, campaignAsked: false }
  }
  if (recipients === 0) return { ok: false, message: NOBODY, campaignAsked: false }

  try {
    if ((await markCampaignRequested(id)) == null) return { ok: false, message: GONE, campaignAsked: true }
  } catch (error) {
    // Unclear whether the note was written, and Resend was not asked: nothing went out. The cron closes the row.
    log('the campaign was not noted', id, error)
    return { ok: false, message: LIST_FAILED, campaignAsked: true }
  }

  let broadcastId: string
  try {
    broadcastId = await sendCampaign(segmentId, campaignOf(row.createdAt, row.subject), { subject: row.subject, html: row.html, text: row.text })
  } catch (error) {
    log('campaign', id, error)
    const status = error instanceof ResendError ? error.status : null
    // A 4xx is a plain no: the campaign was not made. Anything else says nothing about it.
    const message = status != null && status >= 400 && status < 500 && status !== 408 && status !== 409 ? REFUSED_BY_RESEND : UNCLEAR
    await markFailed(id, message).catch(failure => log('failure not stored', id, failure))
    return { ok: false, message, campaignAsked: true }
  }

  for (let attempt = 1; ; attempt++) {
    try {
      await markSent(id, broadcastId, recipients)
      return { ok: true }
    } catch (error) {
      log(`campaign ${broadcastId} went out but is not marked as sent, attempt ${attempt}`, id, error)
      // It went out: say so. The cron turns the row into "failed, look in Resend".
      if (attempt === 3) return { ok: true }
      await new Promise(resolve => setTimeout(resolve, 300 * attempt))
    }
  }
}

/** The cron: sends what is due, and closes what was interrupted. Counts only. */
export async function sendDueNewsletters(now = new Date()): Promise<{ sent: number; failed: number; interrupted: number }> {
  const result = { sent: 0, failed: 0, interrupted: 0 }
  const { due, stuck } = await dueNewsletters(now, new Date(now.getTime() - STUCK_MS))
  for (const { id, asked } of stuck) {
    if ((await markFailed(id, asked ? UNCLEAR : INTERRUPTED)) != null) result.interrupted++
  }
  const segmentId = newsletterSegment()
  for (const id of due) {
    if ((await claimScheduled(id)) == null) continue
    const delivery = segmentId == null ? { ok: false as const, message: NOT_SET_UP, campaignAsked: false } : await deliver(id, segmentId)
    if (delivery.ok) {
      result.sent++
      continue
    }
    result.failed++
    if (!delivery.campaignAsked) await markFailed(id, delivery.message)
  }
  return result
}
