/**
 * POST /api/inquiry-reply — the new panel's reply composer (FA-A.24). The panel holds no Anthropic,
 * Resend or Twilio key, so it asks the site, as for the offer (FA-A.26): `Authorization: Bearer
 * <PANEL_SITE_SECRET>`, the person who clicked named in the body and checked as a member of the team.
 *
 *   { step: 'options', inquiryId }                         → { sms: { ok } | { ok: false, reason } }
 *   { step: 'draft', inquiryId, channel, hint }            → { draftId, text }
 *   { step: 'send', inquiryId, channel, draftId, body }    → { messageId } | { messageId: null, error, draftId }
 *
 * The rules (+1 only, configured, one send per draft) are @fa/core's; this route only passes them on.
 * Refusals come back as { error } for a person; nothing internal is said.
 */
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { SMS_UNAVAILABLE_TEXT, smsAvailability, smsConfigured, SmsRefusedError } from '@fa/core/channels/sms'
import { CardDraftInput, CardReplyError, CardSendInput, draftCardReply, sendCardReply } from '@fa/core/messages/card-reply'
import { DraftReplyError } from '@fa/core/ai/draft-reply'
import { aiConfig, channelConfig } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'
import { areProvidersFaked, fakeDraftComplete } from '@/lib/provider-fake'
import { scheduleInquiryAi } from '@/lib/inquiry-ai'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const actorId = z.uuid()
const Body = z.discriminatedUnion('step', [
  z.strictObject({ step: z.literal('options'), actorId, inquiryId: z.uuid() }),
  z.strictObject({ step: z.literal('draft'), actorId, ...CardDraftInput.shape }),
  z.strictObject({ step: z.literal('send'), actorId, inquiryId: z.uuid(), channel: z.enum(['email', 'sms']), draftId: z.uuid(), body: z.string() }),
])

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const input = parsed.data
  if (!await isTeamMember(input.actorId)) return panelAnswer(403, { error: 'Not a member of the team' })
  const db = createServiceClient()

  try {
    if (input.step === 'options') {
      const { data, error } = await db.from('inquiries').select('angler_phone').eq('id', input.inquiryId).maybeSingle()
      if (error != null || data == null) return panelAnswer(404, { error: 'This inquiry does not exist.' })
      const sms = smsAvailability(data.angler_phone, smsConfigured(channelConfig.sms))
      return panelAnswer(200, { sms: sms.ok ? sms : { ok: false, reason: sms.reason, text: SMS_UNAVAILABLE_TEXT[sms.reason] } })
    }
    if (input.step === 'draft') {
      const { draftId, text } = await draftCardReply(db, input, {
        channels: channelConfig, apiKey: aiConfig.anthropicApiKey, complete: areProvidersFaked() ? fakeDraftComplete : undefined,
      })
      return panelAnswer(200, { draftId, text })
    }
    const send = CardSendInput.safeParse(input)
    if (!send.success) {
      return panelAnswer(400, { error: send.error.issues.some(i => i.message === 'too long for an SMS') ? 'Too long for an SMS (1,600 characters at most).' : 'The message is empty.' })
    }
    const { messageId } = await sendCardReply(db, send.data, { kind: 'admin', id: input.actorId }, channelConfig)
    scheduleInquiryAi(input.inquiryId)
    return panelAnswer(200, { messageId })
  } catch (err) {
    if (err instanceof SmsRefusedError) return panelAnswer(422, { error: err.message })
    if (err instanceof CardReplyError) {
      // Not sent, the text kept as a new draft: an answer, not a failure, so the panel gets the new id.
      return err.draftId != null ? panelAnswer(200, { messageId: null, error: err.message, draftId: err.draftId }) : panelAnswer(409, { error: err.message })
    }
    if (err instanceof DraftReplyError) {
      console.error('[inquiry-reply] draft:', err.message)
      return panelAnswer(502, { error: 'The draft could not be written. Please try again.' })
    }
    console.error(`[inquiry-reply] ${input.step}:`, err instanceof Error ? err.message : 'unknown error')
    return panelAnswer(500, { error: input.step === 'send' ? 'Not sent. Please try again.' : 'Something went wrong. Please try again.' })
  }
}
