/**
 * POST /api/deposit-link-create — the new panel, which has no Stripe key, asks the site to create the
 * deposit link of an inquiry's current offer (FA-A.26). The body names the inquiry, the offer the person
 * saw and that person, and in `terms` the amounts and the text they confirmed (FA-A.46), which
 * createCardLink() checks and saves with the offer first. A panel from before FA-A.46 sends no `terms`: the
 * link is then for the saved offer. No message is drafted. The site can do nothing else here.
 */
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { createCardLink, LinkTerms } from '@fa/core/offers/card-offer'
import { depositLinkDeps, funnelDeps, stripe } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'

export const dynamic = 'force-dynamic'

const Body = z.strictObject({ inquiryId: z.uuid(), offerId: z.uuid(), actorId: z.uuid(), terms: LinkTerms.optional() })

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const { inquiryId, offerId, actorId, terms } = parsed.data
  if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  const result = await createCardLink(
    createServiceClient(),
    { inquiryId, offerId, actor: { kind: 'admin', id: actorId }, terms },
    { stripe, siteUrl: depositLinkDeps.siteUrl, funnel: funnelDeps },
  )
  return result.success
    ? panelAnswer(200, { url: result.url, ...(result.draftError != null ? { warning: result.draftError } : {}) })
    : panelAnswer(422, { error: result.error })
}
