/** Filters, section numbers and rows of the Inquiries list (FA-A.22), without a database. */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { InquiryListItem } from '@fa/core/inquiries/list'
import { activityText, addressOf, cardAddressOf, dateText, filterInquiries, listAddressOf, readFilters, type InquiryFilters } from '@/lib/inquiry-list'

let address = new URLSearchParams()
vi.mock('next/navigation', () => ({ useSearchParams: () => address }))
import { InquiryList } from '@/components/inquiries/inquiry-list'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const item = (id: string, over: Partial<InquiryListItem> = {}): InquiryListItem => ({
  id, name: `Name ${id}`, email: `${id}@example.test`, phase: 'qualifying', section: 'open', country: 'Iceland', partySize: 2,
  tripLength: '3 days', lastActivityAt: '2026-12-20T10:00:00Z', lastMessage: { from: 'client', channel: 'email', text: 'Hello' }, nextStep: null,
  summary: null, waitingForUs: false, postponedUntil: null, clientWrote: false, unread: false,
  silence: { client: null, guide: null }, followUp: null, ...over,
})
const ITEMS = [
  item('anna', { phase: 'new', waitingForUs: true }),
  item('bert', { country: 'Norway', waitingForUs: true, unread: true }),
  item('cleo', { country: null, unread: true }),
  item('dora', { phase: 'postponed', section: 'postponed', postponedUntil: '2027-03-01', clientWrote: true }),
  item('emil', { phase: 'postponed', section: 'postponed', postponedUntil: '2026-12-31', country: 'Norway' }),
  item('fred', { phase: 'lost', section: 'closed' }),
  item('gina', { phase: 'paid', section: 'closed', country: 'Norway', unread: true }),
]
const NONE: InquiryFilters = { q: '', phase: '', country: '', waiting: false, unread: false }
const render = (items: InquiryListItem[], query = '') => {
  address = new URLSearchParams(query)
  return renderToStaticMarkup(<InquiryList inquiries={items} now={NOW} />)
}
const rowOf = (html: string, id: string) => html.split('<li ').find(part => part.startsWith(`data-inquiry="${id}"`)) ?? ''

describe('filters', () => {
  it.each<[string, Partial<InquiryFilters>, [string[], string[], string[]]]>([
    ['none', {}, [['anna', 'bert', 'cleo'], ['dora', 'emil'], ['fred', 'gina']]],
    ['search by name', { q: ' NAME b' }, [['bert'], [], []]],
    ['search by e-mail', { q: 'fred@EXAMPLE' }, [[], [], ['fred']]],
    ['an open phase', { phase: 'new' }, [['anna'], [], []]],
    ['a closed phase', { phase: 'lost' }, [[], [], ['fred']]],
    ['country', { country: 'Norway' }, [['bert'], ['emil'], ['gina']]],
    ['waiting for us', { waiting: true }, [['anna', 'bert'], [], []]],
    ['waiting for us in one country', { waiting: true, country: 'Norway' }, [['bert'], [], []]],
    ['unread', { unread: true }, [['bert', 'cleo'], [], ['gina']]],
    ['unread and waiting for us', { unread: true, waiting: true }, [['bert'], [], []]],
    ['unread in one country', { unread: true, country: 'Norway' }, [['bert'], [], ['gina']]],
    ['search in one phase', { q: 'name', phase: 'paid' }, [[], [], ['gina']]],
  ])('%s', (_name, filters, want) => {
    const { open, postponed, closed } = filterInquiries(ITEMS, { ...NONE, ...filters })
    expect([open, postponed, closed].map(list => list.map(i => i.id))).toEqual(want)
  })

  it('live in the address, and what the list does not know is no filter', () => {
    const filters = { q: 'a b&c', phase: 'paid', country: 'New Zealand', waiting: true, unread: true }
    const url = addressOf(filters)
    expect(url).toBe('/inquiries?q=a+b%26c&phase=paid&country=New+Zealand&waiting=1&unread=1')
    expect(readFilters(new URLSearchParams(url.split('?')[1]), ['New Zealand'])).toEqual(filters)
    expect(addressOf(NONE)).toBe('/inquiries')
    // To a card and back, and nothing from the address of the card but filters.
    const card = cardAddressOf('abc', filters)
    expect(card).toBe('/inquiries/abc?q=a+b%26c&phase=paid&country=New+Zealand&waiting=1&unread=1')
    expect(listAddressOf(Object.fromEntries(new URLSearchParams(card.split('?')[1])))).toBe(url)
    expect(listAddressOf({ q: ['a', 'b'], next: 'https://evil.test', phase: 'x' })).toBe('/inquiries')
    expect(readFilters(new URLSearchParams('phase=x&country=Narnia&waiting=yes&unread=yes'), ['Norway'])).toEqual(NONE)
  })
})

