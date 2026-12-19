/**
 * The /trips cards as the site's one trip card (`TripCard`) draws them — in the list and in the map's
 * pop-up alike (tj 2026-12-14: the map's cards in our style).
 */
import type { ExpPage } from '@fa/db/shared/trips/exp-page'
import type { TripCardData } from '@/components/site/trip-card'
import type { TripsCountryCard } from '@fa/db/trips-queries'
import { landingPagePath } from '@fa/db/shared/landing/page'
import { COUNTRIES } from '@fa/db/shared/countries'
import { formatCents, formatPrice } from '@fa/db/shared/format-price'

/** A page as the site's one trip card draws it: the first gallery photo, else the hero (as on the hub). */
export function tripCard(page: ExpPage): TripCardData {
  const gallery = (page.gallery_image_urls as string[] | null) ?? []
  return {
    slug:      page.slug,
    href:      page.path,
    name:      page.experience_name,
    region:    page.region,
    cover:     gallery[0] ?? page.hero_image_url,
    species:   (page.target_species as string[] | null) ?? [],
    priceText: formatPrice({ priceFrom: page.price_from, priceType: page.price_type, currency: page.currency }),
  }
}

/** The country's name as the site writes it ("iceland" → "Iceland"). */
export function countryName(country: string): string {
  return COUNTRIES.find(c => c.toLowerCase() === country) ?? country
}

/**
 * A country card (FA-7.09): its page's title and first hero photo from the panel; the one word of our
 * own is the tag on the photo ("All of Iceland"). Like every other card (tj 2026-12-14): species and
 * "from" price, summed up from the page's own trip cards (their species, and the lowest price with its
 * unit, "from $1,200 / 2 anglers"), and no description under the title.
 */
export function countryTripCard(card: TripsCountryCard): TripCardData {
  return {
    slug:        '',
    name:        card.title,
    region:      '',
    cover:       card.photo?.url ?? null,
    species:     card.species,
    priceText:   card.price == null ? '' : `from ${formatCents(card.price.cents, card.price.currency)}${card.price.unit == null ? '' : ` ${card.price.unit}`}`,
    href:        landingPagePath({ kind: 'page', hubSlug: card.hubSlug, slug: card.slug }),
    tags:        [`All of ${countryName(card.country)}`],
  }
}
