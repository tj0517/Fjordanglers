/**
 * POST /api/offer-file-read — the new panel asks the site, which holds the Anthropic key, to read a
 * client's offer file (FA-A.36). The request names the inquiry and the file; the site loads the file
 * itself, and only while it is the current one of that inquiry with the marker on. Nothing is written
 * here: the answer is proposals whose quotes our code found in the file, and the panel records them.
 */
import { z } from 'zod'
import { createServiceClient } from '@fa/db/server'
import { claudeOfferFile } from '@fa/core/ai/read-offer-file'
import { currentOfferFile, readOfferBytes } from '@fa/core/offers/client-offer'
import { readOfferFile } from '@fa/core/offers/read-offer-file'
import { aiConfig } from '@/lib/core-deps'
import { fromPanel, isTeamMember, panelAnswer } from '@/lib/panel-request'
import { areProvidersFaked, fakeOfferFile } from '@/lib/provider-fake'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const Body = z.strictObject({ inquiryId: z.uuid(), fileId: z.uuid(), actorId: z.uuid() })

export async function POST(req: Request): Promise<Response> {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return panelAnswer(400, { error: 'Not a valid request' })
  const { inquiryId, fileId, actorId } = parsed.data
  if (!await isTeamMember(actorId)) return panelAnswer(403, { error: 'Not a member of the team' })

  try {
    const client = createServiceClient()
    const file = await currentOfferFile(client, inquiryId, fileId)
    if (file == null) return panelAnswer(404, { error: 'Not the current offer file of this inquiry' })
    const bytes = await readOfferBytes(client, file.path)
    if (bytes == null) throw new Error('the file is not in storage')
    const ask = areProvidersFaked() ? fakeOfferFile : claudeOfferFile(aiConfig.anthropicApiKey)
    return panelAnswer(200, await readOfferFile(bytes, file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'docx', ask))
  } catch (err) {
    // The name only: a message could hold what the file says.
    console.error('[offer-file-read]', fileId, err instanceof Error ? err.name : 'unknown error')
    return panelAnswer(502, { error: 'The file could not be read' })
  }
}
