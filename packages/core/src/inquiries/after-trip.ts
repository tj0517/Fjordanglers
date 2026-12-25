/**
 * After the trip (FA-A.38): the ready message with thanks and the link to our Trustpilot profile. The
 * after-trip contact of "Opieka" opens it in the reply box; a person edits and sends it like any reply,
 * and sending it ticks that contact. Its text is edited in "Emails" (`after_trip_message`).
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
  if (!due.includes('after_trip')) return null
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
