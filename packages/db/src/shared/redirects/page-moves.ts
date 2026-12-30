/**
 * Old addresses that now live on a page built from sections (design pass 4, tj 2026-12-08) — the one
 * list for the proxy's redirects, the sitemap, the footer and /trips. A move works only while its
 * target page is visible: a redirect onto a hidden page would be a 404 for search and ad traffic, so
 * until the target is published the old address keeps serving what it serves today (src/proxy.ts
 * checks on every hit).
 *
 * The targets come from this list only, never from the request (no open redirect).
 * The static redirects that never depend on the database stay in next.config.ts.
 */

export type PageMove = {
  /** The old path, no trailing slash. */
  from: string
  /**
   * Only when the request also carries this query parameter with this value (compared trimmed and
   * case-insensitively, e.g. /trips?country=Iceland). The parameter is dropped from the target; the
   * rest of the query string (ad UTMs) is kept. Absent = the path alone moves.
   */
  query?: { name: string; value: string }
  /**
   * The page built from sections it moves to: `slug` = a page at /<hubSlug>/<slug>, `null` = the hub's
   * own page at /<hubSlug> (kind 'hub', FA-7.14).
   */
  to: { hubSlug: string; slug: string | null }
  /** The target is not published yet: our own links keep the old address, which redirects once it is (FA-7.25). */
  pending?: true
}

/** The public address of a move's target: /<hub>/<slug>, or /<hub> for the hub's own page. */
export function pageMoveTargetPath(to: PageMove['to']): string {
  return to.slug == null ? `/${to.hubSlug}` : `/${to.hubSlug}/${to.slug}`
}

const ICELAND_TRIPS = { hubSlug: 'iceland', slug: 'trips' } as const

/**
 * The Iceland v2 offer pages that the four Iceland pages replace (FA-7.09, tj D1 (a) 2026-12-14): all
 * of them → /iceland/trips, whatever the offer's status — the offers are archived by a migration that
 * runs after this code is live. The last one is a retired slug (experience_slug_aliases).
 */
const ICELAND_OFFER_SLUGS = [
  'iceland-guided-fly-fishing-reykjavik',
  'brynjar-arnarsson-iceland-fly-fishing',
  'iceland-fly-fishing-andri-fannberg',
  'magnus-haukur-iceland-fly-fishing',
  'bergur-birgisson-far-away-fishing-iceland',
] as const

/**
 * The old Nordic offers (tj 2026-12-30: every old trip goes) → the page in the new tree that covers the
 * same fishing. The offers are archived only after this code is live.
 */
const NORDIC_OFFERS: Readonly<Record<string, readonly string[]>> = {
  'norway/alta-fly-fishing': ['fishing-alta-norway-toni'],
  'norway/eastern-norway-brown-trout': ['brown-trout-fishing-mistra-norway-inge'],
  'norway/egersund-shore-fishing': ['url-fishing-egersund-norway-oystein'],
  'norway/south-coast-fishing': ['fishing-kristiansand-norway-marcin'],
  'sweden/stockholm-fishing': ['berra-mardh-stockholm-boat-fishing', 'fishing-stockholm-lake-malaren-dan'],
  'sweden/gothenburg-fishing': ['joakim-aberg-alingsas-fishing'],
  'sweden/southern-sweden-fly-fishing': ['fly-fishing-southern-sweden-peter'],
  'sweden/swedish-lapland-fly-fishing': ['fishing-swedish-lapland-kalix'],
  'finland/finnish-lapland-fly-fishing': ['fishing-finnish-lapland-janne'],
  'finland/helsinki-fishing': ['fishing-gulf-of-finland-tomi'],
  'finland/lake-saimaa-fishing': ['southeast-fishing-finland'],
}

