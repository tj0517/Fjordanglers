/**
 * "Find client" in the form of a client review (FA-A.39). SERVER-ONLY and guarded by the caller, like the
 * Inquiries list. It returns what the form fills in and what tells two people of one name apart: no
 * e-mail, no phone, no message.
 */
import { createServiceClient } from '@fa/db/server'
import { CLIENT_COUNTRIES } from '@fa/db/shared/testimonials'
import { experienceCountriesOf } from './experience-lookup'
import { tripFacts } from './screen-facts'

export interface ReviewClient {
  id:          string
  name:        string
  /** Where they live, ISO code; null when unknown or not one the form offers. */
  country:     string | null
  tripCountry: string | null
  /** When the inquiry came, ISO 8601. */
  since:       string
}

const SHOWN = 8

/** The newest inquiries with this in the client's name. Throws when they cannot be read. */
export async function findReviewClients(name: string): Promise<ReviewClient[]> {
  const { data, error } = await createServiceClient().from('inquiries')
    .select(`id, angler_name, angler_country, created_at, trip_country, party_size, trip_length, brief, trip_id, experience_page_id,
      details:inquiry_trip_details(confirmed_party_size), ai:inquiry_ai_summaries(trip_location, trip_party_size, trip_days)`)
    .ilike('angler_name', `%${name.replace(/[\\%_]/g, '\\$&')}%`)
    .order('created_at', { ascending: false }).order('id').limit(SHOWN)
  if (error != null) throw new Error(`[findReviewClients] ${error.message}`)

  const countries = await experienceCountriesOf(data)
  return data.map(row => ({
    id:          row.id,
    name:        row.angler_name,
    country:     CLIENT_COUNTRIES.find(c => c.code === row.angler_country)?.code ?? null,
    tripCountry: tripFacts(row, countries.get(row.id) ?? null).country,
    since:       row.created_at,
  }))
}
