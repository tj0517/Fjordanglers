/**
 * Design pass 4 (tj 2026-12-08), pkt 8 — /iceland moves to /iceland/trips: a 301 that keeps the query
 * string (ad UTMs), only while the target page is visible. Red: a hidden target → no redirect, the
 * old address is served as today; the sitemap keeps /iceland then and drops it once the move is live.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const state = vi.hoisted(() => ({ visible: new Set<string>(), asked: [] as string[] }))

vi.mock('@/lib/supabase/middleware', () => ({
  updateSession: async () => ({ supabaseResponse: NextResponse.next(), user: null, supabase: {} }),
}))
vi.mock('@/lib/supabase/queries', () => ({
  isAdminUser: async () => false,
  isLandingPageVisible: async (_db: unknown, hub: string, slug: string) => {
    state.asked.push(`${hub}/${slug}`)
    return state.visible.has(`${hub}/${slug}`)
  },
}))

import { proxy } from '@/proxy'
import { movedOfferSlugs, pageMoveFor, pathMoves, pathMoveTarget } from '../page-moves'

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
    expect(pageMoveFor('/norway')).toBeNull()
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
    expect(pageMoveFor('/trips', q('country=Norway'))).toBeNull()
    expect(pageMoveFor('/trips', q('utm_source=x'))).toBeNull()
    expect(pageMoveFor('/trips')).toBeNull()
  })

  it('the sitemap and footer helpers see path moves only; /trips offers covered by iceland/trips are the 5 slugs', () => {
    expect(pathMoves().some(m => m.from === '/trips')).toBe(false)
    expect(pathMoveTarget('/iceland')).toEqual({ hubSlug: 'iceland', slug: 'trips' })
    expect(pathMoveTarget('/trips')).toBeNull()
    expect(pathMoveTarget('/norway')).toBeNull()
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

  it('/trips?country=Norway and plain /trips are served, and never ask the database', async () => {
    state.visible.add('iceland/trips')
    for (const path of ['/trips?country=Norway&utm_source=x', '/trips', '/trips?page=2']) {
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
