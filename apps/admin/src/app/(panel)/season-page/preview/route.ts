import { signPreviewToken } from '@fa/db/cms/preview-link'
import { panelSiteSecret } from '@fa/db/cms/shared-secret'
import { getSeasonPageForPanel } from '@fa/db/season-page'
import { PREVIEW_PARAM } from '@fa/db/shared/cms/preview'
import { SEASON_PAGE_PATH } from '@fa/db/shared/season-page/texts'
import { staffCaller } from '@/lib/auth'
import { publicSiteUrl } from '@/lib/cms/public-site'

export const dynamic = 'force-dynamic'

const HEADERS = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }

/** One click to the page's preview on the public site, as in Pages: the link is signed now, for this page, for a short time. */
export async function GET(request: Request): Promise<Response> {
  if (await staffCaller() == null) return redirectTo(new URL('/season-page', request.url))
  const page = await getSeasonPageForPanel()
  if (page == null) return new Response('Not found', { status: 404, headers: HEADERS })
  const secret = panelSiteSecret()
  if (secret == null) return new Response('Previews are not set up here: PANEL_SITE_SECRET is missing.', { status: 503, headers: HEADERS })

  const preview = new URL(`${SEASON_PAGE_PATH}/preview`, publicSiteUrl())
  preview.searchParams.set(PREVIEW_PARAM, signPreviewToken(secret, page.id))
  return redirectTo(preview)
}

function redirectTo(url: URL): Response {
  return new Response(null, { status: 307, headers: { ...HEADERS, Location: url.href } })
}
