/**
 * sendMessage — the one path for all outbound messages. FA-1.12.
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
import type { ChannelConfig } from '../channels/config'
import type { EventChannel } from '../events/types'

/** Thrown when sendMessage cannot promote a draft — row not found or already sent. */
export class DraftNotFoundError extends Error {
  constructor(draftId: string) {
    super(`[sendMessage] draft row not found or already promoted (id=${draftId}). The draft may have been sent already or the channel/counterpart changed.`)
    this.name = 'DraftNotFoundError'
  }
}

export interface SendMessageParams {
  inquiryId:     string
  channel:       'email' | 'whatsapp' | 'instagram'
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
  /** Existing thread key (Message-ID of last outbound) for In-Reply-To threading. */
  threadKey?:    string | null
  /**
   * WA only: pre-approved Meta template name. Required when canSendFreeform is false.
   * If not provided and the 24-h window is closed, send() throws.
   */
  templateName?: string
}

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
    inquiryId, channel, counterpart, to, subject, body,
    draftedBy, draftId, actor, counterpartId, threadKey,
  } = params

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
        thread_key:     threadKey ?? null,
        occurred_at:    new Date().toISOString(),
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
  let sendError: string | null = null

  try {
    if (channel === 'email') {
      const result = await emailAdapter.send({ to, subject, body, threadKey }, channels.email)
      externalId   = result.externalId
      newThreadKey = result.threadKey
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
      thread_key:  newThreadKey ?? threadKey ?? null,
    })
    .eq('id', messageId)

  if (sendError != null) {
    throw new Error(`[sendMessage] delivery failed: ${sendError}`)
  }

  // 4. Emit message.sent
  await emitEvent(client, {
    inquiryId,
    type:      'message.sent',
    actor,
    source:    'app',
    channel:   channel as EventChannel,
    messageId,
    payload:   { drafted_by: draftedBy },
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

  return { messageId, threadKey: newThreadKey ?? threadKey ?? null }
}
