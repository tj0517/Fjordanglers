/**
 * sendMessage — the one path for all outbound messages that a provider carries. FA-1.12.
 * saveSentByHand — for an SMS the person sends from their own phone. FA-A.46.
 *
 * Inserts a messages row (status 'queued'), sends via the channel adapter,
 * updates status to 'sent'/'failed', and emits message.sent.
 * If this is the first outbound message to a guide on this inquiry, also
 * emits guide.contacted.
 *
 * SERVER-ONLY: `./messages/*` and `./channels/*` have no browser export (package.json), so a client
 * component importing them does not build. Callers in apps/web: src/actions/messages.ts and
 * packages/core/src/ai/auto-send.ts; provider settings come in as `channels`, the package reads no env.
 */

import type { DbClient } from '@fa/db/db-client'
import { emitEvent, type EventActor } from '../events/emit'
import { emailAdapter } from '../channels/email'
import { whatsappAdapter } from '../channels/whatsapp'
import { instagramAdapter } from '../channels/instagram'
import { smsAdapter, smsAvailability, smsConfigured, SmsRefusedError } from '../channels/sms'
import type { ChannelConfig } from '../channels/config'
import type { EmailAttachment } from '../channels/types'
import { headerLine, replySubject, threadSubjectOf } from '../channels/email-ids'
import type { EventChannel } from '../events/types'
import type { Json } from '@fa/db/database.types'
import type { StoredAttachment } from '@fa/db/shared/message-attachments'
import { followUpMark } from './follow-up-mark'
import { loadEmailThread, NO_THREAD, setEmailThreadSubject, type EmailThread } from './email-thread'

/** Thrown when sendMessage cannot promote a draft — row not found or already sent. */
export class DraftNotFoundError extends Error {
  constructor(draftId: string) {
    super(`[sendMessage] draft row not found or already promoted (id=${draftId}). The draft may have been sent already or the channel/counterpart changed.`)
    this.name = 'DraftNotFoundError'
  }
}

export interface SendMessageParams {
  inquiryId:     string
  /** `sms`: Twilio, +1 numbers only — refused in the adapter before the provider is called (FA-A.24). */
  channel:       'email' | 'whatsapp' | 'instagram' | 'sms'
  counterpart:   'angler' | 'guide'
  /** Email address or phone number of the counterpart. */
  to:            string
  subject?:      string
  body:          string
  draftedBy:     'admin' | 'agent'
  /** When provided, UPDATE this existing draft row instead of inserting a new one. */
  draftId?:      string
  actor:         EventActor
  /** guides.id — only when counterpart='guide'. */
  counterpartId?: string | null
  /**
   * Email to the client only: leave the running thread and start a new one under `subject`.
   * Without it the subject is locked to "Re: " + the thread's subject, whatever `subject` says.
   */
  startNewThread?: boolean
  /** Email only: files that go out with the mail, already checked (see ./attachments). */
  attachments?:  readonly SentAttachment[]
  /** The client's offer goes out with this message: the follow-ups start again from it (FA-A.47). */
  carriesOffer?: boolean
  /**
   * WA only: pre-approved Meta template name. Required when canSendFreeform is false.
   * If not provided and the 24-h window is closed, send() throws.
   */
  templateName?: string
}

/** A checked file: what goes to the provider, and what is kept with the message. */
export interface SentAttachment {
  file:   EmailAttachment
  /** The entry stored in `messages.media`. */
  stored: StoredAttachment
}

/** The subject a first mail to a client goes out with when none was given. */
const DEFAULT_THREAD_SUBJECT = 'Your trip with FjordAnglers'

export interface SendMessageResult {
  messageId: string
  threadKey: string | null
}

