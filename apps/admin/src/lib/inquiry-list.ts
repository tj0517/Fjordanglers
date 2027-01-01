/** What the Inquiries list does in the browser (FA-A.22): tabs, filters, texts; the card shares the texts. */
import type { Due, Silence, WentSilent } from '@fa/core/inquiries/follow-up'
import type { InquiryListItem } from '@fa/core/inquiries/list'
import type { TripFacts } from '@fa/core/inquiries/screen-facts'
import { canonicalStatus, isInquiryStatus, STATUS_LABELS } from '@fa/core/inquiries/state'
import { countryCode } from '@fa/db/shared/countries'
import { pickTab, tabHref } from '@/components/ui/tabs'

/** The tabs of the list; the first one is the bare address. */
export const LIST_TABS = ['today', 'active', 'waiting', 'postponed', 'silent', 'closed', 'calendar'] as const
export type ListTab = (typeof LIST_TABS)[number]

export interface InquiryFilters {
  tab:     ListTab
  q:       string
  phase:   string
  country: string
  unread:  boolean
  /** 'YYYY-MM-DD', the day open in the calendar. */
  day?:    string
}

type Address = { get(name: string): string | null } | null

/**
 * Tab and filters from the address; a tab, a phase or a country the list does not know is none.
 * `waiting=1` is the address of the former "Waiting for us" button.
 */
export function readFilters(address: Address, countries: string[]): InquiryFilters {
  const read = (name: string) => address?.get(name) ?? ''
  const tab = pickTab(read('tab') || (read('waiting') === '1' ? 'waiting' : ''), LIST_TABS)
  return {
    tab,
    q:       read('q'),
    phase:   isInquiryStatus(read('phase')) ? read('phase') : '',
    country: countries.includes(read('country')) ? read('country') : '',
    unread:  read('unread') === '1',
    ...(tab === 'calendar' && isDay(read('day')) ? { day: read('day') } : {}),
  }
}

const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text)

/** What every tab of the list keeps in its address. */
export const keptOf = ({ q, phase, country, unread }: InquiryFilters) => ({ q, phase, country, unread: unread ? '1' : '' })

/** The calendar's address has the open day too, so the way back from a card returns to it. */
const inAddress = (filters: InquiryFilters) => ({ ...keptOf(filters), day: filters.tab === 'calendar' ? filters.day ?? '' : '' })

export const addressOf = (filters: InquiryFilters) => tabHref('/inquiries', filters.tab, LIST_TABS[0], inAddress(filters))

/**
 * The card carries the tab and the filters of the list it was opened from, so the way back has them too.
 * The list's tab travels as `list`: on the card `tab` is the card's own.
 */
export function cardAddressOf(id: string, filters: InquiryFilters): string {
  const query = new URLSearchParams(Object.entries({ list: filters.tab === LIST_TABS[0] ? '' : filters.tab, ...inAddress(filters) }).filter(([, value]) => value !== ''))
  return query.size === 0 ? `/inquiries/${id}` : `/inquiries/${id}?${query}`
}

type Query = Record<string, string | string[] | undefined>
const CARRIED = ['list', 'q', 'phase', 'country', 'unread', 'waiting', 'day']

/** The part of a card's address that the card's own tabs have to keep. */
export function carriedOf(query: Query): Record<string, string> {
  return Object.fromEntries(CARRIED.flatMap(name => (typeof query[name] === 'string' ? [[name, query[name]]] : [])))
}

/** The list with the tab and filters that the address of a card carries. */
export function listAddressOf(query: Query): string {
  const { list = '', ...rest } = carriedOf(query)
  // A card address from before the tabs: its way back stays as it was, and opens "Waiting for us".
  if (list === '' && rest.waiting === '1') {
    const address = addressOf({ ...readFilters(new URLSearchParams(rest), [rest.country ?? '']), tab: LIST_TABS[0] })
    return `${address}${address.includes('?') ? '&' : '?'}waiting=1`
  }
  return addressOf(readFilters(new URLSearchParams({ ...rest, tab: list }), [rest.country ?? '']))
}

