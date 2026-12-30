/** FA-A.45 — which trips stand on a guide's profile. */
import { describe, expect, it } from 'vitest'
import { GuideScreenInput, automaticTrips, profileTrips, tripsToStore, type TripPage } from './trips'

const G = 'aaaaaaaa-0000-4000-8000-000000000001'
const page = (id: string, over: Partial<TripPage> = {}): TripPage => ({ id, kind: 'page', slug: id, sellsTrip: true, guideIds: new Set([G]), ...over })
const ids = (pages: TripPage[]) => pages.map(p => p.id)

describe('automatic', () => {
  const region = page('region', { sellsTrip: false })
  it('the pages that sell a trip and name the guide; a region page only when there is no such page', () => {
    expect(ids(automaticTrips([region, page('a'), page('b')], G))).toEqual(['a', 'b'])
    expect(ids(automaticTrips([region], G.toUpperCase()))).toEqual(['region'])
  })
  it('red: a country page, its /trips list and pages of other guides are left out', () => {
    const others = page('c', { guideIds: new Set(['someone-else']) })
    expect(automaticTrips([page('hub', { kind: 'hub', slug: null }), page('list', { slug: 'trips' }), others], G)).toEqual([])
  })
})

describe('attached', () => {
  const pages = [page('a'), page('b'), page('c', { guideIds: new Set() })]
  it('exactly these, in their order, also a page that does not name the guide', () => {
    expect(ids(profileTrips(pages, G, ['c', 'a']))).toEqual(['c', 'a'])
  })
  it('red: a hidden page is left out; with only hidden ones attached the automatic list stands in', () => {
    expect(ids(profileTrips(pages, G, ['hidden', 'c']))).toEqual(['c'])
    expect(ids(profileTrips(pages, G, ['hidden']))).toEqual(['a', 'b'])
  })
  it('the automatic list is not stored; another one, or another order, is', () => {
    expect(tripsToStore(['a', 'b'], ['a', 'b'])).toEqual([])
    expect(tripsToStore(['b', 'a'], ['a', 'b'])).toEqual(['b', 'a'])
    expect(tripsToStore(['a'], ['a', 'b'])).toEqual(['a'])
  })
})

describe('what the panel sends', () => {
  const input = { guideId: G, avatarUrl: null, backgroundUrl: null, bio: ' ', tripIds: [G, G] }
  it('an empty description is none, a page is attached once', () => {
    expect(GuideScreenInput.parse(input)).toMatchObject({ bio: null, tripIds: [G] })
  })
  it('red: another column of the guide is refused', () => {
    expect(GuideScreenInput.safeParse({ ...input, status: 'active' }).success).toBe(false)
    expect(GuideScreenInput.safeParse({ ...input, full_name: 'X' }).success).toBe(false)
  })
})