describe('the screen', () => {
  it('section headers show how many match', () => {
    expect(render(ITEMS)).toContain('Postponed (2)<span class="font-normal"> · client wrote</span>')
    expect(render(ITEMS)).toContain('Closed (2)<span class="font-normal"> · unread</span>')
    const norway = render(ITEMS, 'country=Norway')
    expect(norway).toContain('Postponed (1)')
    expect(norway).toContain('Closed (1)')
    expect(norway).not.toContain('client wrote')
    expect(render([item('dora', { phase: 'postponed', section: 'postponed', clientWrote: true, unread: true })])).toContain('</span><span class="font-normal"> · unread</span>')
  })

  it('sections are collapsed', () => {
    expect(render(ITEMS).match(/<details/g)).toHaveLength(2)
    expect(render(ITEMS)).not.toMatch(/<details[^>]* open/)
  })

  it('a full row, and the postponed extras', () => {
    const html = render([item('anna', { summary: 'Czeka na cenę', country: 'New Zealand', lastMessage: { from: 'us', channel: 'whatsapp', text: 'Hi' } }), ...ITEMS.slice(3, 5)])
    const row = rowOf(html, 'anna')
    for (const text of ['Name anna', 'NZ · 2 anglers · 3 days', 'Collecting info', '2h ago', 'aria-label="WhatsApp"', 'You: “Hi”', 'Czeka na cenę']) expect(row).toContain(text)
    expect(row).toContain('href="/inquiries/anna"')
    expect(row).not.toContain('Unread')
    expect(rowOf(render(ITEMS, 'unread=1'), 'bert')).toMatch(/href="\/inquiries\/bert\?unread=1".*aria-label="Unread"/)
    expect(rowOf(html, 'dora')).toContain('returns 1 Mar 2027')
    expect(rowOf(html, 'dora')).toContain('client wrote')
    expect(rowOf(html, 'emil')).toContain('returns 31 Dec')
    expect(rowOf(html, 'emil')).not.toContain('client wrote')
  })

  it.each([['client', 'Client'], ['us', 'You'], ['us-to-guide', 'You to guide'], ['guide', 'Guide']] as const)('a message from %s is signed "%s"', (from, author) => {
    expect(rowOf(render([item('anna', { lastMessage: { from, channel: 'email', text: 'Hi' } })]), 'anna')).toContain(`>${author}: “Hi”<`)
  })

  it('what is unknown is left out: no label, separator or dash', () => {
    const row = rowOf(render([item('anna', { country: null, tripLength: null, partySize: 1 })]), 'anna')
    expect(row).toContain('>1 angler<')
    const bare = rowOf(render([item('anna', { country: null, tripLength: null, partySize: null, lastMessage: null })]), 'anna')
    expect(bare.replace(/<[^>]*>/g, '|')).not.toMatch(/·|—|“|null|undefined|Client/)
    expect(bare).not.toContain('<p')
  })

  it('text is plain text, never HTML', () => {
    const html = render([item('anna', { name: '<img src=x>', summary: '<b>x</b>', lastMessage: { from: 'client', channel: 'email', text: '<script>alert(1)</script>' } })])
    expect(html).not.toMatch(/<img|<script|<b>/)
  })

  it('nothing to show', () => {
    expect(render([])).toContain('No inquiries')
    expect(render(ITEMS, 'q=nobody')).toContain('No inquiries')
    expect(render(ITEMS, 'q=fred')).not.toContain('No inquiries')
  })
})

