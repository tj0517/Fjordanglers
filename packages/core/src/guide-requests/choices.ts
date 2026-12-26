/**
 * What the "Ask guide" dialog on the inquiry card offers (FA-A.27, FA-A.17): every guide once, the ones
 * who guide where the inquiry is about on top; which of them have a WhatsApp number; and the inquiry's
 * dates. SERVER-ONLY, guarded by the caller (staffPage()).
 *
 * The order (tj, 2026-12-23): guides of the place the inquiry names, first choice before backups; then
 * guides of its country, the country's own before those of its places; then everyone else by name. Who
 * guides where comes from Locations; a hidden location does not count.
 *
 * The inquiry's places are everything it names: the AI's trip location ("Iceland, Westfjords"), the
 * experience's region and country, the trip country. A name matches when, ignoring case and accents,
 * either contains the other ("Taupō" ~ "Lake Taupo" ~ "taupo").
 */
import type { DbClient } from '@fa/db/db-client'
import { readGuidesAt, readLocations, type LocationRow } from '@fa/db/locations/read'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { COUNTRIES } from '@fa/db/shared/countries'
import { fold } from '@fa/db/shared/fold'
import { experiencePlacesOf } from '../inquiries/experience-lookup'
import { guidesWithPhone } from './send'

interface GuideChoice {
  id:          string
  name:        string
  /** Which part of the list: the inquiry's place, its country, or everyone else. */
  group:       'place' | 'country' | 'other'
  /** Why the guide is there: the location and the guide's rank in it (1 = first choice); null for the rest. */
  at:          { location: string; rank: number } | null
  hasWhatsApp: boolean
}

export interface GuideRequestChoices {
  /** In the order to offer them. */
  guides: GuideChoice[]
  /** 'YYYY-MM-DD', sorted. */
  dates:  string[]
}

const COUNTRY_NAMES = new Set<string>(COUNTRIES.map(fold))

/** The visible locations an inquiry is about: places it names, and countries it names or those places are in. */
function locationsNamed(parts: string[], locations: LocationRow[]): { places: LocationRow[]; countries: LocationRow[] } {
  const wanted = [...new Set(parts.map(fold))].filter(p => p.length >= 3)
  const same = (name: string, among: string[]) => {
    const n = fold(name)
    return n.length >= 3 && among.some(p => p.includes(n) || n.includes(p))
  }
  const namedCountries = COUNTRIES.filter(c => wanted.some(p => p.includes(fold(c)))).map(fold)
  const countryOf = (place: LocationRow) => locations.find(l => l.id === place.countryId)
  // A country's own name says nothing about a place in it: "Iceland" is not "South Iceland".
  const places = locations.filter(l => l.countryId != null && same(l.name, wanted.filter(p => !COUNTRY_NAMES.has(p))))
    // The same name in another country is another place.
    .filter(l => namedCountries.length === 0 || namedCountries.includes(fold(countryOf(l)?.name ?? '')))
  const countries = locations.filter(l => l.countryId == null
    && (namedCountries.includes(fold(l.name)) || places.some(p => p.countryId === l.id)))
  return { places, countries }
}

/** Null when there is no such inquiry. Throws when anything cannot be read. */
export async function readGuideRequestChoices(client: DbClient, inquiryId: string): Promise<GuideRequestChoices | null> {
  const asking = client.from('inquiries')
    .select('id, requested_dates, trip_country, experience_page_id, trip_id, ai:inquiry_ai_summaries(trip_location)')
    .eq('id', inquiryId).maybeSingle().then(found => found)
  const [{ data: inquiry, error }, guides, locations, experiences] = await Promise.all([
    asking,
    readAll(after => client.from('guides').select('id, full_name', COUNTED).gt('id', after).order('id').limit(PAGE)),
    readLocations(),
    // Only the order of the guides hangs on it: without it they are all still there.
    experiencePlacesOf(asking.then(({ data }) => (data == null ? [] : [data]))).catch((failed: unknown) => {
      console.error('[guide-requests] the experience could not be read:', failed instanceof Error ? failed.message : 'unknown error')
      return new Map<string, { country: string; region: string }>()
    }),
  ])
  if (error != null) throw new Error(`inquiry: ${error.message}`)
  if (inquiry == null) return null
  const experience = experiences.get(inquiry.id)
  const { places, countries } = locationsNamed([
    ...(inquiry.ai?.trip_location ?? '').split(','),
    experience?.region ?? '', experience?.country ?? '', inquiry.trip_country ?? '',
  ], locations)
  const around = locations.filter(l => countries.some(c => c.id === l.countryId))
  const [phones, there] = await Promise.all([
    guidesWithPhone(client, guides.map(g => g.id)),
    readGuidesAt([...new Set([...places, ...countries, ...around].map(l => l.id))]),
  ])

  const nameOf = new Map(guides.map(g => [g.id, g.full_name]))
  const byRank = (group: GuideChoice['group'], at: LocationRow[]) => there
    .flatMap(({ locationId, guideId, rank }) => {
      const location = at.find(l => l.id === locationId)
      const name = nameOf.get(guideId)
      return location == null || name == null ? [] : [{ id: guideId, name, group, at: { location: location.name, rank } }]
    })
    .sort((a, b) => a.at.rank - b.at.rank || a.name.localeCompare(b.name))
  const everyone = guides.map(g => ({ id: g.id, name: g.full_name, group: 'other' as const, at: null }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const seen = new Set<string>()
  return {
    guides: [...byRank('place', places), ...byRank('country', countries), ...byRank('country', around), ...everyone]
      .filter(g => !seen.has(g.id) && seen.add(g.id))
      .map(g => ({ ...g, hasWhatsApp: phones.has(g.id) })),
    dates: [...(inquiry.requested_dates ?? [])].sort(),
  }
}
