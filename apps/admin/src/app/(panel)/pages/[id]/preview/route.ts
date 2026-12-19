import { getLandingPageForAdmin } from '@fa/db/landing-admin'
import { signPreviewToken } from '@fa/db/cms/preview-link'
import { panelSiteSecret } from '@fa/db/cms/shared-secret'
import { PREVIEW_PARAM } from '@fa/db/shared/cms/preview'
import { landingPagePath } from '@fa/db/shared/landing/page'
import { staffCaller } from '@/lib/auth'
import { publicSiteUrl } from '@/lib/cms/public-site'

export const dynamic = 'force-dynamic'

const HEADERS = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }

/** One click to a page's preview on the public site: the link is signed now, for this page, for a short time. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  // The list says what is missing: the sign-in page, or "No access".
  if (await staffCaller() == null) return redirectTo(new URL('/pages', request.url))

  const page = await getLandingPageForAdmin((await params).id)
  const path = page == null ? null : landingPagePath(page)
  if (page == null || path == null) return new Response('Not found', { status: 404, headers: HEADERS })
  const secret = panelSiteSecret()
  if (secret == null) return new Response('Previews are not set up here: PANEL_SITE_SECRET is missing.', { status: 503, headers: HEADERS })

  const preview = new URL(`${path}/preview`, publicSiteUrl())
  preview.searchParams.set(PREVIEW_PARAM, signPreviewToken(secret, page.id))
  return redirectTo(preview)
}

function redirectTo(url: URL): Response {
  return new Response(null, { status: 307, headers: { ...HEADERS, Location: url.href } })
}
