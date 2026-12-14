/**
 * Design pass 4, pkt 8 — the sitemap and the page moves (src/lib/redirects/page-moves.ts): /iceland
 * leaves the sitemap when it redirects (its target /iceland/trips is visible), and stays while the
 * target is hidden (red), because then /iceland is still the live page.
 */
import { describe, it, expect, vi } from 'vitest'

const visible = vi.hoisted(() => ({
  pages: [] as { hubSlug: string; slug: string; updatedAt: string }[],
  /** FA-7.09: guide id → the visible pages that show them. */
  guidePages: {} as Record<string, { hubSlug: string; slug: string; title: string }[]>,
  rows: {} as Record<string, unknown[]>,
}))

vi.mock('@/lib/supabase/queries', () => ({ getBlogPosts: async () => [] }))
vi.mock('@/lib/supabase/landing-queries', () => ({
  getVisibleLandingPages: async () => visible.pages,
  getGuideLandingPages: async () => visible.guidePages,
}))
vi.mock('@/lib/supabase/server', () => {
  const chain = (table: string) => {
    const c = { select: () => c, eq: () => c, then: (r: (v: { data: unknown[]; error: null }) => unknown) => r({ data: visible.rows[table] ?? [], error: null }) }
    return c
  }
  return { createServiceClient: () => ({ from: (table: string) => chain(table) }) }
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

// ─── FA-7.09 ──────────────────────────────────────────────────────────────────

const ANDRI = 'fb355428-49c7-46ca-85b3-df5dca4ba2c0'
const JAN = '0ccf4edb-1481-4b52-adc7-e7cd44ada447'
const BERGUR = '8779da8a-2e77-4f3b-83af-14f5a4a55b5e'
const TRIPS = { hubSlug: 'iceland', slug: 'trips', updatedAt: '2026-12-14T00:00:00Z' }

describe('sitemap — FA-7.09 Iceland offers and guides on pages', () => {
  const guides = [
    { id: ANDRI, slug: 'andri-fannberg', updated_at: null },
    { id: JAN, slug: 'jan-fly-fishing-guide-south-sceland', updated_at: null },
    { id: BERGUR, slug: 'bergur-birgisson-iceland', updated_at: null },
  ]

  it('offers still active: the moved Iceland offers are not listed while /iceland/trips is visible; other offers are', async () => {
    visible.pages = [TRIPS]
    visible.guidePages = {}
    visible.rows = {
      experience_pages: [
        { slug: 'iceland-fly-fishing-andri-fannberg', updated_at: null, guide_id: ANDRI },
        { slug: 'bergur-birgisson-far-away-fishing-iceland', updated_at: null, guide_id: BERGUR },
        { slug: 'seed-backcountry-day-nz', updated_at: null, guide_id: 'nz' },
      ],
      guides: [],
    }
    const urls = (await sitemap()).map(e => e.url)
    expect(urls.filter(u => /\/experiences\/.*iceland/.test(u))).toEqual([])
    expect(urls).toContain(`${SITE}/experiences/seed-backcountry-day-nz`)
  })

  it('a guide with no active offer, shown on a visible page, is listed; a guide on no page without an offer is not', async () => {
    visible.pages = [TRIPS]
    visible.guidePages = { [ANDRI]: [{ hubSlug: 'iceland', slug: 'trips', title: 'T' }], [JAN]: [{ hubSlug: 'iceland', slug: 'trips', title: 'T' }] }
    visible.rows = { experience_pages: [], guides }
    const urls = (await sitemap()).map(e => e.url)
    expect(urls).toContain(`${SITE}/guides/andri-fannberg`)
    expect(urls).toContain(`${SITE}/guides/jan-fly-fishing-guide-south-sceland`)
    expect(urls).not.toContain(`${SITE}/guides/bergur-birgisson-iceland`)
  })

  it('red: the page hidden (no guide on any visible page) → those guides leave the sitemap', async () => {
    visible.pages = []
    visible.guidePages = {}
    visible.rows = { experience_pages: [], guides }
    const urls = (await sitemap()).map(e => e.url)
    expect(urls.filter(u => u.includes('/guides/'))).toEqual([])
  })
})