export async function sendMessage(
  client: DbClient,
  params: SendMessageParams,
  channels: ChannelConfig,
): Promise<SendMessageResult> {
  const {
    inquiryId, channel, counterpart, to, body,
    draftedBy, draftId, actor, counterpartId,
  } = params
  // SMS: the +1 rule and the settings are checked before the draft is touched or anything is sent.
  if (channel === 'sms') {
    const sms = smsAvailability(to, smsConfigured(channels.sms))
    if (!sms.ok) throw new SmsRefusedError(sms.reason)
  }

  const attachments = channel === 'email' ? params.attachments ?? [] : []
  const media = attachments.length > 0 ? (attachments.map(a => ({ ...a.stored })) as Json) : undefined

  // 0. Email: the thread this mail joins decides its subject and its headers.
  let thread: EmailThread = NO_THREAD
  let subject = params.subject
  let namesThread = false
  if (channel === 'email') {
    const startNew = counterpart === 'angler' && params.startNewThread === true
    if (!startNew) thread = await loadEmailThread(client, { inquiryId, counterpart, counterpartId }, channels.email)
    if (counterpart === 'angler') {
      if (thread.subject != null) {
        subject = replySubject(thread.subject)
      } else {
        subject = headerLine(params.subject ?? '') || DEFAULT_THREAD_SUBJECT
        namesThread = true
      }
    } else {
      subject = headerLine(params.subject ?? '') || undefined
    }
  }

  // Read before the message exists: which follow-up it is depends on what was there before it.
  const mark = counterpart !== 'angler' ? {} : params.carriesOffer === true ? { offer: true } : await followUpMark(client, inquiryId)

  // 1. Acquire message row — update existing draft if draftId given, else insert new
  let messageId: string

  if (draftId != null) {
    // Guard: only promote if the row is still a draft for this exact inquiry/channel/counterpart.
    // 0 rows → stale id (already sent) or channel/counterpart mismatch.
    const { data: promoted, error: updateErr } = await client
      .from('messages')
      .update({
        body,
        subject:     subject ?? null,
        status:      'queued',
        drafted_by:  draftedBy,
        occurred_at: new Date().toISOString(),
        ...(media !== undefined ? { media } : {}),
      })
      .eq('id', draftId)
      .eq('inquiry_id', inquiryId)
      .eq('channel', channel)
      .eq('counterpart', counterpart)
      .eq('status', 'draft')
      .select('id')

    if (updateErr != null) {
      throw new Error(`[sendMessage] draft update failed: ${updateErr.message}`)
    }
    if (promoted == null || promoted.length === 0) {
      throw new DraftNotFoundError(draftId)
    }
    messageId = draftId
  } else {
    const { data: inserted, error: insertErr } = await client
      .from('messages')
      .insert({
        inquiry_id:     inquiryId,
        channel,
        direction:      'outbound',
        counterpart,
        counterpart_id: counterpartId ?? null,
        subject:        subject ?? null,
        body,
        status:         'queued',
        drafted_by:     draftedBy,
        occurred_at:    new Date().toISOString(),
        ...(media !== undefined ? { media } : {}),
      })
      .select('id')
      .single()

    if (insertErr != null || inserted == null) {
      throw new Error(`[sendMessage] insert failed: ${insertErr?.message ?? 'no row returned'}`)
    }
    messageId = inserted.id
  }

  // 2. Send via adapter
  let externalId: string | null = null
  let newThreadKey: string | null = null
  let emailMessageId: string | null = null
  let sendError: string | null = null

  try {
    if (channel === 'email') {
      const result = await emailAdapter.send({
        to, subject, body,
        inReplyTo:   thread.inReplyTo,
        references:  thread.references,
        attachments: attachments.map(a => a.file),
      }, channels.email)
      externalId     = result.externalId
      emailMessageId = result.messageId ?? null
    } else if (channel === 'whatsapp') {
      // Fetch last inbound WA message to determine if 24-h freeform window is open
      const { data: lastInbound } = await client
        .from('messages')
        .select('occurred_at')
        .eq('inquiry_id', inquiryId)
        .eq('channel', 'whatsapp')
        .eq('direction', 'inbound')
        .order('occurred_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      const lastInboundAt = lastInbound?.occurred_at ? new Date(lastInbound.occurred_at as string) : null
      const result = await whatsappAdapter.send({
        to, body, templateName: params.templateName, lastInboundAt,
      }, channels.whatsapp)
      externalId   = result.externalId
      newThreadKey = result.threadKey
    } else if (channel === 'instagram') {
      const result = await instagramAdapter.send({ to, body }, channels.instagram)
      externalId   = result.externalId
      newThreadKey = result.threadKey
    } else if (channel === 'sms') {
      const result = await smsAdapter.send({ to, body }, channels.sms)
      externalId   = result.externalId
      newThreadKey = result.threadKey
    }
  } catch (err) {
    sendError = err instanceof Error ? err.message : String(err)
    console.error(`[sendMessage] send failed for ${messageId}:`, err)
  }

  // 3. Update message with result
  await client
    .from('messages')
    .update({
      status:      sendError != null ? 'failed' : 'sent',
      external_id: externalId,
      thread_key:  newThreadKey,
      ...(channel === 'email' && sendError == null
        ? { email_message_id: emailMessageId, email_in_reply_to: thread.inReplyTo, email_references: thread.references }
        : {}),
    })
    .eq('id', messageId)

  if (sendError != null) {
    throw new Error(`[sendMessage] delivery failed: ${sendError}`)
  }

  // The first mail to the client names the thread; so does a mail that starts a new one on purpose.
  if (channel === 'email' && counterpart === 'angler' && (namesThread || thread.adopted)) {
    await setEmailThreadSubject(client, inquiryId, thread.subject ?? threadSubjectOf(subject))
  }

  // 4. Emit message.sent
  await emitEvent(client, {
    inquiryId,
    type:      'message.sent',
    actor,
    source:    'app',
    channel:   channel as EventChannel,
    messageId,
    payload:   {
      drafted_by: draftedBy,
      ...(params.startNewThread === true && channel === 'email' ? { new_thread: true } : {}),
      ...(attachments.length > 0 ? { attachments: attachments.length } : {}),
      ...mark,
    },
  })

  // 5. If first outbound to guide, emit guide.contacted
  if (counterpart === 'guide') {
    const { count } = await client
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('inquiry_id', inquiryId)
      .eq('counterpart', 'guide')
      .eq('direction', 'outbound')
      .neq('id', messageId)

    if ((count ?? 0) === 0) {
      await emitEvent(client, {
        inquiryId,
        type:      'guide.contacted',
        actor,
        source:    'app',
        channel:   channel as EventChannel,
        messageId,
        payload:   counterpartId != null ? { guide_id: counterpartId } : {},
      })
    }
  }

  return { messageId, threadKey: newThreadKey }
}

/** Thrown when a message sent by hand could not be saved with its event; it is a draft again. */
export class NotSavedError extends Error {
  constructor(detail: string) {
    super(`[saveSentByHand] ${detail}`)
    this.name = 'NotSavedError'
  }
}

/**
 * A message the person sends themselves, from Messages on their phone (FA-A.46): the stored draft becomes a
 * sent message with its `message.sent` marked `by_hand`, and no provider is called. One call can take a
 * draft; when the event cannot be written the draft is put back, so there is never a message without one.
 */
export async function saveSentByHand(
  client: DbClient,
  { inquiryId, draftId, body, draftedBy, actor }: Pick<SendMessageParams, 'inquiryId' | 'body' | 'draftedBy' | 'actor'> & { draftId: string },
): Promise<{ messageId: string }> {
  const mark = await followUpMark(client, inquiryId)
  const { data: taken, error } = await client.from('messages')
    .update({ body, status: 'sent', drafted_by: draftedBy, occurred_at: new Date().toISOString() })
    .eq('id', draftId).eq('inquiry_id', inquiryId).eq('channel', 'sms').eq('counterpart', 'angler').eq('status', 'draft')
    .select('id')
  if (error != null) throw new NotSavedError(error.message)
  if (taken.length === 0) throw new DraftNotFoundError(draftId)
  try {
    await emitEvent(client, {
      inquiryId, type: 'message.sent', actor, source: 'app', channel: 'sms', messageId: draftId,
      payload: { drafted_by: draftedBy, by_hand: true, ...mark },
    })
  } catch (err) {
    const { error: undo } = await client.from('messages').update({ status: 'draft' }).eq('id', draftId)
    if (undo != null) console.error(`[saveSentByHand] ${draftId} stands as sent without its event:`, undo.message)
    throw new NotSavedError(err instanceof Error ? err.message : 'no event')
  }
  return { messageId: draftId }
}
