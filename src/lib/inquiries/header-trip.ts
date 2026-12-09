/**
 * The "Trip" and "Country" facts in the header of an inquiry's card in /admin/inquiries.
 *
 * An inquiry filed against an offer takes both from the offer. Design pass 2 (tj 2026-12-09): an
 * inquiry with no offer — from a page built from sections ("Inquiry form" option with no offer,
 * "Plan your trip", "Get my suggestion") — shows what it does have instead of two dashes: the
 * picked option and the page it came from as the trip ("Big fish · /iceland/day-trips"), and its
 * own `trip_country` (the page hub's country, set by the inquiry API) as the country.
 */

type InquiryTripFields = {
  selected_option: string | null
  page_slug:       string | null
  trip_country:    string | null
}

type OfferFacts = { name: string; country: string | null } | null

export function headerTripFacts(offer: OfferFacts, inquiry: InquiryTripFields): { trip: string | null; country: string | null } {
  if (offer != null) return { trip: offer.name, country: offer.country }
  const option = inquiry.selected_option?.trim() || null
  const page = inquiry.page_slug != null && inquiry.page_slug !== '' ? `/${inquiry.page_slug.replace(/^\/+/, '')}` : null
  const trip = [option, page].filter((part): part is string => part != null).join(' · ')
  return { trip: trip === '' ? null : trip, country: inquiry.trip_country }
}
