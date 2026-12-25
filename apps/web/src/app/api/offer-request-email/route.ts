/**
 * POST /api/offer-request-email — the new panel asks the site, which holds the Resend key, to tell a
 * person of the team that an offer waits to be prepared (FA-A.42). The request names the order only: the
 * address is that person's account, looked up here. What became of the mail is recorded with the order;
 * the panel calls once for each try the database let it take ("Accept and ask", "Send again").
 */
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { readOfferRequestMail, settleOfferEmail } from '@fa/core/offers/offer-requests'
import { sendOfferRequestedFaEmail } from '@/lib/email'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const Body = z.strictObject({ inquiryId: z.uuid(), requestId: z.uuid(), actorId: z.uuid() })

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const { inquiryId, requestId, actorId } = parsed.data
  if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  const db = createServiceClient()
  try {
    const mail = await readOfferRequestMail(db, { inquiryId, requestId })
    if (mail == null) return panelAnswer(409, { error: 'No e-mail is waiting for this order' })
    await sendOfferRequestedFaEmail(mail)
  } catch (err) {
    console.error('[offer-request-email] not sent:', requestId, err instanceof Error ? err.message : 'unknown error')
    // Unrecorded, it counts as failed two minutes later.
    await settleOfferEmail(db, { inquiryId, requestId }, false).catch(() => {})
    return panelAnswer(502, { error: 'The e-mail did not go out' })
  }
  try {
    await settleOfferEmail(db, { inquiryId, requestId }, true)
  } catch (err) {
    // It went out: "Send again" would be a second one, but only the person can tell now.
    console.error('[offer-request-email] sent, but not recorded:', requestId, err instanceof Error ? err.message : 'unknown error')
  }
  return panelAnswer(200, { sent: true })
}
