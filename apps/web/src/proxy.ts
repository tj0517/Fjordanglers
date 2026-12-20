/**
 * Next.js Middleware — session refresh + route protection.
 *
 * Runs on every matched request (see config.matcher below).
 * Uses the Supabase SSR helper to keep JWTs fresh and protects
 * the /dashboard and /admin route groups from unauthenticated access.
 *
 * Flow:
 *  1. updateSession() validates the JWT with Supabase Auth servers
 *     and writes a refreshed token cookie if needed.
 *  2. Unauthenticated requests to /dashboard/* or /admin/* are redirected to /login?next=<path>
 *  2b. Signed-in requests to /admin/* without the admin role are redirected to / before any
 *      page renders (each admin page also checks on its own — lib/auth/admin-page.ts).
 *  3. Already-authenticated users visiting /login or /register are sent to /dashboard.
 *  1b. An old address that moved to a page built from sections (/iceland, the Iceland v2 offers and
 *     /trips?country=Iceland → /iceland/trips, packages/db/src/shared/redirects/page-moves.ts) answers 301 with its
 *     query string (ad UTMs; a query move drops its own parameter) — only while the target page is
 *     visible; otherwise the old address is served as before.
 *  4. Admins asking for /experiences/<slug>?preview=v2 are rewritten to the
 *     hidden /experiences/<slug>/preview route (FA-1.52) — convenience only,
 *     that route re-checks the session itself.
 *  5. While a page under a hub made from an offer is public, the offer's old address answers 301 to it,
 *     and the address of a deleted page that had been public answers 301 to its hub (FA-A.31). Both
 *     targets come from the database, are paths on this site, keep the query string and are never cached.
 *
 * Note: /admin fails closed — without the Supabase env vars it answers 404 instead of
 *       passing the request through.
 */

import { type NextRequest, NextResponse } from 'next/server'
import { updateSession } from '@fa/db/middleware'
import { getOfferRedirect, isAdminUser, isLandingPageVisible, isRetiredPageAddress } from '@fa/db/queries'
import { getHubForSlug } from '@fa/db/shared/destinations'
import { movedSearch, pageMoveFor, pageMoveTargetPath } from '@fa/db/shared/redirects/page-moves'

/** /admin and everything under it. */
function isAdminPath(pathname: string): boolean {
  return pathname.startsWith('/admin')
}

async function isAdminSafe(...args: Parameters<typeof isAdminUser>): Promise<boolean> {
  try {
    return await isAdminUser(...args)
  } catch {
    return false
  }
}

/** /experiences/<slug> — the public experience route, nothing deeper. */
const EXPERIENCE_PATH = /^\/experiences\/([^/]+)\/?$/
/** /<hub>/<page> — a page built from sections, nothing deeper (its preview is one segment longer). */
const HUB_PAGE_PATH = /^\/([^/]+)\/([^/]+)\/?$/
/** A slug as the database stores it; anything else names no offer and no page. */
const SLUG = /^[a-z0-9-]{1,200}$/

/**
 * Where a request's page lives now, or null to serve it as it is. A failed or slow read serves it as it
 * is too: an offer's old page is still there, and a deleted page is a 404 like every unknown address.
 */
