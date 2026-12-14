'use server'

import type { ExpPage } from '@/components/trips/exp-page'
import { getTripsCountryCards, getTripsGeoPages, slugsCoveredBy } from '@/lib/supabase/trips-queries'

/**
 * Fetches ALL active experience_pages that have coordinates set — except the offers a country card
 * stands for (FA-7.09), whose place on the map is the country's area.
 * Called lazily: on desktop at mount, on mobile only when user opens the map.
 * Used to show pins for the entire dataset without pagination.
 */
export async function fetchGeoExpPages(): Promise<ExpPage[]> {
  return getTripsGeoPages(slugsCoveredBy(await getTripsCountryCards()))
}
