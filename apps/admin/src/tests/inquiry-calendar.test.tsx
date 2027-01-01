/** The Calendar tab of the Inquiries list (FA-A.46), without a database. */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { InquiryListItem } from '@fa/core/inquiries/list'
import { addressOf, cardAddressOf, inquiriesByDay, listAddressOf, readFilters } from '@/lib/inquiry-list'

let address = new URLSearchParams()
vi.mock('next/navigation', () => ({ useSearchParams: () => address }))
vi.mock('@/actions/care', () => ({}))
vi.mock('@/actions/client-ready', () => ({}))
import { InquiryList } from '@/components/inquiries/inquiry-list'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const item = (id: string, requestedDates: string[], over: Partial<InquiryListItem> = {}): InquiryListItem => ({
  id, name: `Name ${id}`, email: null, phase: 'qualifying', section: 'open', country: 'Iceland', partySize: 2, tripLength: null,
  lastActivityAt: '2026-12-20T10:00:00Z', lastMessage: null, nextStep: null, summary: null, waitingForUs: false, postponedUntil: null,
  clientWrote: false, unread: false, newsAt: '2026-12-20T10:00:00Z', silence: { client: null, ours: null, guide: null }, due: null, wentSilent: null, missing: [],
  tripTitle: null, requestedDates, ...over,
})
const ITEMS = [
  item('anna', ['2026-12-28', '2026-12-29', '2027-01-04'], { tripTitle: 'Winter char' }),
  item('bert', ['2026-12-29'], { phase: 'new', country: 'Norway', unread: true, partySize: 1 }),
  item('gina', ['2026-12-29', '2026-12-31'], { phase: 'lost', section: 'closed' }),
  item('nora', []),
]
const render = (query: string, items = ITEMS) => {
  address = new URLSearchParams(`tab=calendar&${query}`)
  return renderToStaticMarkup(<InquiryList inquiries={items} now={NOW} />)
}
/** 'day state: phases of its dots', only the days with a dot or a mark. */
const drawn = (html: string) => html.split('<button type="button" data-date="').slice(1).flatMap(part => {
  const [, day, state] = /^([\d-]+)" data-state="(\w+)"/.exec(part) ?? []
  const dots = [...part.split('</button>')[0].matchAll(/data-dot="(\w+)"/g)].map(m => m[1])
  return dots.length === 0 && state === 'plain' ? [] : [`${day.slice(5)} ${state}: ${dots.join(' ')}`]
})
const listed = (html: string) => [...html.matchAll(/<li data-inquiry="(\w+)"/g)].map(m => m[1])

describe('the month', () => {
  it('opens on today\'s month, with a dot per inquiry on each requested date; closed ones too', () => {
    const html = render('')
    expect(html).toContain('data-month="2026-12"')
    expect(drawn(html)).toEqual(['12-28 plain: qualifying', '12-29 plain: qualifying new lost', '12-31 plain: lost'])
    expect(html).toContain('aria-label="Tuesday 29 December 2026: 3 inquiries"')
    expect(html).toMatch(/data-date="2026-12-20"[^>]*aria-current="date"/)
    expect(html).toContain('Choose a day to see its inquiries.')
  })
  it('more than four on one day: four dots and how many more', () => {
    const html = render('', Array.from({ length: 6 }, (_, i) => item(`c${i}`, ['2026-12-24'])))
    expect(drawn(html)).toEqual([`12-24 plain: ${Array(4).fill('qualifying').join(' ')}`])
    expect(html).toContain('>+2<')
  })
  it.each([
    ['q=anna', ['12-28 plain: qualifying', '12-29 plain: qualifying']], ['phase=lost', ['12-29 plain: lost', '12-31 plain: lost']],
    ['country=Norway', ['12-29 plain: new']], ['unread=1', ['12-29 plain: new']],
  ])('%s narrows it', (query, days) => { expect(drawn(render(query))).toEqual(days) })
  it('nothing to show is said', () => { expect(render('q=nora')).toContain('No inquiries with requested dates') })
  it('the tab has no number', () => { expect(render('')).toMatch(/data-tab="calendar"[^>]*>Calendar<\/a>/) })
  it('a day has each inquiry once', () => { expect(inquiriesByDay(ITEMS).get('2026-12-29')?.map(i => i.id)).toEqual(['anna', 'bert', 'gina']) })
})

describe('an open day', () => {
  it('lists its inquiries with everything asked for, and marks their other dates', () => {
    const html = render('day=2026-12-28')
    expect(listed(html)).toEqual(['anna'])
    expect(drawn(html)).toEqual(['12-28 open: qualifying', '12-29 also: qualifying new lost', '12-31 plain: lost'])
    const row = html.split('<li data-inquiry="anna"')[1]
    for (const text of ['Name anna', 'Collecting info', 'Winter char', 'IS · 2 anglers', '28 Dec', '29 Dec', '4 Jan 2027']) expect(row).toContain(text)
    expect(row).toContain('href="/inquiries/anna?list=calendar&amp;day=2026-12-28"')
  })
  it('opens on its own month, and a day without inquiries says so', () => {
    const html = render('day=2027-01-05')
    expect(html).toContain('data-month="2027-01"')
    expect(html).toContain('no inquiries')
    expect(listed(html)).toEqual([])
  })
})

it('to a card and back: the calendar, its day and the filters; the day means nothing elsewhere', () => {
  const filters = { tab: 'calendar', q: '', phase: '', country: 'Norway', unread: false, day: '2026-12-29' } as const
  expect(addressOf(filters)).toBe('/inquiries?tab=calendar&country=Norway&day=2026-12-29')
  const card = cardAddressOf('abc', filters)
  expect(card).toBe('/inquiries/abc?list=calendar&country=Norway&day=2026-12-29')
  expect(listAddressOf(Object.fromEntries(new URLSearchParams(card.split('?')[1])))).toBe(addressOf(filters))
  expect(addressOf({ ...filters, tab: 'closed' })).toBe('/inquiries?tab=closed&country=Norway')
  for (const query of ['tab=calendar&day=2026-02-31', 'tab=calendar&day=x', 'tab=calendar&day=2026-13-01', 'tab=closed&day=2026-12-29']) {
    expect(readFilters(new URLSearchParams(query), []).day).toBeUndefined()
  }
})