const PAGE_MOVES: readonly PageMove[] = [
  // The old Iceland hub → the new Iceland page (FA-7.07).
  { from: '/iceland', to: ICELAND_TRIPS },
  // The Nordic hubs (FA-7.25): each old hub is served until its new page is published.
  ...['norway', 'sweden', 'finland'].map(hubSlug => ({ from: `/${hubSlug}`, to: { hubSlug, slug: 'trips' }, pending: true as const })),
  ...Object.entries(NORDIC_OFFERS).flatMap(([page, slugs]) => {
    const [hubSlug, slug] = page.split('/') as [string, string]
    return slugs.map(offer => ({ from: `/experiences/${offer}`, to: { hubSlug, slug } }))
  }),
  // The trips listing filtered to a Nordic country: its offers are the pages above.
  ...['norway', 'sweden', 'finland'].map(hubSlug => ({ from: '/trips', query: { name: 'country', value: hubSlug }, to: { hubSlug, slug: 'trips' } })),
  // The Iceland v2 offers (FA-7.09).
  ...ICELAND_OFFER_SLUGS.map(slug => ({ from: `/experiences/${slug}`, to: ICELAND_TRIPS })),
  // The trips listing filtered to Iceland (FA-7.09).
  { from: '/trips', query: { name: 'country', value: 'iceland' }, to: ICELAND_TRIPS },
  // Coyhaique, archived (FA-7.16, tj 2026-12-15) → the Patagonia hub page (FA-7.14).
  { from: '/experiences/fly-fishing-coyhaique-aysen', to: { hubSlug: 'patagonia', slug: null } },
  // FA-7.24: /trips?country=Argentina|Chile → Patagonia hub; ?country=New Zealand → NZ hub.
  // Active only while the target page is visible (checked by the proxy on every hit, as above).
  { from: '/trips', query: { name: 'country', value: 'argentina' }, to: { hubSlug: 'patagonia', slug: null } },
  { from: '/trips', query: { name: 'country', value: 'chile' }, to: { hubSlug: 'patagonia', slug: null } },
  { from: '/trips', query: { name: 'country', value: 'new zealand' }, to: { hubSlug: 'new-zealand', slug: null } },
]

function normalPath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

/**
 * The move for a request ("/iceland" and "/iceland/" alike), or null. A move with a `query` needs
 * that parameter on the request; a path-only move matches whatever the query string is.
 */
export function pageMoveFor(pathname: string, searchParams?: URLSearchParams): PageMove | null {
  const path = normalPath(pathname)
  return PAGE_MOVES.find(m => {
    if (m.from !== path) return false
    if (m.query == null) return true
    const value = searchParams?.get(m.query.name)
    return value != null && value.trim().toLowerCase() === m.query.value
  }) ?? null
}

/** The query string a moved request carries to its target: the move's own parameter dropped. */
export function movedSearch(move: PageMove, searchParams: URLSearchParams): string {
  const kept = new URLSearchParams(searchParams)
  if (move.query != null) kept.delete(move.query.name)
  const search = kept.toString()
  return search === '' ? '' : `?${search}`
}

/** The path-only moves (no query condition) — the ones whose old address can sit in a sitemap or a link. */
export function pathMoves(): PageMove[] {
  return PAGE_MOVES.filter(m => m.query == null)
}

/** Where a path-only old address now lives ("/iceland" → "/iceland/trips"), or null if it did not move. */
export function pathMoveTarget(pathname: string): PageMove['to'] | null {
  const path = normalPath(pathname)
  return PAGE_MOVES.find(m => m.query == null && m.from === path)?.to ?? null
}

/** The address our own links use for a country: its new page, or /<hub> while it has not moved or the new page may be hidden. */
export function hubAddress(hubSlug: string): string {
  const move = pageMoveFor(`/${hubSlug}`)
  return move == null || move.pending ? `/${hubSlug}` : pageMoveTargetPath(move.to)
}

/** The offer slugs that moved onto the page `hubSlug/slug` — /trips leaves them out while that page is visible. */
export function movedOfferSlugs(hubSlug: string, slug: string): string[] {
  return PAGE_MOVES.flatMap(m => {
    if (m.query != null || m.to.hubSlug !== hubSlug || m.to.slug !== slug) return []
    const match = /^\/experiences\/([^/]+)$/.exec(m.from)
    return match == null ? [] : [match[1]]
  })
}
