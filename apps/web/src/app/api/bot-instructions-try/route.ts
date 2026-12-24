/**
 * POST /api/bot-instructions-try — try-out for the bot instructions editor (FA-A.18).
 *
 * The panel editor lets staff test an unsaved text on a real inquiry before saving it.
 * This route builds the draft without storing it: the Anthropic key stays on the site,
 * the assembled prompt never reaches the browser, and the inquiry is not modified.
 *
 * Auth: `Authorization: Bearer <PANEL_SITE_SECRET>` + actorId must be a team member.
 * Input: { actorId, inquiryId, kind, body }
 * Output: { text } — the draft e-mail the bot would write, as plain text.
 *
 * Always drafts as an e-mail to the angler (channel='email', counterpart='angler').
 */
import { z } from 'zod'
import { buildDraftContent, DraftReplyError, type KnowledgeOverrides } from '@fa/core/ai/draft-reply'
import { aiConfig } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'
import { areProvidersFaked, fakeDraftComplete } from '@/lib/provider-fake'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const Body = z.strictObject({
  actorId:    z.string().uuid(),
  inquiryId:  z.string().uuid(),
  /** Which kind's text is being replaced. */
  kind:       z.enum(['instructions', 'tone']),
  /** The unsaved text. At most 32 000 characters. */
  body:       z.string().min(1).max(32_000),
})

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })

  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })

  const { actorId, inquiryId, kind, body } = parsed.data
  if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  const overrides: KnowledgeOverrides = kind === 'instructions'
    ? { instructionsBody: body }
    : { toneBody: body }

  try {
    const { text } = await buildDraftContent(
      {
        inquiryId,
        counterpart:   'angler',
        channel:       'email',
        apiKey:        aiConfig.anthropicApiKey,
        complete:      areProvidersFaked() ? fakeDraftComplete : undefined,
        allowFormOnly: true,
      },
      overrides,
    )
    return panelAnswer(200, { text })
  } catch (err) {
    if (err instanceof DraftReplyError) {
      console.error('[bot-instructions-try] draft failed:', err.message)
      // Only "nothing to draft from" errors are shown to the person — anything else is internal.
      if (err.message.startsWith('Cannot draft a reply:')) {
        return panelAnswer(422, { error: err.message.slice(0, 300) })
      }
      return panelAnswer(422, { error: 'The try-out could not be completed. Please try again.' })
    }
    console.error('[bot-instructions-try] unexpected error:', err instanceof Error ? err.message : 'unknown error')
    return panelAnswer(500, { error: 'The try-out could not be completed. Please try again.' })
  }
}
