/**
 * Fixture hubs for the country-hub view tests (FA-1.65). Props only — nothing here reads or
 * writes the database, and nothing is added to `DESTINATION_HUBS` (every entry there is a
 * public page on prod).
 */

import type { DestinationHubData, HubOffer } from '@fa/db/queries'

export const offer = (over: Partial<HubOffer> & { id: string }): HubOffer => ({
  page: {
    slug: `slug-${over.id}`, path: `/experiences/slug-${over.id}`, experience_name: `Trip ${over.id}`, country: 'New Zealand', region: 'Otago',
    price_from: 600, price_type: 'per_person', currency: 'NZD',
    hero_image_url: null, gallery_image_urls: [], difficulty: null, non_angler_friendly: null,
  },
  priceText:     'from NZ$1,320 · 1–2 anglers per guide',
  targetSpecies: [],
  locationLat:   null,
  locationLng:   null,
  guides:        [],
  ...over,
})

const OFFERS: HubOffer[] = [
  offer({
    id: 'a', targetSpecies: ['Brown Trout', 'Rainbow Trout'],
    guides: [{ name: 'Josh Fixture', avatarUrl: null }, { name: 'Second Fixture', avatarUrl: null }],
  }),
  offer({
    id: 'b', targetSpecies: ['rainbow trout', 'Kingfish'], priceText: 'from NZ$1,560 · 1–2 anglers per guide',
    guides: [{ name: 'Kristina Fixture', avatarUrl: null }],
  }),
  offer({ id: 'c', targetSpecies: [], priceText: 'Price on request' }),
]

const BASE_HUB: DestinationHubData['hub'] = {
  slug: 'fixture-hub', group: 'New Zealand', h1: 'Fixture Fly Fishing Trips',
  seasonMonths: [], peakMonths: [], species: [],
}

/** Season and species filled, reviews present — every live block has something to show. */
export const completeHub = (): DestinationHubData => ({
  hub: {
    ...BASE_HUB,
    seasonMonths: [10, 11, 12, 1, 2, 3, 4],
    peakMonths:   [12, 1, 2],
  },
  offers:     OFFERS,
  guideCount: 3,
  guides:     [],
  priceFrom:  { cents: 132_000, currency: 'NZD', text: 'from NZ$1,320 · 1–2 anglers per guide' },
  species:    ['Rainbow Trout', 'Brown Trout', 'Kingfish'],
  reviews: [
    { id: 'r1', rating: 5, comment: 'Fixture review.', firstName: 'Ann', country: 'DE', submittedAt: '2026-03-01T00:00:00Z', photoUrl: null },
  ],
  testimonial: null,
  ogImage:   null,
  otherHubs: [{ slug: 'iceland', h1: 'Iceland Fly Fishing Trips' }, { slug: 'patagonia', h1: 'Patagonia Fly Fishing Trips' }],
  articles:  [],
})

/** No reviews, season or species. */
export const emptyHub = (): DestinationHubData => ({
  hub: { ...BASE_HUB },
  offers:     OFFERS,
  guideCount: 2,
  guides:     [],
  priceFrom:  null,
  species:    [],
  reviews:    [],
  testimonial: null,
  ogImage:    null,
  otherHubs:  [{ slug: 'iceland', h1: 'Iceland Fly Fishing Trips' }],
  articles:   [],
})
