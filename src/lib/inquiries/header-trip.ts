/**
 * The "Trip" and "Country" facts in the header of an inquiry's card in /admin/inquiries.
 *
 * An inquiry filed against an offer takes both from the offer. Design pass 2 (tj 2026-12-09): an
 * inquiry with no offer — from a page built from sections ("Inquiry form" option with no offer,
 * "Plan your trip", "Get my suggestion") — shows what it does have instead of two dashes: the
 * picked option and the page it came from as the trip ("Big fish · /iceland/day-trips"), and its
 * own `trip_country` (the page hub's country, set by the inquiry API) as the country.
 * Second pass (tj 2026-12-09): the trip also names the days — the brief's (the day-trip form: one
 * day, separate days, a span or a flexible month) or, with no brief ("Plan your trip", "Get my
 * suggestion"), the trip_length bucket picked ("4–7 days").
 */

import { briefSchema } from './brief-schema'
import { briefWhen } from './brief'
import { TRIP_LENGTH_OPTIONS } from './trip-length'

type InquiryTripFields = {
  selected_option: string | null
  page_slug:       string | null
  trip_country:    string | null
  brief:           unknown
  trip_length:     string | null
}

type OfferFacts = { name: string; country: string | null } | null

export function headerTripFacts(offer: OfferFacts, inquiry: InquiryTripFields): { trip: string | null; country: string | null } {
  if (offer != null) return { trip: offer.name, country: offer.country }
  const option = inquiry.selected_option?.trim() || null
  const page = inquiry.page_slug != null && inquiry.page_slug !== '' ? `/${inquiry.page_slug.replace(/^\/+/, '')}` : null
  const days = daysOf(inquiry)
  const trip = [option, page, days].filter((part): part is string => part != null).join(' · ')
  return { trip: trip === '' ? null : trip, country: inquiry.trip_country }
}

/** The days the inquiry asks for: the brief's when it is a valid one, else the trip_length bucket's label. */
function daysOf(inquiry: InquiryTripFields): string | null {
  const brief = inquiry.brief == null ? null : briefSchema.safeParse(inquiry.brief)
  if (brief?.success === true) return briefWhen(brief.data)
  return TRIP_LENGTH_OPTIONS.find(o => o.value === inquiry.trip_length)?.label ?? null
}
