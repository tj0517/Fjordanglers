/**
 * The guide profile (FA-A.45, tj 2026-12-30): About, Photos, FAQ and Trips, nothing else, and no way from
 * it to the guide past FjordAnglers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  permanentRedirect: (to: string) => { throw new Error(`REDIRECT:${to}`) },
}))

const getGuide = vi.fn()
vi.mock('@fa/db/queries', () => ({ getGuide: (...a: unknown[]) => getGuide(...a) }))
const getGuideTrips = vi.fn()
vi.mock('@fa/db/guide-trips', () => ({ getGuideTrips: () => getGuideTrips() }))

import GuideProfilePage from '../page'

/** Everything a row may hold, contacts and company included. */
const guide = (over: Record<string, unknown> = {}) => ({
  id: 'g-1', slug: 'hana-seed', full_name: 'Hana Seed', country: 'New Zealand', city: 'Queenstown',
  bio: 'Hana fishes the Otago backcountry.', tagline: 'With Kea Lodge', avatar_url: null, cover_url: '/cover.jpg', landscape_url: '/hub/nzriver.jpg',
  fish_expertise: ['Brown trout'], languages: ['English'], years_experience: 9,
  total_reviews: 3, average_rating: 4.67, certifications: ['NZPFGA'], specialties: ['Sight fishing'],
  boat_name: 'Kea', boat_type: 'drift_boat', boat_length_m: 5, boat_engine: null, boat_capacity: 3,
  google_rating: 4.9, google_review_count: 41, google_profile_url: 'https://g.page/hana',
  instagram_url: 'https://instagram.com/hana', youtube_url: 'https://youtube.com/@hana', facebook_url: 'https://facebook.com/hana', website_url: 'https://hana.example',
  verified_at: '2026-01-01', cancellation_policy: 'moderate', images: [{ id: 'i-1', url: '/about/gallery-1.jpg', is_cover: true }],
  ...over,
})
const TRIP = { id: 't-1', path: '/new-zealand/backcountry', title: 'Backcountry day', country: 'New Zealand', description: 'One river, two anglers.', photo: '/hero.jpg', priceText: 'From NZ$650 / day' }

const render = async () => renderToStaticMarkup(await GuideProfilePage({ params: Promise.resolve({ id: 'hana-seed' }) }))
const sections = (html: string) => [...html.matchAll(/data-section="([a-z]+)"/g)].map(m => m[1])

beforeEach(() => {
  getGuide.mockReset()
  getGuideTrips.mockReset()
  getGuideTrips.mockResolvedValue({ 'g-1': [TRIP] })
})

describe('sections', () => {
  it('a full profile: About, Photos, FAQ, Trips, in this order and nothing else', async () => {
    getGuide.mockResolvedValue(guide())
    expect(sections(await render())).toEqual(['about', 'photos', 'faq', 'trips'])
  })

  it('without a description, photos and trips only the FAQ is left', async () => {
    getGuide.mockResolvedValue(guide({ bio: '  ', images: [] }))
    getGuideTrips.mockResolvedValue({})
    expect(sections(await render())).toEqual(['faq'])
  })
})

describe('no way past FjordAnglers', () => {
  it('every link stays on the site, and no contact or brand of the row is printed, structured data included', async () => {
    getGuide.mockResolvedValue(guide())
    const html = await render()
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map(m => m[1]!)
    expect(hrefs.length).toBeGreaterThan(0)
    expect(hrefs.filter(h => !/^[/#](?!\/)/.test(h))).toEqual([])
    for (const text of ['instagram.com', 'youtube.com', 'facebook.com', 'hana.example', 'g.page', 'sameAs', 'Kea', 'Drift Boat', 'NZPFGA', 'Google reviews', 'aggregateRating']) expect(html).not.toContain(text)
  })
})

describe('trips', () => {
  it('a card per trip: title, description, price and a link to its page', async () => {
    getGuide.mockResolvedValue(guide())
    const html = await render()
    for (const text of ['Fish with Hana', 'href="/new-zealand/backcountry"', 'Backcountry day', 'One river, two anglers.', 'From NZ$650 / day']) expect(html).toContain(text)
  })
})

describe('hero', () => {
  it('breadcrumb, name, place, initials without an avatar; the background is the cover when no other is set', async () => {
    getGuide.mockResolvedValue(guide())
    const html = await render()
    expect(html).toMatch(/aria-label="Breadcrumb".*href="\/guides".*aria-current="page"[^>]*>Hana Seed</)
    expect(html).toContain('>HS<')
    expect(html).toContain('Queenstown, New Zealand')
    expect(html).toContain('nzriver.jpg')
    getGuide.mockResolvedValue(guide({ landscape_url: null }))
    expect(await render()).toContain('cover.jpg')
  })
})
