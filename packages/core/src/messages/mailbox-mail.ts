/**
 * E-mails that reach us through the inbound webhook (FA-A.38): a client's or a guide's mail, and the copy
 * of a mail we sent from our own mailbox. record_email() stores the message and its event together, once.
 *
 * SERVER-ONLY.
 */
import { z } from 'zod'
import type { Json } from '@fa/db/database.types'
import type { DbClient } from '@fa/db/db-client'

export interface MailToStore {
  inquiryId:     string
  direction:     'inbound' | 'outbound'
  counterpart:   'angler' | 'guide'
  /** guides.id, only with counterpart 'guide'. */
  counterpartId?: string | null
  subject:       string
  body:          string
  /** The provider's id of the received mail: a second delivery of the same mail stores nothing. */
  externalId:    string
  /** When it was written; null: now. */
  sentAt:        string | null
  /** Thread headers, already validated where the mail was read. */
  messageId:     string | null
  inReplyTo:     string | null
  references:    string[]
}

/** The id of the new message; null when this mail is already stored. Throws when it could not be stored. */
export async function recordMail(client: DbClient, mail: MailToStore): Promise<string | null> {
  const { data, error } = await client.rpc('record_email', {
    p_inquiry_id:     mail.inquiryId,
    p_direction:      mail.direction,
    p_counterpart:    mail.counterpart,
    p_counterpart_id: mail.counterpartId ?? undefined,
    p_subject:        mail.subject,
    p_body:           mail.body,
    p_external_id:    mail.externalId,
    p_sent_at:        mail.sentAt ?? undefined,
    p_message_id:     mail.messageId ?? undefined,
    p_in_reply_to:    mail.inReplyTo ?? undefined,
    p_references:     mail.references,
  })
  if (error != null) throw new Error(`[mail] not stored: ${error.code}`)
  return data
}

/** A mail from an address nobody's inquiry has: the list of the old panel. */
export async function recordUnmatchedMail(client: DbClient, mail: { from: string; senderName: string; content: string; payload: Json }): Promise<void> {
  const { error } = await client.from('unmatched_messages').insert({
    source: 'email', from_identifier: mail.from, sender_name: mail.senderName, content: mail.content, raw_payload: mail.payload,
  })
  if (error != null) throw new Error(`[mail] unmatched mail not stored: ${error.code}`)
}

export type GuideMailPlace =
  | { inquiryId: string; guideId: string }
  | { reason: 'no guide' | 'several guides' | 'no open client' | 'several open clients' }

/**
 * The conversation a mail to a guide is about, by the guide's address: certain only when the addresses are
 * of one guide and that guide has exactly one open client, counting the assigned ones and those the guide
 * was asked or wrote about.
 */
export async function placeGuideMail(client: DbClient, addresses: readonly string[]): Promise<GuideMailPlace> {
  const emails = addresses.filter(address => z.email().safeParse(address).success)
  if (emails.length === 0) return { reason: 'no guide' }
  const { data, error } = await client.rpc('guide_mail_candidates', { p_emails: emails })
  if (error != null) throw new Error(`[mail] guides not read: ${error.code}`)

  const guides = new Set(data.map(row => row.guide_id))
  if (guides.size === 0) return { reason: 'no guide' }
  if (guides.size > 1) return { reason: 'several guides' }
  // A guide without an open client comes with no inquiry; the generated type does not know it.
  const open = data.map(row => row.inquiry_id as string | null).filter(id => id != null)
  if (open.length === 0) return { reason: 'no open client' }
  if (open.length > 1) return { reason: 'several open clients' }
  return { inquiryId: open[0], guideId: data[0].guide_id }
}
