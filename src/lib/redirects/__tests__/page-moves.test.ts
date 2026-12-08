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
import { pageMoveFor } from '../page-moves'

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
