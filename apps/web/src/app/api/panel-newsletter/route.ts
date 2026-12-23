/**
 * POST /api/panel-newsletter — the new panel (a separate deployment) asks the site to show, test, schedule or
 * send a newsletter, or to make a picture ready (FA-7.22). The mail and the Resend key live here.
 *
 * `Authorization: Bearer <PANEL_SITE_SECRET>`, compared in constant time; no secret configured = every
 * call is refused. The body is a closed shape and names the panel person by id; that account's role is
 * read again here before anything else happens. No request carries an address, a mail or a count.
 */
import { panelSiteSecret, sameSecret } from '@fa/db/cms/shared-secret'
import { panelUserEmail } from '@fa/db/email-templates'
import { getNewsletter } from '@fa/db/newsletters'
import { newsletterRequestSchema, type NewsletterAnswer, type NewsletterRequest } from '@fa/db/shared/newsletter/site'
import { env } from '@/lib/env'
import { ImageRefused, keepPostPhoto, keepUpload } from '@/lib/newsletter/images'
import { buildNewsletter } from '@/lib/newsletter/mail'
import { schedule, sendNow, testNewsletter } from '@/lib/newsletter/send'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** Copying a long list to Resend takes a while. */
export const maxDuration = 300

const BODY_MAX_BYTES = 300_000

const answer = (status: number, body: NewsletterAnswer | { error: string }) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function POST(req: Request): Promise<Response> {
  const secret = panelSiteSecret()
  const given = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1]
  if (secret == null || given == null || !sameSecret(given, secret)) return answer(401, { error: 'Unauthorized' })

  const raw = await req.text().catch(() => '')
  if (raw.length > BODY_MAX_BYTES) return answer(413, { error: 'Too large' })
  let json: unknown = null
  try { json = JSON.parse(raw) } catch { /* answered below */ }
  const parsed = newsletterRequestSchema.safeParse(json)
  if (!parsed.success) return answer(400, { error: 'Unknown request' })

  try {
    const email = await panelUserEmail(parsed.data.actorId)
    if (email == null) return answer(403, { error: 'Not a panel account' })
    return answer(200, await run(parsed.data, email))
  } catch (error) {
    if (error instanceof ImageRefused) return answer(200, { ok: false, message: error.message })
    console.error(`[newsletter] ${parsed.data.op} failed:`, error instanceof Error ? error.message : 'unknown error')
    return answer(500, { error: 'The newsletter could not be handled' })
  }
}

async function run(request: NewsletterRequest, email: string): Promise<NewsletterAnswer> {
  switch (request.op) {
    case 'preview': {
      const row = await getNewsletter(request.id)
      if (row == null) return { ok: false, message: 'This newsletter does not exist.' }
      const { html, hash } = await buildNewsletter(row.createdAt, request.draft)
      return { ok: true, html, hash }
    }
    case 'image': return { ok: true, image: await keepUpload(request.path, request.use) }
    case 'post': return { ok: true, ...(await keepPostPhoto(request.slug, new URL(env.NEXT_PUBLIC_APP_URL).origin)) }
    case 'test': return testNewsletter(request.id, request.actorId, email)
    case 'schedule': return schedule(request.id, request.actorId, request.at)
    case 'send': return sendNow(request.id, request.actorId)
  }
}
