/**
 * POST /api/location-facts-read — the new panel asks the site, which holds the Anthropic key, to read
 * some archived messages for the facts about one location (FA-A.17). The site reads the location and the
 * messages itself, only what guides wrote in conversations assigned to a guide, and answers with the
 * model's proposals and the tokens it used. Nothing is written here: the panel checks every proposal.
 */
import { z } from 'zod'
import { ANY_GUIDE, readGuideMessages } from '@fa/db/archive/guide-messages'
import { readLocationNames } from '@fa/db/locations/read'
import { LOCATION_MESSAGES_PER_CALL, claudeLocationFacts, readLocationFacts, writtenByGuides } from '@fa/core/ai/read-location-facts'
import { aiConfig } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'
import { areProvidersFaked, fakeLocationFacts } from '@/lib/provider-fake'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const Body = z.strictObject({
  locationId: z.uuid(),
  actorId:    z.uuid(),
  messageIds: z.array(z.uuid()).min(1).max(LOCATION_MESSAGES_PER_CALL),
})

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const { locationId, actorId, messageIds } = parsed.data
  if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  try {
    const names = await readLocationNames(locationId)
    if (names == null) return panelAnswer(404, { error: 'No such location' })
    const reply = await readLocationFacts(
      names.location,
      writtenByGuides(await readGuideMessages(ANY_GUIDE, messageIds)),
      areProvidersFaked() ? fakeLocationFacts : claudeLocationFacts(aiConfig.anthropicApiKey),
    )
    return panelAnswer(200, reply)
  } catch (err) {
    console.error('[location-facts-read]', locationId, err instanceof Error ? err.name : 'unknown error')
    return panelAnswer(502, { error: 'The conversations could not be read' })
  }
}
