/**
 * A guide's reply to one of our mails (FA-7.19): stored as a guide message of the inquiry, with its
 * event. It is not a client message — the caller starts no AI and no client phase logic for it.
 */
import type { DbClient } from '@fa/db/db-client'
import { emitEvent } from '../events/emit'

export interface GuideReply {
  inquiryId:   string
  guideId:     string | null
  /** The provider's id of the received mail: a second delivery of the same mail stores nothing. */
  externalId:  string
  subject:     string
  body:        string
  /** Thread headers, already validated where the mail was read. */
  messageId:   string | null
  inReplyTo:   string | null
  references:  string[]
}

/** Returns false when this mail is already stored (the webhook was delivered twice). Throws on any other failure. */
export async function recordGuideReply(client: DbClient, reply: GuideReply): Promise<boolean> {
  const { data, error } = await client.from('messages').insert({
    inquiry_id:        reply.inquiryId,
    direction:         'inbound',
    channel:           'email',
    counterpart:       'guide',
    counterpart_id:    reply.guideId,
    body:              reply.body,
    subject:           reply.subject || null,
    external_id:       reply.externalId,
    status:            'received',
    drafted_by:        null,
    occurred_at:       new Date().toISOString(),
    email_message_id:  reply.messageId,
    email_in_reply_to: reply.inReplyTo,
    email_references:  reply.references,
  }).select('id').single()

  if (error != null) {
    if (error.code === '23505') return false
    throw new Error(`[guide-reply] message insert failed: ${error.message}`)
  }

  await emitEvent(client, {
    inquiryId: reply.inquiryId,
    type:      'message.received',
    actor:     { kind: 'guide', id: reply.guideId },
    source:    'webhook',
    channel:   'email',
    messageId: data.id,
  })
  return true
}
