/**
 * Whether the card's composer may offer SMS (FA-A.24). The site decides — it holds the Twilio settings —
 * through @fa/core's smsAvailability(). When the site cannot be asked, SMS is off with that reason.
 * SERVER-ONLY; the page calling it is behind staffPage().
 */
import { UnauthorizedError } from '@fa/db/auth/guards'
import { z } from 'zod'
import { staffCaller } from '@/lib/auth'
import { askSite } from '@/lib/cms/public-site'

export type SmsOption = { ok: true } | { ok: false; text: string }

const Answer = z.object({ sms: z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), text: z.string() })]) })

export async function smsOptionOf(inquiryId: string): Promise<SmsOption> {
  const caller = await staffCaller()
  if (caller == null) throw new UnauthorizedError('Not authorized — staff role required')
  const { userId } = caller
  try {
    const answer = Answer.safeParse(await askSite('/api/inquiry-reply', { step: 'options', actorId: userId, inquiryId }))
    if (answer.success) return answer.data.sms
  } catch (error) {
    console.error('[inquiries] SMS options could not be read:', error instanceof Error ? error.message : 'unknown error')
  }
  return { ok: false, text: 'SMS could not be checked. Reload the page to try again.' }
}
