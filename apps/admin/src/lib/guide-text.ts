import { GUIDE_FIELDS, type FieldGroup, type GuideField, type GuideFieldKey, type GuideFieldValue } from '@fa/db/shared/guides/fields'

/** How the guide screen names and prints the field catalog. Pure: used on the server and in the browser. */

export const GROUP_LABELS: Record<FieldGroup, string> = {
  who:         'Who',
  cooperation: 'Cooperation',
  contact:     'Contact',
  agreement:   'Agreement',
  settlement:  'Settlement',
  scope:       'Scope',
  licence:     'Licence',
  pickup:      'Pickup',
  season:      'Season',
  description: 'Description',
}

export const FIELD_LABELS: Record<GuideFieldKey, string> = {
  name: 'Name', company: 'Company', country: 'Country', region: 'Region', base: 'Base', languages: 'Languages',
  cooperation_status: 'Status', first_choice_locations: 'First choice for locations',
  contact_channels: 'Channels', preferred_channel: 'Preferred channel', response_speed: 'Response speed',
  agreement_status: 'Agreement', agreement_date: 'Date', agreement_channel: 'Channel', agreement_proof: 'Proof',
  agreement_party_name: 'Party name', agreement_party_address: 'Party address', agreement_party_number: 'Party number',
  required_deposit: 'Deposit the guide requires', payment_methods: 'Payment methods', cancellation_rules: 'Cancellation rules',
  included: 'Included', not_included: 'Not included', max_anglers: 'Max anglers',
  licence_buyer: 'Who buys it', licence_guide_help: 'Guide helps', licence_price: 'Approximate price',
  pickup_place: 'Place', pickup_range: 'Range', pickup_time: 'Time',
  season_opens: 'Opens', season_closes: 'Closes', season_best: 'Best period',
  waters: 'Waters', species: 'Species', techniques_by_season: 'Techniques by season', wading_or_boat: 'Wading or boat',
  difficulty: 'Difficulty', beginners: 'Beginners', day_plan: 'Day plan', client_gear: 'Client gear',
  bad_weather_plan: 'Bad weather plan', accommodation: 'Accommodation', limitations: 'Limitations',
}

/** "off_season" → "off season". */
export const optionText = (option: string) => option.replaceAll('_', ' ')

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

/** YYYY-MM-DD → "1 Sep 2026". */
function dayText(day: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
}

/** When something was decided, as a day where FA works. */
export function momentText(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Warsaw' }).format(new Date(iso))
}

/** "07.09": the day of a message where FA works. */
export function shortDayText(iso: string): string {
  return new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Warsaw' }).format(new Date(iso))
}

/** "07.09 18:02": a message in the conversation panel. */
export function messageTimeText(iso: string): string {
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Warsaw' }).format(new Date(iso))
  return `${shortDayText(iso)} ${time}`
}

export function validityText(from: string | null, to: string | null): string {
  if (from != null && to != null) return `${dayText(from)} – ${dayText(to)}`
  if (from != null) return `from ${dayText(from)}`
  return to != null ? `until ${dayText(to)}` : 'no date limits'
}

export function valueText(key: GuideFieldKey, value: GuideFieldValue): string {
  const field: GuideField = GUIDE_FIELDS[key]
  if (Array.isArray(value)) return value.join(', ')
  if (field.type === 'choice') return optionText(String(value))
  if (field.type !== 'date') return String(value)
  if (field.precision === 'day') return dayText(String(value))
  const [month, day] = String(value).split('-').map(Number)
  return `${day} ${MONTHS[month - 1]}`
}
