'use server'

import type { ExpPage } from '@fa/db/shared/trips/exp-page'
import { getTripsCountryCards, getTripsGeoPages, coveredCountries } from '@fa/db/trips-queries'

/**
 * Fetches ALL active experience_pages that have coordinates set — except the offers a region card
 * stands for (FA-7.09/FA-7.24), whose place on the map is the region's area. Filtered by country.
 * Called lazily: on desktop at mount, on mobile only when user opens the map.
 * Used to show pins for the entire dataset without pagination.
 */
export async function fetchGeoExpPages(): Promise<ExpPage[]> {
  return getTripsGeoPages(coveredCountries(await getTripsCountryCards()))
}
