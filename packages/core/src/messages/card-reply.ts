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
 * A reply a person typed without a draft (FA-A.38) takes the same way: the browser gives the text an id,
 * the row is stored under it as a draft just before the send, and only one send can take it. `written`
 * says so, and the message is stored as written by a person.
 *
 * Files (FA-A.35): the ones uploaded for this reply and the client's current offer file. All checks, and
 * the copy of the offer into the reply's bucket, happen before the draft is taken for sending. A reply that
 * went out with the offer closes the order it answers (FA-A.42).
 *
 * "SMS from my phone" (FA-A.46), `fromPhone`: the same drafts and the same double-send protection, but the
 * message is only saved, as sent by hand; the person presses send in Messages. Twilio's rules do not apply.
 *
 * SERVER-ONLY.
 */
import { z } from 'zod'
import type { DbClient } from '@fa/db/db-client'
import { OFFER_CHANGED_TEXT } from '@fa/db/shared/client-offer'
import {
  ATTACHMENTS_MAX_FILES, ATTACHMENTS_TOTAL_MAX_BYTES, ATTACHMENT_TOO_LARGE_TEXT, FILES_NEED_EMAIL_TEXT, TOO_MANY_ATTACHMENTS_TEXT,
} from '@fa/db/shared/message-attachments'
import { draftReply } from '../ai/draft-reply'
import { HINT_MAX_LENGTH } from '../ai/draft-reply-prompt'
import type { ChannelConfig } from '../channels/config'
import { phoneSmsOption } from '../channels/phone-sms'
import { SMS_UNAVAILABLE_TEXT, smsAvailability, smsConfigured, SmsRefusedError, type SmsUnavailable } from '../channels/sms'
import type { EventActor } from '../events/emit'
import { currentOfferFile, readOfferBytes } from '../offers/client-offer'
import { closeOfferRequestWith } from '../offers/offer-requests'
import { FOLLOW_UP_STEPS, standingOf, warsawDayOf } from '../inquiries/follow-up'
import { readStandingFacts } from '../inquiries/standing'
import { afterTripMessageSent } from '../inquiries/after-trip'
import { AttachmentError, loadAttachments, removeAttachmentUpload, storeAttachment } from './attachments'
import { DraftNotFoundError, NotSavedError, saveSentByHand, sendMessage, type SentAttachment } from './send'

const CARD_REPLY_CHANNELS = ['email', 'sms'] as const
type CardReplyChannel = typeof CARD_REPLY_CHANNELS[number]

/** Twilio's limit for one message (it splits it into parts itself). */
const SMS_MAX_LENGTH = 1600
const EMAIL_MAX_LENGTH = 20_000

const inquiryId = z.uuid()
const channel = z.enum(CARD_REPLY_CHANNELS)

/** The SMS goes from the person's own phone (FA-A.46). Only with the channel `sms`. */
const fromPhone = z.literal(true).optional()
const PHONE_IS_SMS = 'only an SMS goes from a phone'

/** Which follow-up to write (FA-A.47); absent for an ordinary reply. */
const followUp = z.literal(FOLLOW_UP_STEPS).optional()

export const CardDraftInput = z.object({ inquiryId, channel, hint: z.string().trim().max(HINT_MAX_LENGTH).default(''), fromPhone, followUp })
export type CardDraftInput = z.infer<typeof CardDraftInput>

/** The files of a reply, all optional: a reply without files says nothing about them. */
export const CardReplyFiles = {
  /** Files uploaded for this reply. */
  attachmentPaths: z.array(z.string().max(300)).max(ATTACHMENTS_MAX_FILES).optional(),
  /** The version of the client's offer the person attached; it must still be the current one. */
  offerFileId:     z.uuid().optional(),
}

export const CardReplyKind = {
  /** Typed by a person: `draftId` is an id the browser made for this text, not a stored draft. */
  written:   z.literal(true).optional(),
  /** The ready after-trip message: sending it ticks the after-trip contact. */
  afterTrip: z.literal(true).optional(),
  fromPhone,
}

export const CardSendInput = z.object({
  inquiryId, channel, draftId: z.uuid(), body: z.string().trim().min(1).max(EMAIL_MAX_LENGTH),
  ...CardReplyFiles, ...CardReplyKind,
}).refine(i => i.channel !== 'sms' || i.body.length <= SMS_MAX_LENGTH, { message: 'too long for an SMS', path: ['body'] })
  .refine(i => i.channel !== 'sms' || (i.offerFileId == null && (i.attachmentPaths ?? []).length === 0), { message: FILES_NEED_EMAIL_TEXT, path: ['attachmentPaths'] })
  .refine(i => !i.fromPhone || i.channel === 'sms', { message: PHONE_IS_SMS, path: ['fromPhone'] })
