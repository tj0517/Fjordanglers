/**
 * Design pass 4 (tj 2026-12-08), pkt 8 — /iceland moves to /iceland/trips: a 301 that keeps the query
 * string (ad UTMs), only while the target page is visible. Red: a hidden target → no redirect, the
 * old address is served as today; the sitemap keeps /iceland then and drops it once the move is live.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const state = vi.hoisted(() => ({ visible: new Set<string>(), asked: [] as string[] }))

vi.mock('@fa/db/middleware', () => ({
  updateSession: async () => ({ supabaseResponse: NextResponse.next(), user: null, supabase: {} }),
}))
vi.mock('@fa/db/queries', () => ({
  isAdminUser: async () => false,
  // FA-A.31's own redirects: offer-moves.test.ts.
  getOfferRedirect: async () => null,
  isRetiredPageAddress: async () => false,
  // A hub's own page (slug null, FA-7.16) is keyed by the hub alone.
  isLandingPageVisible: async (_db: unknown, hub: string, slug: string | null) => {
    const key = slug == null ? hub : `${hub}/${slug}`
    state.asked.push(key)
    return state.visible.has(key)
  },
}))

import { proxy } from '@/proxy'
import { hubAddress, movedOfferSlugs, pageMoveFor, pageMoveTargetPath, pathMoves, pathMoveTarget } from '@fa/db/shared/redirects/page-moves'

const req = (path: string) => new NextRequest(new URL(path, 'https://www.fjordanglers.com'))

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54421'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon'
  state.visible.clear()
  state.asked = []
})

describe('pageMoveFor', () => {
  it('/iceland and /iceland/ move to iceland/trips; nothing deeper, nothing else', () => {
    expect(pageMoveFor('/iceland')?.to).toEqual({ hubSlug: 'iceland', slug: 'trips' })
    expect(pageMoveFor('/iceland/')?.to).toEqual({ hubSlug: 'iceland', slug: 'trips' })
    expect(pageMoveFor('/iceland/trips')).toBeNull()
    expect(pageMoveFor('/iceland/day-trips')).toBeNull()
    expect(pageMoveFor('/denmark')).toBeNull()
  })
})

describe('proxy — moved pages', () => {
  it('a visible target: 301 to /iceland/trips with the query string kept', async () => {
    state.visible.add('iceland/trips')
    const res = await proxy(req('/iceland?utm_source=google&utm_campaign=iceland-day&gclid=abc'))
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('https://www.fjordanglers.com/iceland/trips?utm_source=google&utm_campaign=iceland-day&gclid=abc')
  })

  it('red: the target is hidden → no redirect, /iceland is served as before', async () => {
    const res = await proxy(req('/iceland?utm_source=google'))
    expect(state.asked).toEqual(['iceland/trips'])
    expect(res.status).toBe(200)
    expect(res.headers.get('location')).toBeNull()
  })

  it('other paths never ask the database', async () => {
    await proxy(req('/iceland/day-trips'))
    await proxy(req('/blog'))
    expect(state.asked).toEqual([])
  })
})

// ─── FA-7.09: the Iceland v2 offers and /trips?country=Iceland → /iceland/trips ─────────────────

const OLD_OFFERS = [
  '/experiences/iceland-guided-fly-fishing-reykjavik',
  '/experiences/brynjar-arnarsson-iceland-fly-fishing',
  '/experiences/iceland-fly-fishing-andri-fannberg',
  '/experiences/magnus-haukur-iceland-fly-fishing',
  '/experiences/bergur-birgisson-far-away-fishing-iceland',
]

describe('pageMoveFor — FA-7.09', () => {
  it('the 4 Iceland offers and the retired alias move to iceland/trips; the draft and other offers do not', () => {
    for (const path of OLD_OFFERS) expect(pageMoveFor(path)?.to, path).toEqual({ hubSlug: 'iceland', slug: 'trips' })
    expect(pageMoveFor('/experiences/private-fly-fishing-days-in-south-iceland-from-reykjavik')).toBeNull()
    expect(pageMoveFor('/experiences/seed-backcountry-day-nz')).toBeNull()
    expect(pageMoveFor('/experiences/iceland-fly-fishing-andri-fannberg/preview')).toBeNull()
  })

  it('/trips moves only with country=Iceland, any case, trimmed', () => {
    const q = (s: string) => new URLSearchParams(s)
    expect(pageMoveFor('/trips', q('country=Iceland'))?.to).toEqual({ hubSlug: 'iceland', slug: 'trips' })
    expect(pageMoveFor('/trips', q('country=iceland'))?.to).toEqual({ hubSlug: 'iceland', slug: 'trips' })
    expect(pageMoveFor('/trips/', q('country=%20ICELAND%20'))?.to).toEqual({ hubSlug: 'iceland', slug: 'trips' })
    expect(pageMoveFor('/trips', q('country=Denmark'))).toBeNull()
    expect(pageMoveFor('/trips', q('utm_source=x'))).toBeNull()
    expect(pageMoveFor('/trips')).toBeNull()
  })

  it('the sitemap and footer helpers see path moves only; /trips offers covered by iceland/trips are the 5 slugs', () => {
    expect(pathMoves().some(m => m.from === '/trips')).toBe(false)
    expect(pathMoveTarget('/iceland')).toEqual({ hubSlug: 'iceland', slug: 'trips' })
    expect(pathMoveTarget('/trips')).toBeNull()
    expect(pathMoveTarget('/denmark')).toBeNull()
    expect(movedOfferSlugs('iceland', 'trips').map(s => `/experiences/${s}`)).toEqual(OLD_OFFERS)
    expect(movedOfferSlugs('iceland', 'day-trips')).toEqual([])
  })
})

describe('proxy — FA-7.09 moves', () => {
  it('every old offer address: 301 to /iceland/trips with the UTMs, whatever the offer status (the proxy never reads it)', async () => {
    state.visible.add('iceland/trips')
    for (const path of OLD_OFFERS) {
      const res = await proxy(req(`${path}?utm_source=x&utm_campaign=y`))
      expect(res.status, path).toBe(301)
      expect(res.headers.get('location'), path).toBe('https://www.fjordanglers.com/iceland/trips?utm_source=x&utm_campaign=y')
    }
  })

  it('/trips?country=Iceland and ?country=iceland: 301, country dropped, the rest of the query kept', async () => {
    state.visible.add('iceland/trips')
    const a = await proxy(req('/trips?country=Iceland&utm_source=x&utm_campaign=y'))
    expect(a.status).toBe(301)
    expect(a.headers.get('location')).toBe('https://www.fjordanglers.com/iceland/trips?utm_source=x&utm_campaign=y')
    const b = await proxy(req('/trips?utm_source=x&country=iceland'))
    expect(b.headers.get('location')).toBe('https://www.fjordanglers.com/iceland/trips?utm_source=x')
    const c = await proxy(req('/trips?country=iceland'))
    expect(c.headers.get('location')).toBe('https://www.fjordanglers.com/iceland/trips')
  })

  it('/trips?country=Denmark and plain /trips are served, and never ask the database', async () => {
    state.visible.add('iceland/trips')
    for (const path of ['/trips?country=Denmark&utm_source=x', '/trips', '/trips?page=2']) {
      const res = await proxy(req(path))
      expect(res.status, path).toBe(200)
      expect(res.headers.get('location'), path).toBeNull()
    }
    expect(state.asked).toEqual([])
  })

  it('red: iceland/trips hidden → the old offers and /trips?country=Iceland are served as before', async () => {
    for (const path of [...OLD_OFFERS, '/trips?country=Iceland']) {
      const res = await proxy(req(`${path}${path.includes('?') ? '&' : '?'}utm_source=x`))
      expect(res.status, path).toBe(200)
      expect(res.headers.get('location'), path).toBeNull()
    }
    expect(state.asked).toHaveLength(OLD_OFFERS.length + 1)
  })
})

// ─── FA-7.16: Coyhaique, archived → the Patagonia hub page (a hub target, slug null) ─────────────

const COYHAIQUE = '/experiences/fly-fishing-coyhaique-aysen'

describe('pageMoveFor — FA-7.16 Coyhaique', () => {
  it('Coyhaique moves to the Patagonia hub page; the other Patagonia offers do not', () => {
    expect(pageMoveFor(COYHAIQUE)?.to).toEqual({ hubSlug: 'patagonia', slug: null })
    expect(pageMoveFor(`${COYHAIQUE}/`)?.to).toEqual({ hubSlug: 'patagonia', slug: null })
    expect(pageMoveFor('/experiences/fly-fishing-in-southern-patagonia--torres-del-paine')).toBeNull()
    expect(pageMoveFor('/patagonia')).toBeNull()
  })

  it('a target address is /<hub>/<slug> for a page and /<hub> for a hub page', () => {
    expect(pageMoveTargetPath({ hubSlug: 'iceland', slug: 'trips' })).toBe('/iceland/trips')
    expect(pageMoveTargetPath({ hubSlug: 'patagonia', slug: null })).toBe('/patagonia')
  })

  it('it is a path move (out of the sitemap while live) and covers no /trips card', () => {
    expect(pathMoveTarget(COYHAIQUE)).toEqual({ hubSlug: 'patagonia', slug: null })
    expect(pathMoves().some(m => m.from === COYHAIQUE)).toBe(true)
    expect(movedOfferSlugs('iceland', 'trips')).not.toContain('fly-fishing-coyhaique-aysen')
  })
})

// ─── FA-7.25: the Nordic hubs → their new pages, once published ─────────────────────────────────

describe('FA-7.25 — /norway, /sweden, /finland', () => {
  it('the new page is published: 301 to /<hub>/trips with the query string kept', async () => {
    for (const hub of ['norway', 'sweden', 'finland']) {
      state.visible = new Set([`${hub}/trips`])
      const res = await proxy(req(`/${hub}?utm_source=google&gclid=abc`))
      expect(res.status, hub).toBe(301)
      expect(res.headers.get('location'), hub).toBe(`https://www.fjordanglers.com/${hub}/trips?utm_source=google&gclid=abc`)
    }
  })

  it('red: the new page is hidden (again) → the old hub is served; the other two hubs do not count', async () => {
    state.visible = new Set(['sweden/trips', 'finland/trips'])
    const res = await proxy(req('/norway'))
    expect(state.asked).toEqual(['norway/trips'])
    expect(res.status).toBe(200)
    expect(res.headers.get('location')).toBeNull()
  })

  it('red: our own links never lead to a page that may be hidden: /norway, not /norway/trips', () => {
    expect(['norway', 'sweden', 'finland', 'iceland', 'patagonia'].map(hubAddress)).toEqual(['/norway', '/sweden', '/finland', '/iceland/trips', '/patagonia'])
  })

  it('the new pages themselves do not move', () => {
    expect(pageMoveFor('/norway/trips')).toBeNull()
    expect(pageMoveFor('/norway/alta-fly-fishing')).toBeNull()
  })

  const OLD_NORDIC: [string, string][] = [
    ['fishing-alta-norway-toni', 'norway/alta-fly-fishing'],
    ['brown-trout-fishing-mistra-norway-inge', 'norway/eastern-norway-brown-trout'],
    ['url-fishing-egersund-norway-oystein', 'norway/egersund-shore-fishing'],
    ['fishing-kristiansand-norway-marcin', 'norway/south-coast-fishing'],
    ['berra-mardh-stockholm-boat-fishing', 'sweden/stockholm-fishing'],
    ['fishing-stockholm-lake-malaren-dan', 'sweden/stockholm-fishing'],
    ['joakim-aberg-alingsas-fishing', 'sweden/gothenburg-fishing'],
    ['fly-fishing-southern-sweden-peter', 'sweden/southern-sweden-fly-fishing'],
    ['fishing-swedish-lapland-kalix', 'sweden/swedish-lapland-fly-fishing'],
    ['fishing-finnish-lapland-janne', 'finland/finnish-lapland-fly-fishing'],
    ['fishing-gulf-of-finland-tomi', 'finland/helsinki-fishing'],
    ['southeast-fishing-finland', 'finland/lake-saimaa-fishing'],
  ]

  it('the 12 old offers: 301 to their new page with the ad parameters, only while it is public', async () => {
    for (const [slug, page] of OLD_NORDIC) {
      state.visible = new Set()
      expect((await proxy(req(`/experiences/${slug}?gclid=abc`))).status, slug).toBe(200)
      state.visible = new Set([page])
      const res = await proxy(req(`/experiences/${slug}?gclid=abc`))
      expect(res.status, slug).toBe(301)
      expect(res.headers.get('location'), slug).toBe(`https://www.fjordanglers.com/${page}?gclid=abc`)
    }
  })

  it('/trips?country=Norway|Sweden|Finland: 301 to the country page once it is public', async () => {
    for (const country of ['Norway', 'Sweden', 'Finland']) {
      state.visible = new Set()
      expect((await proxy(req(`/trips?country=${country}`))).status, country).toBe(200)
      state.visible = new Set([`${country.toLowerCase()}/trips`])
      const res = await proxy(req(`/trips?country=${country}&utm_source=x`))
      expect(res.headers.get('location'), country).toBe(`https://www.fjordanglers.com/${country.toLowerCase()}/trips?utm_source=x`)
    }
  })
})

// ─── FA-7.24: /trips?country=Argentina|Chile|New Zealand → region pages ────────

describe('pageMoveFor — FA-7.24 country redirects', () => {
  const q = (s: string) => new URLSearchParams(s)

  it('/trips?country=Argentina → patagonia hub; ?country=Chile too; trimmed and case-insensitive', () => {
    expect(pageMoveFor('/trips', q('country=Argentina'))?.to).toEqual({ hubSlug: 'patagonia', slug: null })
    expect(pageMoveFor('/trips', q('country=chile'))?.to).toEqual({ hubSlug: 'patagonia', slug: null })
    expect(pageMoveFor('/trips', q('country=%20CHILE%20'))?.to).toEqual({ hubSlug: 'patagonia', slug: null })
  })

  it('/trips?country=New Zealand → new-zealand hub; URL-encoded %20 and + both decode to space', () => {
    expect(pageMoveFor('/trips', q('country=New Zealand'))?.to).toEqual({ hubSlug: 'new-zealand', slug: null })
    expect(pageMoveFor('/trips', q('country=new+zealand'))?.to).toEqual({ hubSlug: 'new-zealand', slug: null })
    expect(pageMoveFor('/trips', q('country=New%20Zealand'))?.to).toEqual({ hubSlug: 'new-zealand', slug: null })
  })

  it('/trips?country=Denmark returns null — no page to move to', () => {
    expect(pageMoveFor('/trips', q('country=Denmark'))).toBeNull()
  })
})

describe('proxy — FA-7.24 country redirects', () => {
  it('?country=Argentina: 301 to /patagonia, country dropped, UTMs kept', async () => {
    state.visible.add('patagonia')
    const a = await proxy(req('/trips?country=Argentina&utm_source=google'))
    expect(a.status).toBe(301)
    expect(a.headers.get('location')).toBe('https://www.fjordanglers.com/patagonia?utm_source=google')
  })

  it('?country=Chile: 301 to /patagonia; both countries land on the same hub', async () => {
    state.visible.add('patagonia')
    const b = await proxy(req('/trips?country=Chile&utm_source=x'))
    expect(b.status).toBe(301)
    expect(b.headers.get('location')).toBe('https://www.fjordanglers.com/patagonia?utm_source=x')
  })

  it('?country=New%20Zealand: 301 to /new-zealand, country dropped, UTMs kept', async () => {
    state.visible.add('new-zealand')
    const res = await proxy(req('/trips?country=New%20Zealand&utm_source=x'))
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('https://www.fjordanglers.com/new-zealand?utm_source=x')
  })

  it('red: target hidden → 200, served as before; Denmark never redirects', async () => {
    // Target not visible — patagonia not in visible set
    const a = await proxy(req('/trips?country=Argentina'))
    expect(state.asked).toContain('patagonia')
    expect(a.status).toBe(200)
    expect(a.headers.get('location')).toBeNull()
    // Norway always 200, never asks the database
    state.asked = []
    const b = await proxy(req('/trips?country=Denmark'))
    expect(b.status).toBe(200)
    expect(state.asked).toEqual([])
  })
})

describe('proxy — FA-7.16 Coyhaique', () => {
  it('the Patagonia hub page visible: 301 to /patagonia with the query string kept', async () => {
    state.visible.add('patagonia')
    const res = await proxy(req(`${COYHAIQUE}?utm_source=google&utm_campaign=chile&gclid=abc`))
    expect(state.asked).toEqual(['patagonia'])
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('https://www.fjordanglers.com/patagonia?utm_source=google&utm_campaign=chile&gclid=abc')
    const plain = await proxy(req(COYHAIQUE))
    expect(plain.headers.get('location')).toBe('https://www.fjordanglers.com/patagonia')
  })

  it('red: the Patagonia hub page hidden → no redirect, the old address is served as before', async () => {
    const res = await proxy(req(`${COYHAIQUE}?utm_source=x`))
    expect(state.asked).toEqual(['patagonia'])
    expect(res.status).toBe(200)
    expect(res.headers.get('location')).toBeNull()
  })

  it('another Patagonia offer is served and never asks the database', async () => {
    state.visible.add('patagonia')
    const res = await proxy(req('/experiences/fly-fishing-in-southern-patagonia--torres-del-paine'))
    expect(res.status).toBe(200)
    expect(state.asked).toEqual([])
  })
})
