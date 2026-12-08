/**
 * Design pass 4, pkt 8 — the sitemap and the page moves (src/lib/redirects/page-moves.ts): /iceland
 * leaves the sitemap when it redirects (its target /iceland/trips is visible), and stays while the
 * target is hidden (red), because then /iceland is still the live page.
 */
import { describe, it, expect, vi } from 'vitest'

const visible = vi.hoisted(() => ({ pages: [] as { hubSlug: string; slug: string; updatedAt: string }[] }))

vi.mock('@/lib/supabase/queries', () => ({ getBlogPosts: async () => [] }))
vi.mock('@/lib/supabase/landing-queries', () => ({ getVisibleLandingPages: async () => visible.pages }))
vi.mock('@/lib/supabase/server', () => {
  const chain = { select: () => chain, eq: () => chain, then: (r: (v: { data: unknown[]; error: null }) => unknown) => r({ data: [], error: null }) }
  return { createServiceClient: () => ({ from: () => chain }) }
})

import sitemap from '../sitemap'

const SITE = 'https://www.fjordanglers.com'

describe('sitemap — moved addresses', () => {
  it('/iceland/trips visible → listed, /iceland gone', async () => {
    visible.pages = [{ hubSlug: 'iceland', slug: 'trips', updatedAt: '2026-12-08T00:00:00Z' }]
    const urls = (await sitemap()).map(e => e.url)
    expect(urls).toContain(`${SITE}/iceland/trips`)
    expect(urls).not.toContain(`${SITE}/iceland`)
  })

  it('red: /iceland/trips hidden → /iceland stays listed', async () => {
    visible.pages = [{ hubSlug: 'iceland', slug: 'day-trips', updatedAt: '2026-12-08T00:00:00Z' }]
    const urls = (await sitemap()).map(e => e.url)
    expect(urls).toContain(`${SITE}/iceland`)
    expect(urls).not.toContain(`${SITE}/iceland/trips`)
  })
})
