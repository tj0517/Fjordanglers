/**
 * POST /api/guide-request-push — the new panel, which holds no push (VAPID) keys, asks the site to push a
 * request it has just sent to the guide's phones (FA-A.27). The body names the inquiry, the request, its
 * `/r/<token>` path and the person who sent it; the site checks the path against the request's stored hash
 * and builds the push text itself. The path goes into the push payload only: never into a log line, an
 * event or an answer. A guide without the app gets nothing and the answer says so.
 */
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { pushJobOf } from '@fa/core/guide-requests/send'
import { notifyGuideOfNewRequest } from '@/lib/push/guide-request-push'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'

export const dynamic = 'force-dynamic'

const Body = z.strictObject({
  inquiryId: z.uuid(),
  requestId: z.uuid(),
  actorId:   z.uuid(),
  path:      z.string().regex(/^\/r\/[A-Za-z0-9_-]{43}$/),
})

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const { inquiryId, requestId, actorId, path } = parsed.data
  if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  const client = createServiceClient()
  const job = await pushJobOf(client, { inquiryId, requestId, path })
  if (job == null) return panelAnswer(422, { error: 'No such request' })
  const result = await notifyGuideOfNewRequest(client, job)
  return panelAnswer(200, { status: result.status })
}
