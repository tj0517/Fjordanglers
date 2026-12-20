import { panelSiteSecret } from '@fa/db/cms/shared-secret'
import {
  EMAIL_PREVIEW_PATH, emailPreviewResponseSchema, type EmailPreviewRequest, type EmailPreviewResponse,
} from '@fa/db/shared/email-templates/preview'
import { publicSiteUrl } from '@/lib/cms/public-site'

const TIMEOUT_MS = 15_000

/** Why the site gave no mail, in words for the person at the form. */
export class EmailSiteError extends Error {}

/**
 * Asks the site — which owns the mail templates — to render a client mail with these texts and,
 * when `sendTestTo` is set, to send it to that panel account. The secret goes only to the
 * configured site, over https (or to this machine), and never follows a redirect.
 */
export async function askSite(request: EmailPreviewRequest): Promise<EmailPreviewResponse> {
  const secret = panelSiteSecret()
  if (secret == null) throw new EmailSiteError('Previews are not set up here: PANEL_SITE_SECRET is missing.')
  const url = new URL(EMAIL_PREVIEW_PATH, publicSiteUrl())
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') throw new EmailSiteError('PUBLIC_SITE_URL must be https.')

  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify(request),
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    console.error('[emails] the site did not answer:', error instanceof Error ? error.message : error)
    throw new EmailSiteError('The site did not answer. Try again.')
  }
  if (!response.ok) {
    console.error('[emails] the site answered', response.status)
    throw new EmailSiteError(request.sendTestTo != null ? 'The test e-mail was not sent. Try again.' : 'The preview could not be made. Try again.')
  }
  const parsed = emailPreviewResponseSchema.safeParse(await response.json().catch(() => null))
  if (!parsed.success) throw new EmailSiteError('The site answered with something that is not a preview.')
  return parsed.data
}
