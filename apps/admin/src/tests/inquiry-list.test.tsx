/** Filters, tab numbers and rows of the Inquiries list (FA-A.22), without a database. */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { InquiryListItem } from '@fa/core/inquiries/list'
import { activityText, addressOf, cardAddressOf, dateText, filterInquiries, listAddressOf, readFilters, type InquiryFilters } from '@/lib/inquiry-list'

let address = new URLSearchParams()
vi.mock('next/navigation', () => ({ useSearchParams: () => address }))
vi.mock('@/actions/care', () => ({}))
vi.mock('@/actions/client-ready', () => ({}))
import { InquiryList } from '@/components/inquiries/inquiry-list'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const item = (id: string, over: Partial<InquiryListItem> = {}): InquiryListItem => ({
  id, name: `Name ${id}`, email: `${id}@example.test`, phase: 'qualifying', section: 'open', country: 'Iceland', partySize: 2,
  tripLength: '3 days', lastActivityAt: '2026-12-20T10:00:00Z', lastMessage: { from: 'client', channel: 'email', text: 'Hello' }, nextStep: null,
  summary: null, waitingForUs: false, postponedUntil: null, clientWrote: false, unread: false, newsAt: '2026-12-20T10:00:00Z',
  silence: { client: null, guide: null }, followUp: null, missing: [], tripTitle: null, requestedDates: [], ...over,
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
const NONE: InquiryFilters = { tab: 'today', q: '', phase: '', country: '', unread: false }
const render = (items: InquiryListItem[], query = '') => {
  address = new URLSearchParams(query)
  return renderToStaticMarkup(<InquiryList inquiries={items} now={NOW} />)
}
const rowOf = (html: string, id: string) => html.split('<tr ').find(part => part.startsWith(`data-inquiry="${id}"`)) ?? ''
/** The number on each tab. */
const counts = (html: string) => [...html.matchAll(/data-tab="(\w+)"[^>]*>[^<]*<span[^>]*>(\d+)</g)].map(([, tab, n]) => `${tab} ${n}`)
const shown = (html: string) => [...html.matchAll(/data-inquiry="(\w+)"/g)].map(([, id]) => id)

describe('filters', () => {
  // [active, waiting, postponed, closed]
  it.each<[string, Partial<InquiryFilters>, [string[], string[], string[], string[]]]>([
    ['none', {}, [['anna', 'bert', 'cleo'], ['anna', 'bert'], ['dora', 'emil'], ['fred', 'gina']]],
    ['search by name', { q: ' NAME b' }, [['bert'], ['bert'], [], []]],
    ['search by e-mail', { q: 'fred@EXAMPLE' }, [[], [], [], ['fred']]],
    ['an open phase', { phase: 'new' }, [['anna'], ['anna'], [], []]],
    ['a closed phase', { phase: 'lost' }, [[], [], [], ['fred']]],
    ['country', { country: 'Norway' }, [['bert'], ['bert'], ['emil'], ['gina']]],
    ['unread', { unread: true }, [['bert', 'cleo'], ['bert'], [], ['gina']]],
    ['unread in one country', { unread: true, country: 'Norway' }, [['bert'], ['bert'], [], ['gina']]],
    ['search in one phase', { q: 'name', phase: 'paid' }, [[], [], [], ['gina']]],
  ])('%s', (_name, filters, want) => {
    const { active, waiting, postponed, closed } = filterInquiries(ITEMS, { ...NONE, ...filters })
    expect([active, waiting, postponed, closed].map(list => list.map(i => i.id))).toEqual(want)
  })

  it('live in the address with the tab, and what the list does not know is no filter', () => {
    const filters: InquiryFilters = { tab: 'closed', q: 'a b&c', phase: 'paid', country: 'New Zealand', unread: true }
    const url = addressOf(filters)
    expect(url).toBe('/inquiries?tab=closed&q=a+b%26c&phase=paid&country=New+Zealand&unread=1')
    expect(readFilters(new URLSearchParams(url.split('?')[1]), ['New Zealand'])).toEqual(filters)
    expect(addressOf(NONE)).toBe('/inquiries')
    // To a card and back: the list's tab travels as `list`, so the card's own `tab` does not touch it.
    const card = cardAddressOf('abc', filters)
    expect(card).toBe('/inquiries/abc?list=closed&q=a+b%26c&phase=paid&country=New+Zealand&unread=1')
    expect(listAddressOf({ ...Object.fromEntries(new URLSearchParams(card.split('?')[1])), tab: 'offer' })).toBe(url)
    expect(cardAddressOf('abc', NONE)).toBe('/inquiries/abc')
    expect(listAddressOf({ q: ['a', 'b'], next: 'https://evil.test', phase: 'x', list: 'x', tab: 'history' })).toBe('/inquiries')
    expect(readFilters(new URLSearchParams('tab=x&phase=x&country=Narnia&unread=yes'), ['Norway'])).toEqual(NONE)
  })

  it('an old address with waiting=1 still opens "Waiting for us"', () => {
    expect(readFilters(new URLSearchParams('waiting=1'), []).tab).toBe('waiting')
    expect(shown(render(ITEMS, 'waiting=1'))).toEqual(['anna', 'bert'])
    expect(listAddressOf({ waiting: '1' })).toBe('/inquiries?waiting=1')
    expect(listAddressOf({ waiting: '1', q: 'a' })).toBe('/inquiries?q=a&waiting=1')
    expect(readFilters(new URLSearchParams('waiting=yes'), []).tab).toBe('today')
  })
})

describe('the screen', () => {
  it('each tab shows how many match, and only the open one is drawn', () => {
    expect(counts(render(ITEMS))).toEqual(['today 0', 'active 3', 'waiting 2', 'postponed 2', 'closed 2'])
    expect(counts(render(ITEMS, 'tab=closed&country=Norway'))).toEqual(['today 0', 'active 1', 'waiting 1', 'postponed 1', 'closed 1'])
    expect(shown(render(ITEMS, 'tab=closed'))).toEqual(['fred', 'gina'])
    expect(shown(render(ITEMS, 'tab=postponed'))).toEqual(['dora', 'emil'])
    expect(shown(render(ITEMS, 'tab=xyz'))).toEqual([])
  })

  it('a tab link keeps the search and the filters', () => {
    expect(render(ITEMS, 'q=name&unread=1')).toContain('href="/inquiries?tab=closed&amp;q=name&amp;unread=1"')
  })

  it('the next step, with the one line under it; the last message only where there is no next step', () => {
    const next = rowOf(render([item('anna', { nextStep: 'Zapytać o termin', summary: 'Czeka na cenę' })], 'tab=active'), 'anna')
    expect(next).toMatch(/<p class="[^"]*font-medium[^"]*">Zapytać o termin<\/p><p class="[^"]*text-muted[^"]*">Czeka na cenę<\/p>/)
    expect(next).not.toContain('Hello')
    const none = rowOf(render([item('anna', { summary: 'Czeka na cenę' })], 'tab=active'), 'anna')
    expect(none).toContain('Client: “Hello”')
    expect(none).toContain('aria-label="Email"')
    expect(none).toContain('Czeka na cenę')
  })

  it('a full row, and the postponed extras', () => {
    const html = render([item('anna', { summary: 'Czeka na cenę', country: 'New Zealand', lastMessage: { from: 'us', channel: 'whatsapp', text: 'Hi' } })], 'tab=active')
    const postponed = render(ITEMS.slice(3, 5), 'tab=postponed')
    const row = rowOf(html, 'anna')
    for (const text of ['Name anna', 'NZ · 2 anglers · 3 days', 'Collecting info', '2h ago', 'aria-label="WhatsApp"', 'You: “Hi”', 'Czeka na cenę']) expect(row).toContain(text)
    expect(row).toContain('href="/inquiries/anna?list=active"')
    expect(row).not.toContain('Unread')
    expect(rowOf(render(ITEMS, 'tab=active&unread=1'), 'bert')).toMatch(/href="\/inquiries\/bert\?list=active&amp;unread=1".*aria-label="Unread"/)
    expect(rowOf(postponed, 'dora')).toContain('returns 1 Mar 2027')
    expect(rowOf(postponed, 'dora')).toContain('client wrote')
    expect(rowOf(postponed, 'emil')).toContain('returns 31 Dec')
    expect(rowOf(postponed, 'emil')).not.toContain('client wrote')
    // The quiet tabs say it beside their number, as the collapsed sections did (FA-A.32).
    expect(render(ITEMS.slice(3, 5), '')).toMatch(/data-tab="postponed"[^>]*>Postponed.*?data-note="client wrote"/)
    expect(render([ITEMS[4]], '')).not.toContain('data-note')
  })

  it.each([['client', 'Client'], ['us', 'You'], ['us-to-guide', 'You to guide'], ['guide', 'Guide']] as const)('a message from %s is signed "%s"', (from, author) => {
    expect(rowOf(render([item('anna', { lastMessage: { from, channel: 'email', text: 'Hi' } })], 'tab=active'), 'anna')).toContain(`>${author}: “Hi”<`)
  })

  it.each([['form', 'Inquiry form', 'lucide-file-text'], ['typed', 'First message', 'lucide-pencil']] as const)('no message yet: the text of the inquiry (%s) has the icon "%s"', (channel, label, icon) => {
    const row = rowOf(render([item('anna', { lastMessage: { from: 'client', channel, text: 'Hi' } })], 'tab=active'), 'anna')
    expect(row).toContain(`aria-label="${label}"`)
    expect(row).toContain(icon)
  })

  it('what is unknown is left out: no label, separator or dash', () => {
    const row = rowOf(render([item('anna', { country: null, tripLength: null, partySize: 1 })], 'tab=active'), 'anna')
    expect(row).toContain('>1 angler<')
    const bare = rowOf(render([item('anna', { country: null, tripLength: null, partySize: null, lastMessage: null })], 'tab=active'), 'anna')
    expect(bare.replace(/<[^>]*>/g, '|')).not.toMatch(/·|—|“|null|undefined|Client/)
    expect(bare).not.toContain('<p')
  })

  it('text is plain text, never HTML', () => {
    const html = render([item('anna', { name: '<img src=x>', summary: '<b>x</b>', lastMessage: { from: 'client', channel: 'email', text: '<script>alert(1)</script>' } })], 'tab=active')
    expect(html).not.toMatch(/<img|<script|<b>/)
  })

  it('nothing to show', () => {
    expect(render([])).toContain('No inquiries')
    expect(render(ITEMS, 'tab=active&q=nobody')).toContain('No inquiries')
    expect(render(ITEMS, 'tab=closed&q=fred')).not.toContain('No inquiries')
    // A match in another tab: this one is empty, and the number says where to look.
    expect(render(ITEMS, 'tab=active&q=fred')).toContain('No inquiries')
    expect(counts(render(ITEMS, 'tab=active&q=fred'))).toContain('closed 1')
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

  it('is the tab opened first, with its number; its rows are in "Active" too', () => {
    const { today, active } = filterInquiries(ALL, NONE)
    expect(today.map(i => i.id)).toEqual(['hana', 'iris', 'jon', 'kai'])
    expect(active.map(i => i.id)).toEqual(['hana', 'iris', 'jon', 'kai', 'anna', 'bert', 'cleo', 'lena'])
    const html = render(ALL)
    expect(shown(html)).toEqual(['hana', 'iris', 'jon', 'kai'])
    expect(html).toContain('aria-label="Do odezwania się dziś"')
    expect(counts(html)[0]).toBe('today 4')
    expect(html).toMatch(/aria-current="page"[^>]*>Dziś/)
  })

  it('the filters apply to it, and its number follows them', () => {
    expect(counts(render(ALL, 'country=Norway'))[0]).toBe('today 1')
    expect(filterInquiries(ALL, NONE).waiting.map(i => i.id)).toEqual(['iris', 'anna', 'bert'])
  })

  it('with nothing in it the tab says so', () => {
    expect(render(ITEMS)).toContain('No inquiries')
    expect(counts(render(ALL, 'country=Iceland&phase=qualifying'))[0]).toBe('today 0')
  })

  it('rows say why: back today on the client\'s date, and each silence counter', () => {
    const html = render(ALL, 'tab=active')
    expect(rowOf(html, 'hana')).toMatch(/<span class="font-semibold whitespace-nowrap[^"]*">klient prosił o kontakt dziś<\/span>/)
    expect(rowOf(html, 'jon')).toContain('<span class="whitespace-nowrap">cisza klienta: 0 dni</span>')
    expect(rowOf(html, 'jon')).toContain('<span class="whitespace-nowrap">cisza przewodnika: 1 dzień</span>')
    expect(rowOf(html, 'kai')).toContain('cisza klienta: 4 dni')
    expect(rowOf(html, 'lena')).toContain('cisza klienta: 1 dzień')
    for (const id of ['hana', 'iris', 'anna']) expect(rowOf(html, id)).not.toContain('cisza')
    expect(rowOf(html, 'kai')).not.toContain('kontakt dziś')
  })
})

it('a paid client shows every missing thing on its own red line; the others none (FA-A.34)', () => {
  const html = render([item('paid', { phase: 'paid', section: 'closed', missing: ['guide', 'dates', 'amount'] }), item('done', { phase: 'paid', section: 'closed' })], 'tab=closed')
  const row = rowOf(html, 'paid')
  expect([...row.matchAll(/data-mark="(\w+)"/g)].map(m => m[1])).toEqual(['guide', 'dates', 'amount'])
  for (const text of ['No guide assigned', 'Confirm dates', 'Set guide amount', 'Choose guide', 'Set dates', 'No dates: voucher', 'Set amount']) expect(row).toContain(text)
  expect(rowOf(html, 'done')).not.toContain('data-mark')
  expect(counts(html)).toContain('closed 2')
})
