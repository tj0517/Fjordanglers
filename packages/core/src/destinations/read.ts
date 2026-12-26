/**
 * The Destinations screen (FA-A.41), read behind requireStaff(). SERVER-ONLY. The rules are in
 * ./readiness.ts; "Compare" is readCountryComparison() of ../money/read.ts.
 */
import { requireStaff } from '@fa/db/auth/guards'
import { listGuideNames } from '@fa/db/guides/names'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import { warsawToday } from '../inquiries/dates'
import { experienceCountriesOf } from '../inquiries/experience-lookup'
import { tripFacts } from '../inquiries/screen-facts'
import { askedElsewhere, computeReadiness, type AskedCountry, type CountryReadiness } from './readiness'

export interface Destinations {
  countries: CountryReadiness[]
  /** Since the beginning, whatever period "Compare" shows (tj, 2026-12-26). */
  asked:     AskedCountry[]
}

/** Staff and the owner; throws for anyone else, and when anything cannot be read. */
export async function readDestinations(): Promise<Destinations> {
  await requireStaff()
  const db = createServiceClient()
  const [names, guideRows, prices, pages, inquiries] = await Promise.all([
    listGuideNames(),
    readAll(after => db.from('guides').select('id, country, status', COUNTED).gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('guide_price_entries').select('id, guide_id, state, valid_to', COUNTED).eq('state', 'confirmed').gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('landing_pages').select('id, h1, kind, hub_slug, slug, visible, experience_pages(status)', COUNTED).gt('id', after).order('id').limit(PAGE)),
    // The same facts as the Inquiries list.
    readAll(after => db.from('inquiries')
      .select(`id, trip_country, party_size, trip_length, brief, trip_id, experience_page_id,
        details:inquiry_trip_details(confirmed_party_size), ai:inquiry_ai_summaries(trip_location, trip_party_size, trip_days)`, COUNTED)
      .gt('id', after).order('id').limit(PAGE)),
  ])
  const experienceCountries = await experienceCountriesOf(inquiries)

  const byId = new Map(guideRows.map(g => [g.id, g]))
  const guides = names.flatMap(({ id, name }) => {
    const row = byId.get(id)
    return row == null ? [] : [{ id, name, country: row.country, active: row.status === 'active' }]
  })
  return {
    countries: computeReadiness({
      guides,
      prices: prices.map(p => ({ guideId: p.guide_id, state: p.state, validTo: p.valid_to })),
      pages:  pages.map(p => ({
        id: p.id, title: p.h1, kind: p.kind, hubSlug: p.hub_slug, slug: p.slug, visible: p.visible,
        offerActive: p.kind === 'experience' ? p.experience_pages?.status === 'active' : null,
      })).sort((a, b) => a.title.localeCompare(b.title)),
    }, warsawToday()),
    asked: askedElsewhere(inquiries.map(row => tripFacts(row, experienceCountries.get(row.id) ?? null).country), guides),
  }
}
