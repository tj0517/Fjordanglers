/**
 * POST /api/offer-brief-read — the new panel asks the site, which holds the Anthropic key, to read the
 * conversation with a client for the form "Ask for an offer" (FA-A.42). The answer is a proposal a person
 * corrects and accepts; its deadline carries words our code found in the conversation. Nothing is written.
 */
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { claudeOfferBrief } from '@fa/core/ai/read-offer-brief'
import { readOfferBrief } from '@fa/core/offers/offer-brief'
import { aiConfig } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'
import { areProvidersFaked, fakeOfferBrief } from '@/lib/provider-fake'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const Body = z.strictObject({ inquiryId: z.uuid(), actorId: z.uuid() })

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const { inquiryId, actorId } = parsed.data
  if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  try {
    const ask = areProvidersFaked() ? fakeOfferBrief : claudeOfferBrief(aiConfig.anthropicApiKey)
    return panelAnswer(200, await readOfferBrief(createServiceClient(), inquiryId, ask))
  } catch (err) {
    // The name only: a message could hold what the client wrote.
    console.error('[offer-brief-read]', inquiryId, err instanceof Error ? err.name : 'unknown error')
    return panelAnswer(502, { error: 'The conversation could not be read' })
  }
}
