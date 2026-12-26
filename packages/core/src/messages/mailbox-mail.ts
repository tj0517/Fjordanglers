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

export interface MailPlace {
  inquiryId:     string
  counterpart:   'angler' | 'guide'
  /** guides.id, only with counterpart 'guide'. */
  counterpartId: string | null
}
/** Why a mail is on no card; for the log. */
export interface NotPlaced { reason: 'no guide' | 'several guides' | 'no open client' | 'several open clients' }

/** The guides who have one of these addresses, each with the open clients they were assigned, asked or wrote about. */
async function guidesAt(client: DbClient, addresses: readonly string[]): Promise<{ guides: string[]; openClients: string[] }> {
  const emails = addresses.filter(address => z.email().safeParse(address).success)
  if (emails.length === 0) return { guides: [], openClients: [] }
  const { data, error } = await client.rpc('guide_mail_candidates', { p_emails: emails })
  if (error != null) throw new Error(`[mail] guides not read: ${error.code}`)
  return {
    guides:      [...new Set(data.map(row => row.guide_id))],
    // A guide without an open client comes with no inquiry; the generated type does not know it.
    openClients: data.map(row => row.inquiry_id as string | null).filter(id => id != null),
  }
}

/**
 * A mail of ours to a guide that answers no mail we know: certain only when the addresses are of one guide
 * and that guide has exactly one open client.
 */
export async function placeGuideMail(client: DbClient, addresses: readonly string[]): Promise<MailPlace | NotPlaced> {
  const { guides, openClients } = await guidesAt(client, addresses)
  if (guides.length === 0) return { reason: 'no guide' }
  if (guides.length > 1) return { reason: 'several guides' }
  if (openClients.length === 0) return { reason: 'no open client' }
  if (openClients.length > 1) return { reason: 'several open clients' }
  return { inquiryId: openClients[0], counterpart: 'guide', counterpartId: guides[0] }
}

/**
 * A mail of ours in a known thread: the thread names the inquiry, the recipients say whom it was written
 * to. A client's mail forwarded to a guide cites the client's thread and is still a mail to the guide.
 * With the client among the recipients it is a mail to the client; at addresses nobody knows it stays on
 * the side of the thread.
 */
export async function placeInThread(client: DbClient, thread: MailPlace, addresses: readonly string[]): Promise<MailPlace | NotPlaced> {
  const { data, error } = await client.from('inquiries').select('angler_email').eq('id', thread.inquiryId).single()
  if (error != null) throw new Error(`[mail] client of the thread not read: ${error.code}`)
  const { inquiryId } = thread
  if (addresses.includes(data.angler_email?.trim().toLowerCase() ?? '')) return { inquiryId, counterpart: 'angler', counterpartId: null }

  const { guides } = await guidesAt(client, addresses)
  if (guides.length === 1) return { inquiryId, counterpart: 'guide', counterpartId: guides[0] }
  if (guides.length === 0 || (thread.counterpartId != null && guides.includes(thread.counterpartId))) return thread
  return { reason: 'several guides' }
}
