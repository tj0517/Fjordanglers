/**
 * POST /api/guide-facts-read — the new panel asks the site, which holds the Anthropic key, to read some
 * of a guide's archived messages for one group of fields or the price list (FA-A.15). The site reads the
 * messages itself, only those of this guide's conversations, and answers with the model's proposals and
 * the tokens it used. Nothing is written here: the panel checks every proposal before it proposes it.
 */
import { z } from 'zod'
import { readGuideMessages } from '@fa/db/archive/guide-messages'
import { GUIDE_FACT_TASKS, claudeGuideFacts, readGuideFacts } from '@fa/core/ai/read-guide-facts'
import { aiConfig } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'
import { areProvidersFaked, fakeGuideFacts } from '@/lib/provider-fake'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const Body = z.strictObject({
  guideId:    z.uuid(),
  actorId:    z.uuid(),
  task:       z.enum(GUIDE_FACT_TASKS),
  messageIds: z.array(z.uuid()).min(1).max(200),
})

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const { guideId, actorId, task, messageIds } = parsed.data
  if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  try {
    const messages = await readGuideMessages(guideId, messageIds)
    const reply = await readGuideFacts(
      task,
      messages.map(m => ({ id: m.id, channel: m.channel, from: m.author, at: m.occurredAt, text: m.body })),
      areProvidersFaked() ? fakeGuideFacts : claudeGuideFacts(aiConfig.anthropicApiKey),
    )
    return panelAnswer(200, reply)
  } catch (err) {
    console.error('[guide-facts-read]', task, err instanceof Error ? err.name : 'unknown error')
    return panelAnswer(502, { error: 'The conversations could not be read' })
  }
}
