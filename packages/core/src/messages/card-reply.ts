/**
 * A reply to the client from the inquiry card of the new panel (FA-A.24): a short hint → Generate draft
 * → the person edits → Send by e-mail or SMS. The panel holds no provider key, so both steps run on the
 * site (apps/web/src/app/api/inquiry-reply-*), behind the panel's secret and requireStaff() in the panel.
 *
 * Double-send protection: Generate stores a `status = 'draft'` row; Send promotes exactly that row
 * through sendMessage(), whose `.eq('status', 'draft')` lets one promotion win — a second send of the
 * same draft is refused (DraftNotFoundError → CardReplyError 'sent'). An SMS to a number that is not
 * +1, or without Twilio settings, is refused before the draft is touched.
 *
 * SERVER-ONLY.
 */
import { z } from 'zod'
import type { DbClient } from '@fa/db/db-client'
import { draftReply } from '../ai/draft-reply'
import { HINT_MAX_LENGTH } from '../ai/draft-reply-prompt'
import type { ChannelConfig } from '../channels/config'
import { SMS_UNAVAILABLE_TEXT, smsAvailability, smsConfigured, SmsRefusedError, type SmsUnavailable } from '../channels/sms'
import type { EventActor } from '../events/emit'
import { DraftNotFoundError, sendMessage } from './send'

const CARD_REPLY_CHANNELS = ['email', 'sms'] as const
type CardReplyChannel = typeof CARD_REPLY_CHANNELS[number]

/** Twilio's limit for one message (it splits it into parts itself). */
const SMS_MAX_LENGTH = 1600
const EMAIL_MAX_LENGTH = 20_000

const inquiryId = z.uuid()
const channel = z.enum(CARD_REPLY_CHANNELS)

export const CardDraftInput = z.object({ inquiryId, channel, hint: z.string().trim().max(HINT_MAX_LENGTH).default('') })
export type CardDraftInput = z.infer<typeof CardDraftInput>

export const CardSendInput = z.object({
  inquiryId, channel, draftId: z.uuid(), body: z.string().trim().min(1).max(EMAIL_MAX_LENGTH),
}).refine(i => i.channel !== 'sms' || i.body.length <= SMS_MAX_LENGTH, { message: 'too long for an SMS', path: ['body'] })
export type CardSendInput = z.infer<typeof CardSendInput>

/** A refusal for a person. `draftId`: the text was kept as a new draft, send that one next time. */
export class CardReplyError extends Error {
  constructor(message: string, readonly draftId: string | null = null) {
    super(message)
    this.name = 'CardReplyError'
  }
}

const SENT_ALREADY = 'This draft was sent already. Generate a new one for another message.'

async function recipient(client: DbClient, id: string, to: CardReplyChannel, channels: ChannelConfig): Promise<string> {
  const { data, error } = await client.from('inquiries').select('angler_email, angler_phone').eq('id', id).maybeSingle()
  if (error != null) throw new Error(`inquiry: ${error.message}`)
  if (data == null) throw new CardReplyError('This inquiry does not exist.')
  if (to === 'email') return data.angler_email
  const sms = smsAvailability(data.angler_phone, smsConfigured(channels.sms))
  if (!sms.ok) throw new SmsRefusedError(sms.reason)
  return data.angler_phone ?? ''
}

/** What the card's composer may offer for SMS: ok, or the reason with its line for a person. */
export type CardSmsOption = { ok: true } | { ok: false; reason: SmsUnavailable; text: string }

/** The SMS option of an inquiry's card; null when there is no such inquiry. */
export async function cardSmsOption(client: DbClient, inquiryId: string, channels: ChannelConfig): Promise<CardSmsOption | null> {
  const { data, error } = await client.from('inquiries').select('angler_phone').eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`inquiry: ${error.message}`)
  if (data == null) return null
  const sms = smsAvailability(data.angler_phone, smsConfigured(channels.sms))
  return sms.ok ? sms : { ok: false, reason: sms.reason, text: SMS_UNAVAILABLE_TEXT[sms.reason] }
}

export interface CardDraftDeps {
  channels: ChannelConfig
  apiKey:   string | undefined
  /** See DraftReplyParams.complete. */
  complete?: (prompt: string) => Promise<string>
}

/** Writes the draft and stores it as the inquiry's draft for this channel; nothing is sent. */
export async function draftCardReply(client: DbClient, input: CardDraftInput, deps: CardDraftDeps): Promise<{ draftId: string; text: string }> {
  await recipient(client, input.inquiryId, input.channel, deps.channels)
  const result = await draftReply({
    inquiryId: input.inquiryId, counterpart: 'angler', channel: input.channel, hint: input.hint,
    apiKey: deps.apiKey, complete: deps.complete, allowFormOnly: true,
  })
  return { draftId: result.draftId, text: result.text }
}

/** Sends exactly the draft `draftId`, with the text the person left in it. */
export async function sendCardReply(
  client: DbClient,
  input: CardSendInput,
  actor: EventActor,
  channels: ChannelConfig,
): Promise<{ messageId: string }> {
  const to = await recipient(client, input.inquiryId, input.channel, channels)

  const { data: draft, error } = await client.from('messages').select('drafted_by')
    .eq('id', input.draftId).eq('inquiry_id', input.inquiryId).eq('channel', input.channel)
    .eq('counterpart', 'angler').eq('status', 'draft').maybeSingle()
  if (error != null) throw new Error(`draft: ${error.message}`)
  if (draft == null) throw new CardReplyError(SENT_ALREADY)

  try {
    const { messageId } = await sendMessage(client, {
      inquiryId: input.inquiryId, channel: input.channel, counterpart: 'angler', to, body: input.body,
      draftedBy: draft.drafted_by === 'agent' ? 'agent' : 'admin', draftId: input.draftId, actor,
    }, channels)
    return { messageId }
  } catch (err) {
    if (err instanceof DraftNotFoundError) throw new CardReplyError(SENT_ALREADY)
    if (err instanceof SmsRefusedError) throw err
    // The provider failed after the draft was taken: the row is 'failed'. Keep the text as a new draft,
    // so the person can send it again without losing it.
    console.error('[card-reply] delivery failed:', err instanceof Error ? err.message : 'unknown error')
    const { data: kept } = await client.from('messages').insert({
      inquiry_id: input.inquiryId, channel: input.channel, direction: 'outbound', counterpart: 'angler',
      body: input.body, status: 'draft', drafted_by: draft.drafted_by, occurred_at: new Date().toISOString(),
    }).select('id').single()
    throw new CardReplyError('Not sent: the provider did not accept it. The text is kept; try Send again.', kept?.id ?? null)
  }
}
