/**
 * Old addresses that now live on a page built from sections (design pass 4, tj 2026-12-08) — the one
 * list for the proxy's redirects and the sitemap. A move works only while its target page is visible:
 * a redirect onto a hidden page would be a 404 for search and ad traffic, so until the target is
 * published the old address keeps serving what it serves today (src/proxy.ts checks on every hit).
 *
 * The static redirects that never depend on the database stay in next.config.ts.
 *
 * Waiting for tj's "ok" (not listed yet): the Iceland v2 offer pages (/experiences/<slug>) → the
 * nearest new Iceland page — the proposed mapping is in the design-pass-4 report.
 */

export type PageMove = {
  /** The old path, no trailing slash. */
  from: string
  /** The page built from sections it moves to. */
  to: { hubSlug: string; slug: string }
}

export const PAGE_MOVES: readonly PageMove[] = [
  // The old Iceland hub → the new Iceland page (FA-7.07).
  { from: '/iceland', to: { hubSlug: 'iceland', slug: 'trips' } },
]

/** The move for a request path ("/iceland" and "/iceland/" alike), or null. */
export function pageMoveFor(pathname: string): PageMove | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return PAGE_MOVES.find(m => m.from === path) ?? null
}
