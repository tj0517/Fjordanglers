/**
 * Runs before every request of the panel: refreshes the session and sends anyone without one to
 * /login?next=<path>. It checks only that there is a session — the admin role is checked on the
 * server by the panel layout and by every page (src/lib/auth.ts).
 *
 * Unlike the website's proxy it fails closed: without the Supabase variables nothing is served.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { updateSession } from '@fa/db/middleware'
import { NOINDEX } from '@/lib/noindex'
import { askedPath, safeNextPath } from '@/lib/safe-next'

export async function proxy(request: NextRequest) {
  const response = await answer(request)
  response.headers.set(NOINDEX.key, NOINDEX.value)
  return response
}

async function answer(request: NextRequest): Promise<NextResponse> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error('[admin/proxy] Supabase environment variables are missing — refusing every request')
    return new NextResponse('The panel is not configured.', { status: 503 })
  }

  const { supabaseResponse, user } = await updateSession(request)
  const { pathname, searchParams } = request.nextUrl

  if (pathname === '/login') {
    if (user == null) return supabaseResponse
    return redirectTo(request, safeNextPath(searchParams.get('next')), supabaseResponse)
  }

  if (user == null) {
    return redirectTo(request, `/login?next=${encodeURIComponent(askedPath(request.nextUrl))}`, supabaseResponse)
  }

  return supabaseResponse
}

/** Redirect inside the panel, carrying the cookies the session refresh has just written or cleared. */
function redirectTo(request: NextRequest, path: string, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(new URL(path, request.url))
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie.name, cookie.value, cookie)
  return redirect
}

export const config = {
  // Everything but the build's own static files. No "any *.png" exception: a panel path must not
  // escape the check by ending in an image extension.
  matcher: ['/((?!_next/static/|_next/image$|icon\\.png$).*)'],
}
