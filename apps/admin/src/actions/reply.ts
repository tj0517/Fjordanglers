'use server'

import { dataChanged } from '@/lib/data-changed'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { FOLLOW_UP_STEPS } from '@fa/core/inquiries/follow-up'
import { AttachmentError, attachmentDownloadUrl, createAttachmentUpload, removeAttachmentUpload, type AttachmentUpload } from '@fa/core/messages/attachments'
import { ATTACHMENTS_MAX_FILES } from '@fa/db/shared/message-attachments'
import { askSite, isSiteBehind, SITE_BEHIND_TEXT, SiteError } from '@/lib/cms/public-site'
import type { OpenFileResult } from '@/lib/use-open-file'

// The reply composer of the inquiry card (FA-A.24). Who is calling first, then the shape of the input;
// the site, which holds the AI, Resend and Twilio keys, does the rest through @fa/core and checks the
// person again. Arguments are `unknown`: anyone can post anything to a server action.

export type ReplyDraftAnswer = { ok: true; draftId: string; text: string } | { ok: false; message: string }
export type ReplySendAnswer = { ok: true } | { ok: false; message: string; draftId: string | null }

/** As CARD_REPLY_CHANNELS in @fa/core/messages/card-reply; the site checks it again. */
const CHANNELS = ['email', 'sms'] as const
const DraftInput = z.object({ inquiryId: z.uuid(), channel: z.enum(CHANNELS), hint: z.string().max(500), fromPhone: z.literal(true).optional(), followUp: z.literal(FOLLOW_UP_STEPS).optional() })
const SendInput = z.object({
  inquiryId: z.uuid(), channel: z.enum(CHANNELS), draftId: z.uuid(), body: z.string().max(20_000),
  attachmentPaths: z.array(z.string().max(300)).max(ATTACHMENTS_MAX_FILES).optional(), offerFileId: z.uuid().optional(),
  written: z.literal(true).optional(), afterTrip: z.literal(true).optional(), fromPhone: z.literal(true).optional(),
})
const FileInput = z.object({ inquiryId: z.uuid(), name: z.string().max(300), size: z.number(), alreadyAttachedBytes: z.number() })
const RemoveFileInput = z.object({ inquiryId: z.uuid(), path: z.string().max(300) })
const OpenFileInput = z.object({ inquiryId: z.uuid(), messageId: z.uuid(), path: z.string().max(300) })
const DraftAnswer = z.object({ draftId: z.uuid(), text: z.string() })
const SendAnswer = z.union([
  z.object({ messageId: z.uuid() }),
  z.object({ messageId: z.null(), error: z.string(), draftId: z.uuid() }),
])

const BAD_INPUT = 'This request is not valid.'
const reasonOf = (error: unknown, fallback: string) => isSiteBehind(error) ? SITE_BEHIND_TEXT : error instanceof SiteError && error.status < 500 && error.reason != null ? error.reason : fallback

export async function generateReplyDraft(input: unknown): Promise<ReplyDraftAnswer> {
  const { userId } = await requireStaff()
  const parsed = DraftInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: BAD_INPUT }
  try {
    const answer = DraftAnswer.safeParse(await askSite('/api/inquiry-reply', { step: 'draft', actorId: userId, ...parsed.data }, 90_000))
    if (!answer.success) return { ok: false, message: 'The draft could not be written. Please try again.' }
    return { ok: true, ...answer.data }
  } catch (error) {
    console.error('[admin/reply] draft failed:', error instanceof Error ? error.message : 'unknown error')
    return { ok: false, message: reasonOf(error, 'The draft could not be written. Please try again.') }
  }
}

export async function sendReply(input: unknown): Promise<ReplySendAnswer> {
  const { userId } = await requireStaff()
  const parsed = SendInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: BAD_INPUT, draftId: null }
  const { inquiryId } = parsed.data
  try {
    const answer = SendAnswer.safeParse(await askSite('/api/inquiry-reply', { step: 'send', actorId: userId, ...parsed.data }, 60_000))
    if (!answer.success) return { ok: false, message: 'It is not known whether this was sent. Reload the page before sending again.', draftId: null }
    if (answer.data.messageId === null) return { ok: false, message: answer.data.error, draftId: answer.data.draftId }
    return { ok: true }
  } catch (error) {
    console.error('[admin/reply] send failed:', error instanceof Error ? error.message : 'unknown error')
    return { ok: false, message: reasonOf(error, 'Not sent. Please try again.'), draftId: null }
  } finally {
    await dataChanged('/inquiries')
    // A reply that carried the offer closes its order (FA-A.42).
    await dataChanged('/today')
    // The after-trip message ticks its contact (FA-A.38).
    await dataChanged('/care')
    await dataChanged(`/inquiries/${inquiryId}`)
  }
}

// ─── Files (FA-A.35) ─────────────────────────────────────────────────────────

/**
 * A signed upload URL for one file of a reply. The file goes from the browser straight to the private
 * bucket; everything is checked again, from what arrived, when the reply is sent.
 */
export async function prepareReplyFile(input: unknown): Promise<({ ok: true } & AttachmentUpload) | { ok: false; message: string }> {
  await requireStaff()
  const parsed = FileInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: BAD_INPUT }
  const { name: fileName, ...rest } = parsed.data
  try {
    return { ok: true, ...await createAttachmentUpload(createServiceClient(), { ...rest, fileName }) }
  } catch (error) {
    if (error instanceof AttachmentError) return { ok: false, message: error.message }
    console.error('[admin/reply] upload failed:', error instanceof Error ? error.message : 'unknown error')
    return { ok: false, message: 'The upload could not start. Try again.' }
  }
}

/** Takes an uploaded file off a reply that was not sent. A file that went out stays. */
export async function removeReplyFile(input: unknown): Promise<void> {
  await requireStaff()
  const parsed = RemoveFileInput.safeParse(input)
  if (parsed.success) await removeAttachmentUpload(createServiceClient(), parsed.data.inquiryId, parsed.data.path)
}

/** A link, valid for a minute, to a file that went out with a message of this inquiry. */
export async function openMessageFile(input: unknown): Promise<OpenFileResult> {
  await requireStaff()
  const parsed = OpenFileInput.safeParse(input)
  const url = parsed.success ? await attachmentDownloadUrl(createServiceClient(), { ...parsed.data, openInBrowser: true }) : null
  return url == null ? { ok: false, message: 'This file is not available.' } : { ok: true, url }
}
