/** What the Inquiries list does in the browser (FA-A.22): filters, section numbers, texts; the card shares the texts. */
import type { Silence } from '@fa/core/inquiries/follow-up'
import type { InquiryListItem } from '@fa/core/inquiries/list'
import type { TripFacts } from '@fa/core/inquiries/screen-facts'
import { isInquiryStatus, STATUS_LABELS } from '@fa/core/inquiries/state'
import { countryCode } from '@fa/db/shared/countries'

export interface InquiryFilters {
  q:       string
  phase:   string
  country: string
  waiting: boolean
  unread:  boolean
}

/** Filters from the address; a phase or a country the list does not know is no filter. */
export function readFilters(address: { get(name: string): string | null } | null, countries: string[]): InquiryFilters {
  const read = (name: string) => address?.get(name) ?? ''
  return {
    q:       read('q'),
    phase:   isInquiryStatus(read('phase')) ? read('phase') : '',
    country: countries.includes(read('country')) ? read('country') : '',
    waiting: read('waiting') === '1',
    unread:  read('unread') === '1',
  }
}

export function addressOf({ q, phase, country, waiting, unread }: InquiryFilters): string {
  const set = Object.entries({ q, phase, country, waiting: waiting ? '1' : '', unread: unread ? '1' : '' }).filter(([, value]) => value !== '')
  return set.length === 0 ? '/inquiries' : `/inquiries?${new URLSearchParams(set)}`
}

/** The card carries the filters of the list it was opened from, so the way back has them too. */
export const cardAddressOf = (id: string, filters: InquiryFilters) => addressOf(filters).replace('/inquiries', `/inquiries/${id}`)

/** The list with the filters that the address of a card carries. */
export function listAddressOf(query: Record<string, string | string[] | undefined>): string {
  const address = new URLSearchParams(Object.entries(query).flatMap(([name, value]) => (typeof value === 'string' ? [[name, value]] : [])))
  return addressOf(readFilters(address, [address.get('country') ?? '']))
}

export function countriesOf(items: InquiryListItem[]): string[] {
  return [...new Set(items.flatMap(i => i.country ?? []))].sort()
}

/** What matches every filter, split into "Do odezwania się dziś", the main list and the two sections; the order stays. */
export function filterInquiries(items: InquiryListItem[], filters: InquiryFilters) {
  const q = filters.q.trim().toLowerCase()
  const matching = items.filter(i =>
    (i.name.toLowerCase().includes(q) || i.email.toLowerCase().includes(q))
    && (filters.phase === '' || i.phase === filters.phase)
    && (filters.country === '' || i.country === filters.country)
    && (!filters.waiting || i.waitingForUs)
    && (!filters.unread || i.unread))
  return {
    today:     matching.filter(i => i.section === 'today'),
    open:      matching.filter(i => i.section === 'open'),
    postponed: matching.filter(i => i.section === 'postponed'),
    closed:    matching.filter(i => i.section === 'closed'),
  }
}

const daysText = (days: number) => `${days} ${days === 1 ? 'dzień' : 'dni'}`

/** "cisza klienta: 4 dni", "cisza przewodnika: 1 dzień" (FA-A.25); only the sides that have a counter. */
export function silenceTexts({ client, guide }: Silence): string[] {
  return [
    client == null ? null : `cisza klienta: ${daysText(client)}`,
    guide == null ? null : `cisza przewodnika: ${daysText(guide)}`,
  ].filter(text => text != null)
}

export const phaseText = (phase: string) => (isInquiryStatus(phase) ? STATUS_LABELS[phase] : phase)

/** "NZ · 2 anglers · 3 days"; what is unknown is left out. */
export function tripText({ country, partySize, tripLength }: TripFacts): string {
  return [
    country == null ? null : countryCode(country) ?? country,
    partySize == null ? null : `${partySize} ${partySize === 1 ? 'angler' : 'anglers'}`,
    tripLength,
  ].filter(fact => fact != null).join(' · ')
}

const ZONE = 'Europe/Warsaw'
/** The calendar day in Warsaw, 'YYYY-MM-DD'. */
export const dayOf = (time: number) => new Date(time).toLocaleDateString('en-CA', { timeZone: ZONE })

/** "just now", "12 min ago", "2h ago", "yesterday", "18 Nov", "18 Nov 2025" — by the Warsaw clock. */
export function activityText(at: string, now: number): string {
  const time = Date.parse(at)
  const minutes = Math.floor((now - time) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const [day, today] = [dayOf(time), dayOf(now)]
  if (day === today) return `${Math.floor(minutes / 60)}h ago`
  // Both days as UTC midnights, so a clock change does not move "yesterday".
  if (Date.parse(today) - Date.parse(day) === 86_400_000) return 'yesterday'
  return dateText(day, today)
}

/** "18 Nov", with the year when it is not this one. Both are 'YYYY-MM-DD'. */
export function dateText(day: string, today: string): string {
  const year = day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year, timeZone: 'UTC' })
}

/** "12 Dec, 14:02" by the Warsaw clock, with the year when it is not this one. */
export function momentText(at: string, now: number): string {
  const time = new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: ZONE })
  return `${dateText(dayOf(Date.parse(at)), dayOf(now))}, ${time}`
}