it('times by the Warsaw clock', () => {
  const ago = (iso: string, now = NOW) => activityText(iso, now)
  expect([
    ago('2026-12-20T11:59:40Z'), ago('2026-12-20T11:48:00Z'), ago('2026-12-20T10:00:00Z'), ago('2026-12-19T22:59:00Z'),
    ago('2026-12-18T10:00:00Z'), ago('2025-12-18T10:00:00Z'),
    // 23:30 in Warsaw, read at 00:10; and the day after the clock change, 25 hours long.
    ago('2026-12-19T22:30:00Z', Date.parse('2026-12-19T23:10:00Z')), ago('2026-10-24T22:30:00Z', Date.parse('2026-10-26T10:00:00Z')),
  ]).toEqual(['just now', '12 min ago', '2h ago', 'yesterday', '18 Dec', '18 Dec 2025', '40 min ago', 'yesterday'])
  expect(dateText('2027-01-05', '2026-12-20')).toBe('5 Jan 2027')
})

describe('"Do odezwania się dziś" (FA-A.25)', () => {
  const TODAY = [
    item('hana', { phase: 'offer_presented', section: 'today', followUp: 'returned' }),
    item('iris', { phase: 'new', section: 'today', followUp: 'new', waitingForUs: true }),
    item('jon', { phase: 'waiting_guide', section: 'today', followUp: 'silence', silence: { client: 0, guide: 1 } }),
    item('kai', { phase: 'offer_presented', section: 'today', followUp: 'silence', silence: { client: 4, guide: null }, country: 'Norway' }),
  ]
  const ALL = [...TODAY, ...ITEMS, item('lena', { silence: { client: 1, guide: null } })]

  it('is its own part of the list, on top, with its number; the rows are not repeated below', () => {
    const { today, open } = filterInquiries(ALL, NONE)
    expect(today.map(i => i.id)).toEqual(['hana', 'iris', 'jon', 'kai'])
    expect(open.map(i => i.id)).toEqual(['anna', 'bert', 'cleo', 'lena'])
    const html = render(ALL)
    expect(html).toContain('<h2 id="follow-up-today" class="py-1 text-sm f-body font-semibold text-foreground">Do odezwania się dziś (4)</h2>')
    expect(html.indexOf('Do odezwania się dziś')).toBeLessThan(html.indexOf('data-inquiry="anna"'))
    expect(html.match(/data-inquiry="kai"/g)).toHaveLength(1)
  })

  it('the filters apply to it, and its number follows them', () => {
    expect(render(ALL, 'country=Norway')).toContain('Do odezwania się dziś (1)')
    expect(filterInquiries(ALL, { ...NONE, waiting: true }).today.map(i => i.id)).toEqual(['iris'])
  })

  it('with nothing in it there is no section', () => {
    expect(render(ITEMS)).not.toContain('Do odezwania')
    expect(render(ALL, 'country=Iceland&phase=qualifying')).not.toContain('Do odezwania')
  })

  it('rows say why: back today on the client\'s date, and each silence counter', () => {
    const html = render(ALL)
    expect(rowOf(html, 'hana')).toContain('<span class="font-semibold whitespace-nowrap">klient prosił o kontakt dziś</span>')
    expect(rowOf(html, 'jon')).toContain('<span class="whitespace-nowrap">cisza klienta: 0 dni</span>')
    expect(rowOf(html, 'jon')).toContain('<span class="whitespace-nowrap">cisza przewodnika: 1 dzień</span>')
    expect(rowOf(html, 'kai')).toContain('cisza klienta: 4 dni')
    expect(rowOf(html, 'lena')).toContain('cisza klienta: 1 dzień')
    for (const id of ['hana', 'iris', 'anna']) expect(rowOf(html, id)).not.toContain('cisza')
    expect(rowOf(html, 'kai')).not.toContain('kontakt dziś')
  })
})
