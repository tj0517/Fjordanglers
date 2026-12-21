'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { askSite, SiteError } from '@/lib/cms/public-site'

// The reply composer of the inquiry card (FA-A.24). Who is calling first, then the shape of the input;
// the site, which holds the AI, Resend and Twilio keys, does the rest through @fa/core and checks the
// person again. Arguments are `unknown`: anyone can post anything to a server action.

export type ReplyDraftAnswer = { ok: true; draftId: string; text: string } | { ok: false; message: string }
export type ReplySendAnswer = { ok: true } | { ok: false; message: string; draftId: string | null }

/** As CARD_REPLY_CHANNELS in @fa/core/messages/card-reply; the site checks it again. */
const CHANNELS = ['email', 'sms'] as const
const DraftInput = z.object({ inquiryId: z.uuid(), channel: z.enum(CHANNELS), hint: z.string().max(500) })
const SendInput = z.object({ inquiryId: z.uuid(), channel: z.enum(CHANNELS), draftId: z.uuid(), body: z.string().max(20_000) })
const DraftAnswer = z.object({ draftId: z.uuid(), text: z.string() })
const SendAnswer = z.union([
  z.object({ messageId: z.uuid() }),
  z.object({ messageId: z.null(), error: z.string(), draftId: z.uuid() }),
])

const BAD_INPUT = 'This request is not valid.'
const reasonOf = (error: unknown, fallback: string) => error instanceof SiteError && error.status < 500 && error.reason != null ? error.reason : fallback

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
    revalidatePath('/inquiries')
    revalidatePath(`/inquiries/${inquiryId}`)
  }
}
