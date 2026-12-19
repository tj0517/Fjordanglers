/**
 * FA-A.31 — the proxy's redirects whose target is in the database: an offer whose page under a hub is
 * public, and the address of a deleted page that had been public. The reads themselves are tested on the
 * local database in packages/db/src/offer-address.test.ts; here: what the proxy answers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const state = vi.hoisted(() => ({
  offers: {} as Record<string, string>,
  retired: new Set<string>(),
  fails: false,
  admin: false,
  asked: [] as string[],
}))

vi.mock('@fa/db/middleware', () => ({
  updateSession: async () => {
    const supabaseResponse = NextResponse.next()
    supabaseResponse.cookies.set('sb-session', 'refreshed')
    return { supabaseResponse, user: state.admin ? { id: 'u' } : null, supabase: {} }
  },
}))
vi.mock('@fa/db/queries', () => ({
  isAdminUser: async () => state.admin,
  isLandingPageVisible: async () => true,
  getOfferRedirect: async (_db: unknown, slug: string) => {
    state.asked.push(slug)
    if (state.fails) throw new Error('read failed')
    return state.offers[slug] ?? null
  },
  isRetiredPageAddress: async (_db: unknown, hub: string, slug: string) => {
    state.asked.push(`${hub}/${slug}`)
    if (state.fails) throw new Error('read failed')
    return state.retired.has(`${hub}/${slug}`)
  },
}))

import { proxy } from '@/proxy'

const SITE = 'https://www.fjordanglers.com'
const ask = (path: string) => proxy(new NextRequest(new URL(path, SITE)))

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54421'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon'
  Object.assign(state, { offers: {}, retired: new Set(), fails: false, admin: false, asked: [] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('an offer whose page under a hub is public', () => {
  it('its old address: 301 to the page, the whole query kept, not cached, the session cookie carried', async () => {
    state.offers = { 'trout-week': '/patagonia/trout' }
    for (const path of ['/experiences/trout-week', '/experiences/trout-week/']) {
      const res = await ask(`${path}?utm_source=x&utm_campaign=y&gclid=z&a=1&a=2`)
      expect(res.status).toBe(301)
      expect(res.headers.get('location')).toBe(`${SITE}/patagonia/trout?utm_source=x&utm_campaign=y&gclid=z&a=1&a=2`)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(res.cookies.get('sb-session')?.value).toBe('refreshed')
    }
  })

  it('a target named in the request is never followed', async () => {
    state.offers = { 'trout-week': '/patagonia/trout' }
    const res = await ask('/experiences/trout-week?next=https://evil.test&to=//evil.test')
    expect(new URL(res.headers.get('location')!).origin).toBe(SITE)
    expect(new URL(res.headers.get('location')!).pathname).toBe('/patagonia/trout')
  })

  it('no public page: served as it is; so are its preview and an odd slug, which ask nothing', async () => {
    for (const path of ['/experiences/trout-week', '/experiences/trout-week/preview', '/experiences/Trout%20Week', '/experiences/a,b.eq.c']) {
      const res = await ask(path)
      expect(res.status, path).toBe(200)
      expect(res.headers.get('location'), path).toBeNull()
    }
    expect(state.asked).toEqual(['trout-week'])
  })

  it('the old panel’s ?preview=v2 still opens the preview for an admin', async () => {
    state.offers = { 'trout-week': '/patagonia/trout' }
    state.admin = true
    const res = await ask('/experiences/trout-week?preview=v2')
    expect(res.status).toBe(200)
    expect(res.headers.get('x-middleware-rewrite')).toContain('/experiences/trout-week/preview')
  })

  it('red: the database cannot be read → the old page is served', async () => {
    state.offers = { 'trout-week': '/patagonia/trout' }
    state.fails = true
    const res = await ask('/experiences/trout-week?utm_source=x')
    expect(res.status).toBe(200)
    expect(res.headers.get('location')).toBeNull()
  })
})

describe('a deleted page that had been public', () => {
  it('its address: 301 to the country page with the ad parameters, not cached', async () => {
    state.retired.add('patagonia/trout')
    const res = await ask('/patagonia/trout?utm_source=x&gclid=z')
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe(`${SITE}/patagonia?utm_source=x&gclid=z`)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('any other address is served, and only /<hub>/<page> asks', async () => {
    for (const path of ['/patagonia/trout', '/patagonia', '/patagonia/trout/preview', '/blog/trout', '/guides/trout']) {
      const res = await ask(path)
      expect(res.status, path).toBe(200)
    }
    expect(state.asked).toEqual(['patagonia/trout'])
  })

  it('red: the database cannot be read → served as it is', async () => {
    state.retired.add('patagonia/trout')
    state.fails = true
    expect((await ask('/patagonia/trout')).status).toBe(200)
  })
})
