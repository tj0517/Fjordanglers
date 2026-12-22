/**
 * What the "Ask guide" dialog on the inquiry card offers (FA-A.27): every guide, those whose confirmed
 * "First choice for locations" (FA-A.10) matches the inquiry's location on top; which of them have a
 * WhatsApp number; and the inquiry's dates. SERVER-ONLY, guarded by the caller (staffPage()).
 *
 * The inquiry's location is every place the inquiry names: the AI's trip location ("Iceland, Westfjords"),
 * the experience's region and country, the trip country. A guide's location matches one of them when,
 * ignoring case and accents, either contains the other ("Taupō" ~ "Lake Taupo" ~ "taupo").
 */
import type { DbClient } from '@fa/db/db-client'
import { PAGE, readAll } from '@fa/db/read-all'
import { getInquiryExperience } from '../inquiries/experience-lookup'
import { guidesWithPhone } from './send'

interface GuideChoice {
  id:          string
  name:        string
  /** The guide's first-choice locations that match the inquiry; empty when none does. */
  firstChoice: string[]
  hasWhatsApp: boolean
}

export interface GuideRequestChoices {
  /** First choices first, then by name. */
  guides: GuideChoice[]
  /** 'YYYY-MM-DD', sorted. */
  dates:  string[]
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

const listOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === 'string' && v.trim() !== '')

/** True when a guide's location and one of the inquiry's places name the same place. */
function samePlaceAs(places: readonly string[]) {
  const wanted = places.map(fold).filter(p => p.length >= 3)
  return (location: string) => {
    const l = fold(location)
    return l.length >= 3 && wanted.some(p => p.includes(l) || l.includes(p))
  }
}

/** Null when there is no such inquiry. Throws when anything cannot be read. */
export async function readGuideRequestChoices(client: DbClient, inquiryId: string): Promise<GuideRequestChoices | null> {
  const { data: inquiry, error } = await client.from('inquiries')
    .select('requested_dates, trip_country, experience_page_id, trip_id, ai:inquiry_ai_summaries(trip_location)')
    .eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`inquiry: ${error.message}`)
  if (inquiry == null) return null

  const [guides, locations, experience] = await Promise.all([
    readAll(after => client.from('guides').select('id, full_name').gt('id', after).order('id').limit(PAGE)),
    readAll(after => client.from('guide_field_values').select('id, guide_id, value')
      .eq('field_key', 'first_choice_locations').eq('state', 'confirmed').gt('id', after).order('id').limit(PAGE)),
    getInquiryExperience({ experience_page_id: inquiry.experience_page_id, trip_id: inquiry.trip_id }),
  ])
  const phones = await guidesWithPhone(client, guides.map(g => g.id))

  const places = [
    ...(inquiry.ai?.trip_location ?? '').split(','),
    experience?.region ?? '', experience?.country ?? '', inquiry.trip_country ?? '',
  ]
  const matches = samePlaceAs(places)
  const firstChoice = new Map<string, string[]>()
  for (const row of locations) {
    const matching = listOf(row.value).filter(matches)
    if (matching.length > 0) firstChoice.set(row.guide_id, [...(firstChoice.get(row.guide_id) ?? []), ...matching])
  }

  return {
    guides: guides
      .map(g => ({ id: g.id, name: g.full_name, firstChoice: firstChoice.get(g.id) ?? [], hasWhatsApp: phones.has(g.id) }))
      .sort((a, b) => Number(b.firstChoice.length > 0) - Number(a.firstChoice.length > 0) || a.name.localeCompare(b.name)),
    dates: [...(inquiry.requested_dates ?? [])].sort(),
  }
}
