/**
 * Where an offer lives on the site (FA-A.31): its own address, /experiences/<slug>, or — while a page
 * under a hub made from it is public — that page, /<hub>/<slug>. One rule for every card, link, sitemap
 * entry and structured data; the addresses themselves are read by `getOfferAddresses` (queries.ts).
 */

/** The public page of each offer that has one under a hub, by the offer's slug. */
export type OfferAddresses = Readonly<Record<string, string>>

export function offerPath(slug: string, addresses: OfferAddresses): string {
  return Object.hasOwn(addresses, slug) ? addresses[slug]! : `/experiences/${slug}`
}