export function countriesOf(items: InquiryListItem[]): string[] {
  return [...new Set(items.flatMap(i => i.country ?? []))].sort()
}

/**
 * What matches the filters, tab by tab; the order stays. "Dziś" is what is due, a last follow-up to a silent
 * client too, which stands in "Went silent" as well. "Active" is every open one, those of "Dziś" too; "Waiting for us" takes them from anywhere, the calendar every one whose client asked for dates.
 */
export function filterInquiries(items: InquiryListItem[], filters: InquiryFilters): Record<ListTab, InquiryListItem[]> {
  const q = filters.q.trim().toLowerCase()
  const matching = items.filter(i =>
    (i.name.toLowerCase().includes(q) || (i.email ?? '').toLowerCase().includes(q))
    && (filters.phase === '' || i.phase === filters.phase)
    && (filters.country === '' || i.country === filters.country)
    && (!filters.unread || i.unread))
  return {
    today:     matching.filter(i => i.due != null),
    active:    matching.filter(i => i.section === 'today' || i.section === 'open'),
    waiting:   matching.filter(i => i.waitingForUs),
    postponed: matching.filter(i => i.section === 'postponed'),
    silent:    matching.filter(i => i.section === 'silent'),
    closed:    matching.filter(i => i.section === 'closed'),
    calendar:  matching.filter(i => i.requestedDates.length > 0),
  }
}

/** The inquiries of each requested day; one that asked for five days stands on all five. */
export function inquiriesByDay(items: InquiryListItem[]): Map<string, InquiryListItem[]> {
  const days = new Map<string, InquiryListItem[]>()
  for (const item of items) for (const date of item.requestedDates) days.set(date, [...(days.get(date) ?? []), item])
  return days
}

const daysText = (days: number) => `${days} ${days === 1 ? 'dzień' : 'dni'}`

/** "cisza klienta: 4 dni", "cisza przewodnika: 1 dzień" (FA-A.25); only the sides that have a counter. */
function silenceTexts({ client, guide }: Silence): string[] {
  return [
    client == null ? null : `cisza klienta: ${daysText(client)}`,
    guide == null ? null : `cisza przewodnika: ${daysText(guide)}`,
  ].filter(text => text != null)
}

const englishDays = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`

/** Which follow-up is due: "Follow-up 2 of 3 · silent 12 days", since the client's own last message; null when none is. */
export function followUpText(due: Due | null): string | null {
  if (due?.kind === 'last') return 'Last follow-up'
  return due?.kind === 'client' ? `Follow-up ${due.step} of 3 · silent ${englishDays(due.clientDays)}` : null
}

/** The client asked for this day; one a person brought back is only back. The day is said when it has passed. */
export const returnedText = ({ on, byDate }: Extract<Due, { kind: 'returned' }>, today: string) =>
  `${byDate ? 'klient prosił o kontakt' : 'wróciło z Postponed'} ${on === today ? 'dziś' : dateText(on, today)}`

/** The muted counters. A due follow-up already says how long the client is silent: here it is "our last message 5 days ago". */
export function quietTexts(silence: Silence, due: Due | null): string[] {
  if (due?.kind !== 'client') return silenceTexts(silence)
  return [...(due.ourDays == null ? [] : [`our last message ${englishDays(due.ourDays)} ago`]), ...silenceTexts({ ...silence, client: null })]
}

/** "since 5 Dec, from Offer presented", "last follow-up due 21 Dec"; what the log does not say is left out. */
export function wentSilentTexts({ since, from, last }: WentSilent, today: string): string[] {
  return [
    since == null ? null : `since ${dateText(since, today)}${from == null ? '' : `, from ${phaseText(canonicalStatus(from))}`}`,
    last == null ? null : last.state === 'skipped' ? 'no last follow-up' : `last follow-up ${last.state === 'sent' ? 'sent' : 'due'} ${dateText(last.on, today)}`,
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