async function movedTo(client: Parameters<typeof getOfferRedirect>[0], pathname: string): Promise<string | null> {
  try {
    const offerSlug = EXPERIENCE_PATH.exec(pathname)?.[1]
    if (offerSlug != null) return SLUG.test(offerSlug) ? await getOfferRedirect(client, offerSlug) : null

    const [, hubSlug, slug] = HUB_PAGE_PATH.exec(pathname) ?? []
    if (hubSlug == null || slug == null || getHubForSlug(hubSlug) == null || !SLUG.test(slug)) return null
    return await isRetiredPageAddress(client, hubSlug, slug) ? `/${hubSlug}` : null
  } catch (err) {
    console.error('[proxy] redirect read failed, serving the page as it is:', err instanceof Error ? err.message : err)
    return null
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // ── 0. Guard — if Supabase env vars are missing, pass through silently ─────
  // Prevents middleware from crashing (404) on Vercel when env vars aren't set.
  // /admin is the exception: it fails closed.
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    if (isAdminPath(pathname)) return new NextResponse(null, { status: 404 })
    return NextResponse.next()
  }

  // ── 1. Refresh the Supabase session JWT on every request ──────────────────
  // IMPORTANT: do not remove — this is what keeps server-side auth alive.
  const { supabaseResponse, user, supabase } = await updateSession(request)

  // ── 1b. Moved pages — 301 onto a visible target, the query string kept ────
  const move = pageMoveFor(pathname, request.nextUrl.searchParams)
  if (move != null && await isLandingPageVisible(supabase, move.to.hubSlug, move.to.slug)) {
    const target = request.nextUrl.clone()
    target.pathname = pageMoveTargetPath(move.to)
    target.search = movedSearch(move, request.nextUrl.searchParams)
    const redirect = NextResponse.redirect(target, 301)
    for (const cookie of supabaseResponse.cookies.getAll()) redirect.cookies.set(cookie.name, cookie.value, cookie)
    return redirect
  }

  // ── 2. Protect /dashboard/* — unauthenticated → /login?next=<path> ────────
  if (pathname.startsWith('/dashboard') && user == null) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // ── 3. Protect /admin/* — unauthenticated → /login?next=<path> ────────────
  if (isAdminPath(pathname) && user == null) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // ── 3b. /admin/* needs the admin role — anyone else → / ───────────────────
  // Fails closed: a failed role read counts as "not admin".
  if (isAdminPath(pathname) && user != null && !(await isAdminSafe(supabase, user.id))) {
    const homeUrl = request.nextUrl.clone()
    homeUrl.pathname = '/'
    homeUrl.search = ''
    const redirect = NextResponse.redirect(homeUrl)
    for (const cookie of supabaseResponse.cookies.getAll()) redirect.cookies.set(cookie.name, cookie.value, cookie)
    return redirect
  }

  // ── 4. Skip login/register if already authenticated ───────────────────────
  // Redirect to /dashboard — dashboard layout routes admins to /admin, non-guides to /.
  if (user != null && (pathname === '/login' || pathname === '/register')) {
    const dashboardUrl = request.nextUrl.clone()
    dashboardUrl.pathname = '/dashboard'
    dashboardUrl.search = ''
    return NextResponse.redirect(dashboardUrl)
  }

  // ── 5. Admin preview of the v2 experience template (FA-1.52) ──────────────
  // /experiences/<slug>?preview=v2 is rewritten to the hidden dynamic route
  // /experiences/<slug>/preview for admins. Everyone else — anonymous, angler,
  // guide — falls through untouched to the cached public page.
  // The rewrite is convenience, not authorization: the preview route checks the
  // session itself and 404s for non-admins.
  if (
    EXPERIENCE_PATH.test(pathname) &&
    request.nextUrl.searchParams.get('preview') === 'v2' &&
    user != null &&
    await isAdminUser(supabase, user.id)
  ) {
    const previewUrl = request.nextUrl.clone()
    previewUrl.pathname = `${pathname.replace(/\/$/, '')}/preview`
    const rewriteResponse = NextResponse.rewrite(previewUrl)

    // Carry over any refreshed auth cookies — without this the session written
    // by updateSession() above is lost on this request.
    for (const cookie of supabaseResponse.cookies.getAll()) {
      rewriteResponse.cookies.set(cookie.name, cookie.value, cookie)
    }

    return rewriteResponse
  }

  // ── 6. An offer moved to its page under a hub, a deleted page to its hub (FA-A.31) ─────
  // `no-store`: a browser keeps a 301 for good otherwise, and hiding the page would leave it on a 404.
  const path = await movedTo(supabase, pathname)
  if (path != null) {
    const redirect = NextResponse.redirect(new URL(`${path}${request.nextUrl.search}`, request.nextUrl.origin), 301)
    redirect.headers.set('Cache-Control', 'no-store')
    for (const cookie of supabaseResponse.cookies.getAll()) redirect.cookies.set(cookie.name, cookie.value, cookie)
    return redirect
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Run middleware on all paths EXCEPT:
     *   - Next.js internals  (_next/static, _next/image)
     *   - favicon.ico, sitemap.xml, robots.txt
     *   - Public assets      (*.png, *.jpg, *.svg, *.woff2, …)
     */
    '/((?!_next/static|_next/image|favicon\\.ico|sitemap\\.xml|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)',
  ],
}
