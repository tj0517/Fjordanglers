/**
 * Automatic mails in the conversation (FA-7.19): "Inquiry received" and the deposit link mail are
 * part of the client's thread, so they are stored with it — marked `automatic`, written by no one.
 *
 * An automatic row is not a human reply: it does not count as a takeover or a first response, is
 * not shown to the AI or the judge as something a person wrote, and does not change the Inquiries
 * list. Every reader of `messages` that asks "who spoke" filters `automatic = false`.
 *
 * Call it only after the mail really went out; the caller treats a failure here as a logged
 * warning — the mail is already with the client.
 */

import type { DbClient } from '@fa/db/db-client'
import { emitEvent } from '../events/emit'
import { headerLine, normalizeMessageId, parseMessageIds, threadSubjectOf } from '../channels/email-ids'
import type { EmailThread } from './email-thread'
import { setEmailThreadSubject } from './email-thread'

export interface AutomaticEmail {
  inquiryId:  string
  /** Which mail: the key of its texts. */
  template:   string
  subject:    string
  /** The plain-text part, as sent. */
  body:       string
  /** Resend id. Null when nothing was really sent (fake mode). */
  externalId: string | null
  /** The Message-ID a mailbox sees. Null when not known yet. */
  messageId:  string | null
  /** The thread the mail was sent into. */
  thread:     EmailThread
}

export async function recordAutomaticEmail(client: DbClient, mail: AutomaticEmail): Promise<string> {
  const { data, error } = await client
    .from('messages')
    .insert({
      inquiry_id:        mail.inquiryId,
      channel:           'email',
      direction:         'outbound',
      counterpart:       'angler',
      subject:           headerLine(mail.subject),
      body:              mail.body,
      status:            'sent',
      drafted_by:        null,
      automatic:         true,
      external_id:       mail.externalId,
      email_message_id:  normalizeMessageId(mail.messageId),
      email_in_reply_to: normalizeMessageId(mail.thread.inReplyTo),
      email_references:  parseMessageIds([...mail.thread.references]),
      occurred_at:       new Date().toISOString(),
    })
    .select('id')
    .single()
  if (error != null || data == null) throw new Error(`[automatic-email] insert failed: ${error?.message ?? 'no row returned'}`)

  if (mail.thread.subject == null || mail.thread.adopted) {
    await setEmailThreadSubject(client, mail.inquiryId, mail.thread.subject ?? threadSubjectOf(mail.subject))
  }

  await emitEvent(client, {
    inquiryId: mail.inquiryId,
    type:      'message.sent',
    actor:     { kind: 'system' },
    source:    'app',
    channel:   'email',
    messageId: data.id,
    payload:   { automatic: true, template: mail.template },
  })
  return data.id
}
