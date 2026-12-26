import { listLandingPagesForAdmin } from '@fa/db/landing-admin'
import { staffCaller } from '@/lib/auth'

export const dynamic = 'force-dynamic'

/**
 * `/pages/preview?path=/norway/sea-fishing` — the preview of the page at an address (FA-7.25). A preview opened
 * from here is signed for one page, so the cards on it come back to the panel, which signs the next one for staff.
 */
export async function GET(request: Request): Promise<Response> {
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }
  if (await staffCaller() == null) return new Response(null, { status: 307, headers: { ...headers, Location: new URL('/pages', request.url).href } })

  const path = new URL(request.url).searchParams.get('path')
  const page = (await listLandingPagesForAdmin()).find(p => p.path === path)
  if (path == null || page == null) return new Response('Not found', { status: 404, headers })
  return new Response(null, { status: 307, headers: { ...headers, Location: new URL(`/pages/${page.id}/preview`, request.url).href } })
}
