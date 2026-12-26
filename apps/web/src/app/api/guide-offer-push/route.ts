/**
 * POST /api/guide-offer-push — "Notify guide" and, after "Change dates", "Notify" on the card of the new
 * panel, which holds no push (VAPID) keys (FA-M.24, FA-A.38). The body names the inquiry, the person who
 * clicked and which of the two it is (the offer unless it says so), nothing else: the recipient, the
 * text and the address are worked out here, and every condition of the button is checked again.
 */
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { notifyGuide } from '@/lib/push/guide-offer-push'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'

export const dynamic = 'force-dynamic'

const Body = z.strictObject({ inquiryId: z.uuid(), actorId: z.uuid(), about: z.enum(['offer', 'dates']).default('offer') })

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const { inquiryId, actorId, about } = parsed.data

  try {
    if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })
    const result = await notifyGuide(createServiceClient(), { inquiryId, actorId, about })
    if (result.status === 'blocked') return panelAnswer(409, { error: result.reason })
    if (result.status === 'sent') return panelAnswer(200, { sent: true })
  } catch (error) {
    // The name only: a message from a lower layer is not trusted to be free of values.
    console.error(`[guide-offer-push] inquiry ${inquiryId}: failed (${error instanceof Error ? error.name : 'unknown'})`)
  }
  return panelAnswer(502, { error: 'The notification did not go out' })
}
