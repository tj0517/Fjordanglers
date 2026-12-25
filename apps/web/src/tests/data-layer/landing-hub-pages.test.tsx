/**
 * FA-7.14 — the country hubs' pages built from sections, against the local Supabase stack (the lane's
 * database after `supabase db reset`: migrations, then seed). Env is loaded by vitest setupFiles
 * (src/tests/setup.ts), whose fuse aborts on a non-local URL.
 *
 *   migration  — each of the five hubs has one visible page of kind 'hub' whose words are the
 *                destination_hubs row's, copied as they were (H1, intro, meta, season note, FAQ);
 *                "How it works" and "Plan your trip" are one shared section each, used by all five
 *   live data  — a new active offer in a hub's country appears on the rendered hub without editing the
 *                page; archived, it disappears (red proof: the same render before and after)
 */
import { vi, describe, it, expect, afterAll } from 'vitest'
import { prerender } from 'react-dom/static'

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag:  vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))
vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/' }))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import { createServiceClient } from '@fa/db/server'
import { getDestinationHub } from '@fa/db/queries'
import { getHubLandingPage } from '@fa/db/landing-queries'
import HubPageView from '@/components/destination-hub/hub-page-view'

const HUBS = ['norway', 'sweden', 'finland', 'new-zealand', 'patagonia'] as const
const svc = () => createServiceClient()

describe('FA-7.14 migration: the five hub pages', () => {
  it.each(HUBS)('%s: one visible hub page whose words are the destination_hubs row’s, as they were', async slug => {
    const { data: row } = await svc().from('destination_hubs').select('*').eq('slug', slug).single()
    const { data: pages } = await svc().from('landing_pages').select('*').eq('kind', 'hub').eq('hub_slug', slug)
    expect(pages).toHaveLength(1)
    const page = pages![0]!
    expect(page).toMatchObject({
      visible: true, slug: null, h1: row!.h1, hero_description: row!.intro,
      meta_title: row!.meta_title, meta_description: row!.meta_description,
    })
    // FA-7.24 adds hero photos to NZ and Patagonia hub pages; other hubs start with none.
    if (slug !== 'new-zealand' && slug !== 'patagonia') {
      expect(page.hero_gallery).toEqual([])
    }
    expect(page.meta_description.length).toBeLessThanOrEqual(160)

    const { data: sections } = await svc().from('landing_sections_resolved').select('*').eq('page_id', page.id).order('position')
    // FA-7.24 seed adds a trip_cards section to NZ and Patagonia hub pages for the region preview.
    const expectedSections = ['hub_offers', 'hub_season', 'hub_guides', 'step_cards', 'hub_reviews', 'hub_articles', 'faq', 'hub_destinations', 'hub_plan']
    if (slug === 'new-zealand' || slug === 'patagonia') expectedSections.push('trip_cards')
    expect(sections!.map(s => s.type)).toEqual(expectedSections)
    const of = (type: string) => sections!.find(s => s.type === type)!
    expect(of('hub_season').body).toBe(row!.season_note)
    const faq = (row!.faq as { question: string; answer: string }[]).map(e => ({ question: e.question, answer: e.answer }))
    expect(of('faq').items).toEqual(faq)
    expect(faq.length).toBeGreaterThanOrEqual(3)
    expect(faq.length).toBeLessThanOrEqual(6)
    expect(of('hub_plan').heading).toBe('Tell us your dates for {place}')
  })

  it('"How it works" and "Plan your trip" are one shared section each, referenced by all five pages', async () => {
    const { data: refs } = await svc()
      .from('landing_sections').select('type, shared_section_id, landing_pages!inner(kind, hub_slug)')
      .eq('landing_pages.kind', 'hub').not('shared_section_id', 'is', null)
    const byType = new Map<string, Set<string>>()
    for (const r of refs ?? []) byType.set(r.type, (byType.get(r.type) ?? new Set()).add(r.shared_section_id!))
    expect([...byType.keys()].sort()).toEqual(['hub_plan', 'step_cards'])
    expect([...byType.values()].map(ids => ids.size)).toEqual([1, 1])
    expect((refs ?? []).length).toBe(10)
  })
})

describe('FA-7.14 live data: a hub shows its country’s active offers without editing the page', () => {
  const OFFER_ID = 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c7f1'
  const SLUG = 'fa714-live-offer-finland'

  async function offerLinks(): Promise<string[]> {
    const [page, data] = await Promise.all([getHubLandingPage('finland'), getDestinationHub('finland')])
    const { prelude } = await prerender(<HubPageView page={page!} data={data!} place="Finland" />)
    const html = await new Response(prelude).text()
    return [...new Set([...html.matchAll(/href="\/experiences\/([^"#?]+)"/g)].map(m => m[1]!))]
  }

  afterAll(async () => {
    await svc().from('experience_pages').delete().eq('id', OFFER_ID)
  })

  it('appears when active, disappears when archived — the page row never changes (red proof)', async () => {
    const pageBefore = (await svc().from('landing_pages').select('updated_at').eq('kind', 'hub').eq('hub_slug', 'finland').single()).data

    const before = await offerLinks()
    expect(before).not.toContain(SLUG)

    const { error } = await svc().from('experience_pages').insert({
      id: OFFER_ID, experience_name: 'FA-7.14 live offer', slug: SLUG, country: 'Finland', region: 'Lapland',
      status: 'active', price_from: 500, currency: 'EUR', page_version: 1, hero_image_url: '/finland.jpg',
    })
    expect(error).toBeNull()
    expect(await offerLinks()).toEqual([SLUG, ...before])

    await svc().from('experience_pages').update({ status: 'archived' }).eq('id', OFFER_ID)
    expect(await offerLinks()).toEqual(before)

    const pageAfter = (await svc().from('landing_pages').select('updated_at').eq('kind', 'hub').eq('hub_slug', 'finland').single()).data
    expect(pageAfter).toEqual(pageBefore)
  })
})
