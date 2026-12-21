/**
 * POST /api/email-preview — the new panel (a separate deployment) asks what a client mail looks
 * like with the texts in its form, or asks for that mail to be sent to the person editing it
 * (FA-7.19). The templates live here, so the preview is the render a real send uses.
 *
 * `Authorization: Bearer <PANEL_SITE_SECRET>`, compared in constant time; no secret configured =
 * every call is refused. The body is a closed shape. There is no recipient in it: a test goes to
 * the address of the panel account whose id the panel took from its own session, and this route
 * checks that account's role again before it sends. The texts are rendered as text, never as HTML.
 */
import { render } from '@react-email/components'
import { panelSiteSecret, sameSecret } from '@fa/db/cms/shared-secret'
import { panelUserEmail } from '@fa/db/email-templates'
import { emailPreviewRequestSchema, type EmailPreviewResponse } from '@fa/db/shared/email-templates/preview'
import { checkEmailTemplateForm } from '@fa/db/shared/email-templates/templates'
import { buildClientSample } from '@/emails/samples'
import { sendTestEmail } from '@/lib/email'
import { env } from '@/lib/env'

export const dynamic = 'force-dynamic'

const BODY_MAX_BYTES = 100_000

const answer = (status: number, body: EmailPreviewResponse | { error: string }) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function POST(req: Request): Promise<Response> {
  const secret = panelSiteSecret()
  const given = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1]
  if (secret == null || given == null || !sameSecret(given, secret)) return answer(401, { error: 'Unauthorized' })

  const raw = await req.text().catch(() => '')
  if (raw.length > BODY_MAX_BYTES) return answer(413, { error: 'Too large' })
  let json: unknown = null
  try { json = JSON.parse(raw) } catch { /* answered below */ }
  const parsed = emailPreviewRequestSchema.safeParse(json)
  if (!parsed.success) return answer(400, { error: 'Unknown request' })
  const { key, sample, form, sendTestTo } = parsed.data

  const checked = checkEmailTemplateForm(key, form)
  if (!checked.ok) return answer(200, { ok: false, errors: checked.errors })

  // Images come from this site: the address a real mail uses for them.
  const mail = buildClientSample(key, checked.texts, sample, new URL(env.NEXT_PUBLIC_APP_URL).origin)
  const html = await render(mail.react)

  if (sendTestTo != null) {
    let to: string | null
    try {
      to = await panelUserEmail(sendTestTo)
    } catch (err) {
      console.error('[email-preview] the account could not be read:', err instanceof Error ? err.message : err)
      return answer(500, { error: 'The account could not be read' })
    }
    if (to == null) return answer(403, { error: 'Not a panel account' })
    try {
      await sendTestEmail(to, mail)
    } catch (err) {
      console.error('[email-preview] the test mail was not sent:', err instanceof Error ? err.message : err)
      return answer(502, { error: 'The test mail was not sent' })
    }
  }

  return answer(200, { ok: true, subject: mail.subject, html, text: mail.text, sent: sendTestTo != null })
}
