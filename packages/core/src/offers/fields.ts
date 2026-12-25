/**
 * The fields of a client's offer (FA-A.36): their names, how a value reads, and what the card warns about.
 * Pure, for the site that reads the file, the panel and the guide's view alike.
 */
import { parseIsoDateStrict } from '../inquiries/dates'
import { tripDatesText } from './text'

/** In the order they are shown; the database accepts these and no other (client_offer_fields_field). */
export const OFFER_FIELDS = [
  'dates', 'fishing_days', 'anglers', 'guides', 'area', 'plan', 'fish_method', 'lodging', 'getting_there', 'included', 'not_included',
] as const
export type OfferFieldName = typeof OFFER_FIELDS[number]

export const OFFER_FIELD_LABELS: Record<OfferFieldName, string> = {
  dates:         'Dates',
  fishing_days:  'Fishing days',
  anglers:       'Anglers',
  guides:        'Guides',
  area:          'Waters',
  plan:          'Plan',
  fish_method:   'Fish and method',
  lodging:       'House',
  getting_there: 'Pick-up',
  included:      'Included',
  not_included:  'Not included',
}

/** The words of the file a value comes from; `page` is null for a Word file, which has none. */
export interface OfferPassage { quote: string; page: number | null }
export interface OfferOption { value: string; passages: OfferPassage[] }

export const OFFER_VALUE_MAX = 4000

/** Any leap year: a day without a year is checked and worded as a day of it. */
const NO_YEAR = '2000'
const withYear = (day: string) => (day.startsWith('--') ? `${NO_YEAR}${day.slice(1)}` : day)

export interface OfferDates { from: string; to: string }

/** '2027-05-06/2027-05-09', or '--05-06/--05-09' when the file names no year; null for anything else. */
export function parseOfferDates(value: string): OfferDates | null {
  const [from, to, ...more] = value.split('/')
  if (to == null || more.length > 0 || from.startsWith('--') !== to.startsWith('--')) return null
  if (!parseIsoDateStrict(withYear(from)) || !parseIsoDateStrict(withYear(to))) return null
  // Without a year the end may be in January of the next one.
  return !from.startsWith('--') && from > to ? null : { from, to }
}

const datesText = (from: string, to: string) => tripDatesText(withYear(from), withYear(to))!.replaceAll(` ${NO_YEAR}`, '')

/** How a value reads; every field but the dates is its own text. */
export function offerFieldText(field: OfferFieldName, value: string): string {
  const dates = field === 'dates' ? parseOfferDates(value) : null
  return dates == null ? value : datesText(dates.from, dates.to)
}

/**
 * The client's confirmed dates when the offer says others: "6–9 May". The year is named only when it is
 * the year that differs. Null when they agree, as far as the offer says.
 */
export function otherConfirmedDates(value: string, confirmed: { start: string; end: string } | null): string | null {
  const dates = parseOfferDates(value)
  if (dates == null || confirmed == null) return null
  const day = (date: string) => date.slice(-5)
  const sameDays = day(dates.from) === day(confirmed.start) && day(dates.to) === day(confirmed.end)
  const sameYear = dates.from.startsWith('--') || (dates.from.slice(0, 4) === confirmed.start.slice(0, 4) && dates.to.slice(0, 4) === confirmed.end.slice(0, 4))
  if (sameDays && sameYear) return null
  const text = tripDatesText(confirmed.start, confirmed.end)!
  return sameYear ? text.replace(/ \d{4}/g, '') : text
}

const MONEY = '(?:EUR|USD|GBP|ISK|NOK|SEK|DKK|NZD|AUD|CAD|CHF|PLN|euros?|dollars?|kr|kr[oó]n(?:a|ur)|kron(?:er|or)|NZ\\$|US\\$|[€$£¥])'
// "pounds" is left out: on a fishing trip it is a weight.
const PRICE = new RegExp(`(?<![\\p{L}\\d])${MONEY}\\.?\\s?\\d|\\d\\s?k?\\s?${MONEY}(?![\\p{L}\\d])`, 'iu')

/** Does the text name an amount of money? */
export const mentionsPrice = (text: string) => PRICE.test(text)
