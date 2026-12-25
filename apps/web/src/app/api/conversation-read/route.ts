/**
 * POST /api/conversation-read — the new panel asks the site, which holds the Anthropic key, to read
 * screenshots of a conversation (FA-A.37). multipart/form-data: actorId, and for each picture
 * `screenshot` and `takenOn` (the day it was taken).
 *
 * It answers what stands on the pictures and writes nothing: no database, storage, log or file. Whose
 * conversation it is, is looked up by the panel. Sentry does not see this body (sentry.server.config.ts).
 */
import { z } from 'zod'
import { claudeReadConversation, ConversationReadError, readConversation, SeveralClientsError } from '@fa/core/ai/read-conversation'
import {
  SCREENSHOTS_BODY_LIMIT, SCREENSHOTS_SEVERAL_CLIENTS_STATUS, SCREENSHOTS_SEVERAL_CLIENTS_TEXT, SCREENSHOTS_UNREADABLE_TEXT,
} from '@fa/db/shared/conversation-screens'
import { aiConfig } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'
import { areProvidersFaked } from '@/lib/provider-fake'
import { fakeReadConversation } from '@/lib/provider-fake-conversation'
import { screenshotsOf } from '@/lib/screenshots'

export const dynamic = 'force-dynamic'
/** Ten screenshots are a long answer; the model is given 100 s. */
export const maxDuration = 120

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  if (Number(req.headers.get('content-length') ?? 0) > SCREENSHOTS_BODY_LIMIT) return panelAnswer(413, { error: 'Too large' })
  const form = await req.formData().catch(() => null)
  const actorId = z.uuid().safeParse(form?.get('actorId'))
  if (form == null || !actorId.success) return panelAnswer(400, { error: 'Not a valid request' })
  if (!await isTeamMember(actorId.data)) return panelAnswer(403, { error: 'Not a member of the team' })
  const screenshots = await screenshotsOf(form)
  if (screenshots == null) return panelAnswer(400, { error: SCREENSHOTS_UNREADABLE_TEXT })

  try {
    const conversation = await readConversation(screenshots, areProvidersFaked() ? fakeReadConversation : claudeReadConversation(aiConfig.anthropicApiKey))
    console.info(`[conversation-read] ${screenshots.length} screenshots, ${conversation.messages.length} messages`)
    return panelAnswer(200, conversation)
  } catch (err) {
    // Our own reasons name no content; of any other error only its kind is logged, it could quote the request.
    console.error('[conversation-read]', err instanceof ConversationReadError ? err.message : err instanceof Error ? err.name : 'unknown error')
    if (err instanceof SeveralClientsError) return panelAnswer(SCREENSHOTS_SEVERAL_CLIENTS_STATUS, { error: SCREENSHOTS_SEVERAL_CLIENTS_TEXT })
    return panelAnswer(502, { error: SCREENSHOTS_UNREADABLE_TEXT })
  }
}
