/**
 * After the trip (FA-A.38): the ready message with thanks and the link to our Trustpilot profile. The
 * after-trip contact of "Opieka" opens it in the reply box; a person edits and sends it like any reply,
 * and sending it ticks that contact. "Ask for a review" on the Quality screen opens the same message, also
 * once that contact is ticked (FA-A.41). Its text is edited in "Emails" (`after_trip_message`).
 *
 * SERVER-ONLY, guarded by the caller.
 */
import type { DbClient } from '@fa/db/db-client'
import { getEmailTemplateTexts } from '@fa/db/email-templates'
import { DEFAULT_EMAIL_TEMPLATES, type EmailTemplateTexts } from '@fa/db/shared/email-templates/templates'
import { fillText } from '@fa/db/shared/email-templates/variables'
import { TRUSTPILOT_PROFILE_URL } from '@fa/db/shared/site'
import type { EventActor } from '../events/emit'
import { dueToday } from './care'
import { call, personOf } from './care-write'
import { confirmedDates, hasNoDatesException, READY_COLUMNS } from './client-ready'
import { warsawToday } from './dates'
import { shownRefunds } from '../money/refunds'
import { depositOf } from '../money/rules'
import { countsForReviews } from '../quality/rules'

const COLUMNS = `angler_name, guide:guides!inquiries_assigned_guide_id_fkey(full_name), after:inquiry_care(after_trip_at), ${READY_COLUMNS}` as const

const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] ?? ''

/** The message as it opens in the reply box: the text, then the signature under it. */
export function afterTripText(texts: Pick<EmailTemplateTexts, 'body' | 'signature'>, { client, guide }: { client: string; guide: string | null }): string {
  const values = { firstName: firstName(client), guideName: firstName(guide), reviewLink: TRUSTPILOT_PROFILE_URL }
  return [fillText(texts.body, values), fillText(texts.signature, values)].filter(part => part !== '').join('\n\n')
}

/** The ready message of a trip whose after-trip contact is due; null when it is not, or was done. */
export async function readAfterTripMessage(client: DbClient, inquiryId: string, today: string = warsawToday()): Promise<string | null> {
  const { data: row, error } = await client.from('inquiries').select(COLUMNS)
    .eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`after-trip message: ${error.message}`)
  if (row == null) return null
  const due = dueToday({
    status: row.status, predatesCare: row.care?.predates_care ?? false, dates: confirmedDates(row), noDates: hasNoDatesException(row),
    done: { cared: true, before_30: true, before_7: true, after_trip: row.after?.after_trip_at != null },
  }, today)
  return due.includes('after_trip') ? messageFor(row) : null
}

const ASK_COLUMNS = `${COLUMNS}, deposit_amount_cents, deposit_currency, deposit_eur_rate,
  deposit_refunds(id, amount_cents, currency, refunded_on, stripe_refund_id, taken_back_at),
  pasted:testimonials(id), sent:reviews(submitted_at)` as const

/**
 * The same message for a click in "Ask for a review" (FA-A.41): for a client that list may hold, whether or
 * not the after-trip contact was ticked. Null for anyone else, and for a client who left a review.
 */
export async function readReviewMessage(client: DbClient, inquiryId: string, today: string = warsawToday()): Promise<string | null> {
  const { data: row, error } = await client.from('inquiries').select(ASK_COLUMNS).eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`review message: ${error.message}`)
  if (row == null || row.pasted.length > 0 || row.sent.some(r => r.submitted_at != null)) return null
  const counts = countsForReviews({
    status: row.status, predatesCare: row.care?.predates_care ?? false, dates: confirmedDates(row),
    deposit: depositOf(row), refunds: shownRefunds(row.deposit_refunds),
  }, today)
  return counts ? messageFor(row) : null
}

async function messageFor(row: { angler_name: string; guide: { full_name: string } | null }): Promise<string> {
  const texts = await getEmailTemplateTexts('after_trip_message').catch((err: unknown) => {
    console.error('[after-trip] the text could not be read, the one in code is used:', err instanceof Error ? err.message : 'unknown error')
    return null
  })
  return afterTripText(texts ?? DEFAULT_EMAIL_TEMPLATES.after_trip_message, { client: row.angler_name, guide: row.guide?.full_name ?? null })
}

/** The ready message went out: ticks the contact, and notes the review link when it was still in the text (tj 2026-12-25). */
export async function afterTripMessageSent(
  client: DbClient, { inquiryId, messageId, body, actor }: { inquiryId: string; messageId: string; body: string; actor: EventActor },
): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('after_trip_message_sent', {
    p_inquiry_id: inquiryId, p_actor: person, p_message_id: messageId, p_with_link: body.includes(TRUSTPILOT_PROFILE_URL),
  }))
}