export type CardSendInput = z.infer<typeof CardSendInput>

/** A refusal for a person. `draftId`: the text was kept as a new draft, send that one next time. */
export class CardReplyError extends Error {
  constructor(message: string, readonly draftId: string | null = null) {
    super(message)
    this.name = 'CardReplyError'
  }
}

const NOT_NOW = 'This follow-up does not fit any more: the inquiry has changed. Reload the page.'
const SENT_ALREADY = 'This draft was sent already. Generate a new one for another message.'
const WRITTEN_SENT_ALREADY = 'This message was sent already. Reload the page to write another one.'

async function recipient(client: DbClient, { inquiryId: id, channel: to, fromPhone: byHand }: Pick<CardSendInput, 'inquiryId' | 'channel' | 'fromPhone'>, channels: ChannelConfig): Promise<string> {
  const { data, error } = await client.from('inquiries').select('angler_email, angler_phone').eq('id', id).maybeSingle()
  if (error != null) throw new Error(`inquiry: ${error.message}`)
  if (data == null) throw new CardReplyError('This inquiry does not exist.')
  if (to === 'email') {
    if (!data.angler_email?.trim()) throw new CardReplyError('No e-mail yet. Add one to reply by e-mail.')
    return data.angler_email
  }
  if (byHand) {
    const phone = phoneSmsOption(data.angler_phone)
    if (!phone.ok) throw new CardReplyError(phone.text)
    return phone.number
  }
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

/** The follow-up the browser asked for, when the inquiry still waits for the client; checked here again. */
async function followUpOf(client: DbClient, { inquiryId: id, followUp: step }: CardDraftInput) {
  if (step == null) return null
  const facts = await readStandingFacts(client, id)
  if (facts == null || !standingOf(facts, warsawDayOf(Date.now())).steps.includes(step)) throw new CardReplyError(NOT_NOW)
  return { step, facts }
}

/** Writes the draft and stores it as the inquiry's draft for this channel; nothing is sent. */
export async function draftCardReply(client: DbClient, input: CardDraftInput, deps: CardDraftDeps): Promise<{ draftId: string; text: string }> {
  await recipient(client, input, deps.channels)
  const result = await draftReply({
    inquiryId: input.inquiryId, counterpart: 'angler', channel: input.channel, hint: input.hint, followUp: await followUpOf(client, input),
    apiKey: deps.apiKey, complete: deps.complete, allowFormOnly: true,
  })
  return { draftId: result.draftId, text: result.text }
}

/**
 * The files the reply goes out with, checked: this inquiry's own, the offer still the current one, at
 * most 10 and 25 MB together. The offer is copied, so the message keeps what went out; `copy` is that
 * object's path, for the caller to remove when nothing is sent.
 */
async function replyFiles(client: DbClient, input: CardSendInput): Promise<{ files: SentAttachment[]; copy: string | null }> {
  const { inquiryId, offerFileId } = input
  if (offerFileId == null) return { files: await loadAttachments(client, inquiryId, input.attachmentPaths), copy: null }

  const offer = await currentOfferFile(client, inquiryId, offerFileId)
  if (offer == null) throw new CardReplyError(OFFER_CHANGED_TEXT)
  const [files, bytes] = await Promise.all([loadAttachments(client, inquiryId, input.attachmentPaths), readOfferBytes(client, offer.path)])
  if (bytes == null) throw new AttachmentError(`"${offer.name}" could not be read. Remove it and attach it again.`)
  if (files.length + 1 > ATTACHMENTS_MAX_FILES) throw new AttachmentError(TOO_MANY_ATTACHMENTS_TEXT)
  if (files.reduce((sum, f) => sum + f.stored.size, bytes.length) > ATTACHMENTS_TOTAL_MAX_BYTES) throw new AttachmentError(ATTACHMENT_TOO_LARGE_TEXT)

  const copied = await storeAttachment(client, inquiryId, offer.name, bytes)
  // Reading and copying take a moment: a change made meanwhile stops the send too.
  if (await currentOfferFile(client, inquiryId, offerFileId) == null) {
    await removeAttachmentUpload(client, inquiryId, copied.stored.path)
    throw new CardReplyError(OFFER_CHANGED_TEXT)
  }
  return { files: [copied, ...files], copy: copied.stored.path }
}

/** Sends exactly the draft `draftId`, with the text the person left in it and the files attached to it. */
export async function sendCardReply(
  client: DbClient,
  input: CardSendInput,
  actor: EventActor,
  channels: ChannelConfig,
): Promise<{ messageId: string }> {
  const to = await recipient(client, input, channels)

  const sentAlready = input.written ? WRITTEN_SENT_ALREADY : SENT_ALREADY
  const { data: stored, error } = await client.from('messages').select('drafted_by, inquiry_id, channel, counterpart, status')
    .eq('id', input.draftId).maybeSingle()
  if (error != null) throw new Error(`draft: ${error.message}`)
  const isDraft = stored != null && stored.inquiry_id === input.inquiryId && stored.channel === input.channel
    && stored.counterpart === 'angler' && stored.status === 'draft'
  if (!isDraft && (stored != null || !input.written)) {
    // The answer to the first click was lost: the message is saved, and Messages still has to be opened.
    if (input.fromPhone && await savedByHand(client, input)) return { messageId: input.draftId }
    throw new CardReplyError(sentAlready)
  }
  const draftedBy = stored?.drafted_by === 'agent' ? 'agent' : 'admin'
  const { files, copy } = await replyFiles(client, input)

  let messageId: string
  try {
    if (stored == null) await storeWritten(client, input);
    ({ messageId } = input.fromPhone ? await saveSentByHand(client, { ...input, draftedBy, actor }) : await sendMessage(client, {
      inquiryId: input.inquiryId, channel: input.channel, counterpart: 'angler', to, body: input.body,
      draftedBy, draftId: input.draftId, actor, attachments: files, carriesOffer: input.offerFileId != null,
    }, channels))
  } catch (err) {
    // Stays when the message was taken and the provider refused it: it is what that attempt carried.
    if (copy != null) await removeAttachmentUpload(client, input.inquiryId, copy)
    if (err instanceof DraftNotFoundError) throw new CardReplyError(sentAlready)
    if (err instanceof SmsRefusedError) throw err
    if (input.fromPhone) {
      console.error('[card-reply] not saved as sent by hand:', err instanceof NotSavedError ? err.message : 'unknown error')
      throw new CardReplyError('Not saved, so Messages was not opened. Please try again.', input.draftId)
    }
    // The provider failed after the draft was taken: the row is 'failed'. Keep the text as a new draft,
    // so the person can send it again without losing it.
    console.error('[card-reply] delivery failed:', err instanceof Error ? err.message : 'unknown error')
    const { data: kept } = await client.from('messages').insert({
      inquiry_id: input.inquiryId, channel: input.channel, direction: 'outbound', counterpart: 'angler',
      body: input.body, status: 'draft', drafted_by: draftedBy, occurred_at: new Date().toISOString(),
    }).select('id').single()
    throw new CardReplyError('Not sent: the provider did not accept it. The text is kept; try Send again.', kept?.id ?? null)
  }
  // The mail is out: a failure here must not say otherwise. The order then waits for "Mark as sent".
  if (input.offerFileId != null) {
    await closeOfferRequestWith(client, { inquiryId: input.inquiryId, messageId, fileId: input.offerFileId, actor }).catch((err: unknown) => {
      console.error('[card-reply] the offer went out, its order was not closed:', err instanceof Error ? err.message : 'unknown error')
    })
  }
  if (input.afterTrip) {
    await afterTripMessageSent(client, { inquiryId: input.inquiryId, messageId, body: input.body, actor }).catch((err: unknown) => {
      console.error('[card-reply] the after-trip message went out, its contact was not ticked:', err instanceof Error ? err.message : 'unknown error')
    })
  }
  return { messageId }
}

/** Whether exactly this text is saved already as sent by hand from this inquiry. */
async function savedByHand(client: DbClient, { inquiryId, draftId, body }: CardSendInput): Promise<boolean> {
  const [message, event] = await Promise.all([
    client.from('messages').select('id').eq('id', draftId).eq('inquiry_id', inquiryId).eq('status', 'sent').eq('body', body).maybeSingle(),
    client.from('inquiry_events').select('id').eq('inquiry_id', inquiryId).eq('type', 'message.sent').eq('message_id', draftId).contains('payload', { by_hand: true }).limit(1),
  ])
  return message.data != null && (event.data ?? []).length > 0
}

/** The row of a typed reply. A second click finds it stored: which of the two sends it, sendMessage() decides. */
async function storeWritten(client: DbClient, input: CardSendInput): Promise<void> {
  const { error } = await client.from('messages').insert({
    id: input.draftId, inquiry_id: input.inquiryId, channel: input.channel, direction: 'outbound', counterpart: 'angler',
    body: input.body, status: 'draft', drafted_by: 'admin', occurred_at: new Date().toISOString(),
  })
  if (error != null && error.code !== '23505') throw new Error(`written reply: ${error.message}`)
}
