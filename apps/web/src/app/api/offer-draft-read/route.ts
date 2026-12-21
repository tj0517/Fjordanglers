/**
 * POST /api/offer-draft-read — the new panel asks the site, which holds the Anthropic key, to read an
 * inquiry's thread for the offer drafted on the card (FA-A.26). The answer is facts matched to records
 * (guide, price-list item, anglers, days, dates), never an amount. Nothing is written here.
 */
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { claudeAsk, readOfferFacts } from '@fa/core/offers/card-offer'
import { aiConfig } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'
import { areProvidersFaked, fakeAsk } from '@/lib/provider-fake'

export const dynamic = 'force-dynamic'

const Body = z.strictObject({ inquiryId: z.uuid(), actorId: z.uuid() })

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  if (!await isTeamMember(parsed.data.actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  try {
    const facts = await readOfferFacts(createServiceClient(), parsed.data.inquiryId, areProvidersFaked() ? fakeAsk : claudeAsk(aiConfig.anthropicApiKey))
    return panelAnswer(200, { facts })
  } catch (err) {
    console.error('[offer-draft-read]', err instanceof Error ? err.message : 'unknown error')
    return panelAnswer(502, { error: 'The conversation could not be read' })
  }
}
