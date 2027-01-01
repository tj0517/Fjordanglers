/** What the inquiry card shows (FA-A.23), without a database. */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CardEvent, CardMessage, InquiryCard } from '@fa/core/inquiries/card'
import { phoneSmsOption, type PhoneSmsOption } from '@fa/core/channels/phone-sms'
import type { ClientOffer } from '@fa/core/offers/client-offer'
import { OFFER_FIELDS, type OfferFieldName } from '@fa/core/offers/fields'
import type { OfferFieldView, OfferReadingView } from '@fa/core/offers/offer-reading'

vi.mock('@/actions/inquiries', () => ({}))
vi.mock('@/actions/reply', () => ({}))
vi.mock('@/actions/client-offer', () => ({}))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => ({ refresh: () => {} }) }))
import { CardHeader } from '@/components/inquiries/card-header'
import { ClientOfferSection } from '@/components/inquiries/client-offer'
import { Composer } from '@/components/inquiries/composer'
import { History } from '@/components/inquiries/history'
import { Summary } from '@/components/inquiries/summary'
import { Thread } from '@/components/inquiries/thread'
import { smsAddress } from '@/lib/sms-address'
import { blockText, type NoticeView } from '@/lib/offer-notice'
import { closedRequestsOf, eventText, eventWho } from '@/lib/inquiry-history'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const CARD: InquiryCard = {
  id: 'a', name: 'John P.', email: 'john@example.test', phone: null, instagram: null, status: 'qualifying', phase: 'qualifying', next: ['waiting_guide', 'lost'],
  depositPaid: false, country: null, partySize: null, tripLength: null, postponedUntil: null, clientWrote: false, handedOver: null, refunds: [], twinRefunds: [], refusedRefunds: [], refundable: null,
  summary: null, thread: [], history: [], seenThrough: '2026-12-12T13:02:00Z', standing: { silence: { client: null, ours: null, guide: null }, due: null, wentSilent: null, steps: [] }, reviewLinkSentAt: null, requestedDates: [],
}
const header = (over: Partial<InquiryCard> = {}) => renderToStaticMarkup(<CardHeader card={{ ...CARD, ...over }} now={NOW} back="/inquiries" />)
const message = (over: Partial<CardMessage>): CardMessage => ({ id: 'm', from: 'client', channel: 'email', at: '2026-12-12T13:02:00Z', text: 'Hello', guideName: null, files: [], ...over })
const thread = (...messages: CardMessage[]) => renderToStaticMarkup(<Thread inquiryId="a" messages={messages} now={NOW} />)
const event = (type: string, over: Partial<CardEvent> = {}): CardEvent => ({
  id: type, type, fromStatus: null, toStatus: null, channel: null, payload: {}, actor: 'admin', actorName: null, guideName: null, at: '2026-12-12T13:02:00Z', ...over,
})

describe('the header', () => {
  it('facts, and the select with exactly the moves it was given', () => {
    const html = header({ phone: '+64 21 000', country: 'New Zealand', partySize: 2, tripLength: '3 days' })
    for (const text of ['John P.', 'john@example.test · +64 21 000', 'NZ · 2 anglers · 3 days']) expect(html).toContain(text)
    expect([...html.matchAll(/<option value="(\w+)"/g)].map(m => m[1])).toEqual(['qualifying', 'waiting_guide', 'lost'])
    expect(html).not.toContain('Handed over')
  })

  it('says when the review link went out (FA-A.38), and nothing before that', () => {
    expect(header({ reviewLinkSentAt: '2026-12-18T09:30:00Z' }).replace(/<[^>]*>/g, '')).toContain('Review link sent 18 Dec, 10:30')
    expect(header()).not.toContain('Review link sent')
  })

  it('what is unknown leaves no label, dash or separator', () => {
    expect(header().replace(/<select.*<\/select>/, '').replace(/<nav.*?<\/nav>/, '').replace(/<[^>]*>/g, '|')).not.toMatch(/·|—|null|undefined|returns/)
  })

  it('a final phase has no select', () => {
    const html = header({ phase: 'cancelled', status: 'cancelled', next: [] })
    expect(html.replace(/<[^>]*>/g, '')).toContain('Phase: Cancelled')
    expect(html).not.toContain('<select')
  })

  it('Handed over: free on Paid; ticked, locked, with who and when, also on Completed; absent when nobody ticked it', () => {
    expect(header({ phase: 'paid' })).toMatch(/<input type="checkbox"(?![^>]*(disabled|checked))/)
    const done = header({ phase: 'completed', next: [], handedOver: { at: '2026-12-12T13:02:00Z', by: 'Krzychu' } })
    expect(done).toMatch(/<input type="checkbox"[^>]*disabled/)
    expect(done).toContain('Krzychu, 12 Dec, 14:02')
    expect(header({ phase: 'completed', next: [] })).not.toContain('Handed over')
  })

  const quiet = (silence: InquiryCard['standing']['silence'], over: Partial<InquiryCard> = {}) => header({ ...over, standing: { ...CARD.standing, silence } })
  it('silence counters (FA-A.25, FA-A.47): the client, our last message, the guide; each that there is, none without', () => {
    expect(quiet({ client: 20, ours: 3, guide: 1 })).toContain('<p>cisza klienta: 20 dni · nasza ostatnia wiadomość: 3 dni temu · cisza przewodnika: 1 dzień</p>')
    expect(quiet({ client: 4, ours: 1, guide: null }, { country: 'Norway' })).toContain('<p>NO · cisza klienta: 4 dni · nasza ostatnia wiadomość: 1 dzień temu</p>')
    expect(quiet({ client: 1, ours: 0, guide: null })).toContain('<p>cisza klienta: 1 dzień · nasza ostatnia wiadomość: dziś</p>')
    // The client wrote last, or we have not written.
    expect(quiet({ client: 0, ours: null, guide: null })).toContain('<p>cisza klienta: 0 dni</p>')
    expect(quiet({ client: null, ours: null, guide: 2 })).toContain('<p>cisza przewodnika: 2 dni</p>')
    for (const text of ['cisza', 'nasza ostatnia']) expect(header()).not.toContain(text)
  })

  it('a due follow-up (FA-A.47): which one, how long the client is silent, and our last message in the muted line', () => {
    const due = (ourDays: number | null, guide: number | null = null) => header({ standing: { ...CARD.standing, silence: { client: 12, ours: ourDays, guide }, due: { kind: 'client', step: 2, clientDays: 12, ourDays } } })
    const html = due(5)
    expect(html).toContain('<p class="font-semibold text-primary">Follow-up 2 of 3 · silent 12 days</p>')
    expect(html).toContain('<p>our last message 5 days ago</p>')
    for (const text of ['cisza', 'nasza ostatnia']) expect(html).not.toContain(text)
    expect(due(5, 3)).toContain('<p>our last message 5 days ago · cisza przewodnika: 3 dni</p>')
    // The client wrote last: one number says it.
    expect(due(null)).toContain('silent 12 days')
    expect(due(null)).not.toContain('our last message')
    expect(html).not.toContain('No follow-up')
  })

  it('Went silent (FA-A.47): its own label, not Lost; "No follow-up" only on the day of the last one', () => {
    const wentSilent = { since: '2026-12-01', from: 'qualifying', last: { state: 'planned' as const, on: '2026-12-17' } }
    const card = (due: InquiryCard['standing']['due']) => header({ phase: 'lost', status: 'lost', standing: { ...CARD.standing, wentSilent, due } })
    expect(card({ kind: 'last' })).toContain('since 1 Dec, from Collecting info · last follow-up due 17 Dec')
    expect(card({ kind: 'last' })).toContain('>No follow-up</button>')
    expect(card({ kind: 'last' })).toContain('<option value="lost" selected="">Went silent</option>')
    expect(card(null)).not.toContain('No follow-up')
  })

  it('Postponed: the return date and the mark', () => {
    const html = header({ phase: 'postponed', status: 'postponed', postponedUntil: '2027-03-01', clientWrote: true })
    expect(html).toContain('returns 1 Mar 2027')
    expect(html).toContain('client wrote')
  })
})

describe('the summary', () => {
  it('shows the parts that exist', () => {
    const html = renderToStaticMarkup(<Summary summary={{ headline: 'Czeka na cenę', agreed: ['2 dni', 'marzec'], missing: [], nextStep: null }} />)
    expect(html).toContain('Czeka na cenę')
    expect(html).toContain('2 dni; marzec')
    expect(html).not.toMatch(/Missing|Next step/)
  })
})

describe('the conversation', () => {
  it.each([['email', 'Email'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram']] as const)('%s has its icon', (channel, label) => {
    expect(thread(message({ channel }))).toContain(`aria-label="${label}"`)
  })
  it('a mail to a guide says which guide, by the first name', () => {
    expect(thread(message({ from: 'us-to-guide', guideName: ' Jon  Testson ' }))).toContain('To guide: Jon<')
  })

  it.each([['client', 'Client'], ['us', 'You'], ['us-to-guide', 'To guide'], ['guide', 'Guide']] as const)('from %s is signed "%s", with the Warsaw time', (from, author) => {
    const html = thread(message({ from }))
    expect(html).toContain(`>${author}</span>`)
    expect(html).toContain('12 Dec, 14:02')
  })
  it.each([['form', 'Inquiry form', 'lucide-file-text'], ['typed', 'First message', 'lucide-pencil']] as const)('the text of the inquiry (%s) is "%s", with its icon', (channel, label, icon) => {
    const html = thread(message({ channel }))
    expect(html).toContain(`>${label}</span>`)
    expect(html).toContain(`aria-label="${label}"`)
    expect(html).toContain(icon)
    expect(html).not.toContain('>Client</span>')
  })
  it('a long message is collapsed, except the last one; a short one never', () => {
    const long = 'word '.repeat(300)
    const html = thread(message({ id: '1', text: long }), message({ id: '2' }), message({ id: '3', text: 'line\n'.repeat(12) }), message({ id: '4', text: long }))
    expect([...html.matchAll(/data-message="(\d)"[\s\S]*?<\/li>/g)].map(([item]) => item.includes('Show more'))).toEqual([true, false, true, false])
  })
  it('text is plain text, never HTML', () => {
    expect(thread(message({ text: '<script>alert(1)</script><b>x</b>' }))).not.toMatch(/<script|<b>/)
  })
  it('files of a message (FA-A.35): name and size of each; none, no list', () => {
    const html = thread(message({ files: [{ path: 'a/b/Offer.pdf', name: 'Offer.pdf', size: 19_083_000 }, { path: 'a/c/cabin.jpg', name: 'cabin.jpg', size: 1_468_000 }] }))
    expect(html.replace(/<[^>]*>/g, '')).toContain('Offer.pdf · 18.2 MBcabin.jpg · 1.4 MB')
    expect(thread(message({}))).not.toContain('aria-label="Files"')
  })
  it('nothing at all: no empty box', () => { expect(thread()).toBe('') })
})

describe('the history', () => {
  const said = (e: CardEvent) => { const { what, details } = eventText(e, NOW); return [what, details, eventWho(e)] }
  it.each<[CardEvent, [string, string | null, string | null]]>([
    [event('status.changed', { fromStatus: 'qualifying', toStatus: 'postponed', payload: { postponed_until: '2027-03-01', reason: 'Asked' }, actorName: 'Krzychu' }), ['Phase: Collecting info → Postponed', 'returns 1 Mar 2027 · Asked', 'Krzychu']],
    [event('status.changed', { fromStatus: 'postponed', toStatus: 'offer_presented', payload: { reason: 'The return date the client asked for' }, actor: 'system' }), ['Phase: Postponed → Offer presented', 'The return date the client asked for', 'System']],
    [event('inquiry.return_date_changed', { payload: { from: '2027-03-01', to: '2027-04-01' }, actorName: 'Krzychu' }), ['Return date: 1 Mar 2027 → 1 Apr 2027', null, 'Krzychu']],
    [event('inquiry.lost', { payload: { lost_reason_code: 'price', note: 'Too much' } }), ['Lost: Price too high', 'Too much', null]],
    [event('payment.received', { payload: { amount_cents: 70_050, currency: 'EUR' }, actor: 'system' }), ['Deposit received', '700.50 EUR', 'System']],
    [event('agent.auto_send_decided', { payload: { sent: false, reasons: ['asks for a price', 'new client'] }, actor: 'agent' }), ['Bot did not send its reply', 'asks for a price · new client', 'AI']],
    [event('message.received', { actor: 'angler' }), ['Message received', null, 'Client']],
    [event('contacts.exchanged', { actorName: 'Krzychu' }), ['Handed over', null, 'Krzychu']],
    [event('offer.custom_set', { payload: { value: true }, actorName: 'Krzychu' }), ['Marked: has a custom offer', null, 'Krzychu']],
    [event('offer.custom_set', { payload: { value: false }, actorName: 'Krzychu' }), ['Unmarked: no custom offer', null, 'Krzychu']],
    [event('offer.file_added', { actorName: 'Krzychu' }), ['Client offer file added', null, 'Krzychu']],
    [event('offer.file_replaced', { actorName: 'Tymon' }), ['Client offer file replaced', null, 'Tymon']],
    [event('offer.file_removed', { actorName: 'Tymon' }), ['Client offer file removed', null, 'Tymon']],
    [event('guide.request_opened', { actor: 'guide' }), ['Guide request opened', null, 'Guide']],
  ])('%o', (e, want) => { expect(said(e)).toEqual(want) })

  it('an SMS sent by hand is told apart in the history (FA-A.46)', () => {
    expect(said(event('message.sent', { payload: { by_hand: true }, actorName: 'Krzychu' }))).toEqual(['Message sent by hand from a phone', null, 'Krzychu'])
    expect(said(event('message.sent', { actorName: 'Krzychu' }))).toEqual(['Message sent', null, 'Krzychu'])
  })

  describe('SMS from my phone in the composer (FA-A.46)', () => {
    const TEXT = 'Hi Jo & Sam?\r\n50% off #1 = "yes" + tak, żółć 🎣'
    it('the text arrives whole in the address, on an iPhone or a Mac and on Android', () => {
      for (const [android, start] of [[false, 'sms:+48601234567&body='], [true, 'sms:+48601234567?body=']] as const) {
        const address = smsAddress('+48601234567', TEXT, android)
        expect(address.startsWith(start)).toBe(true)
        expect(address.slice(start.length)).not.toMatch(/[&?#+\s"]/)
        expect(decodeURIComponent(address.slice(start.length))).toBe(TEXT.replace('\r\n', '\n'))
      }
    })
    const composer = (phone: PhoneSmsOption) => renderToStaticMarkup(<Composer inquiryId="a" sms={{ ok: false, text: 'SMS is not set up yet (no Twilio account).' }} phone={phone} hasEmail offer={null} afterTrip={null} followUps={{ steps: [], due: null }} />)
    it('offered whatever Twilio says; without a number not at all; without "+" off, with the reason', () => {
      expect(composer({ ok: true, number: '+48601234567' })).toMatch(/<input type="radio"(?![^>]*disabled)[^>]*\/> SMS from my phone/)
      expect(composer(phoneSmsOption(null))).not.toContain('SMS from my phone')
      const off = composer(phoneSmsOption('601 234 567'))
      expect(off).toMatch(/<input type="radio"[^>]*disabled[^>]*\/> SMS from my phone/)
      expect(off).toContain('needs a number saved with + and the country code')
    })
  })

  describe('guide requests (FA-A.27)', () => {
    const R = 'b2700000-0000-4000-8000-000000000001'
    const sent = event('guide.request_sent', { id: 's', payload: { request_id: R, guide_id: 'g', channel: 'app' }, guideName: 'Josh Smith', actorName: 'Krzychu' })
    const answered = (payload: Record<string, unknown>) =>
      event('guide.request_answered', { id: 'a', actor: 'guide', payload: { request_id: R, guide_id: 'g', ...payload }, guideName: 'Josh Smith', actorName: 'Josh Smith' })
    const ctx = (...events: CardEvent[]) => ({ dates: ['2027-02-10'], closedRequests: closedRequestsOf(events) })

    it('sent and not answered yet: "Request sent to Josh · waiting", by the person who sent it', () => {
      expect(eventText(sent, NOW, ctx(sent))).toEqual({ what: 'Request sent to Josh', details: 'waiting' })
      expect(eventWho(sent)).toBe('Krzychu')
    })

    it.each<[Record<string, unknown>, string]>([
      [{ answer: 'accepted', alt_dates: [] }, 'Josh: available 10 Feb'],
      [{ answer: 'declined', alt_dates: [] }, 'Josh: declined'],
      [{ answer: 'other_dates', alt_dates: ['2027-02-14', '2027-02-12'] }, 'Josh: suggests 12 Feb, 14 Feb'],
    ])('answered %o → "%s"; the request no longer waits', (payload, want) => {
      const answer = answered(payload)
      expect(eventText(answer, NOW, ctx(sent, answer)).what).toBe(want)
      expect(eventText(sent, NOW, ctx(sent, answer))).toEqual({ what: 'Request sent to Josh', details: null })
    })

    it('in the rendered history, and an unknown guide is "Guide"', () => {
      const html = renderToStaticMarkup(<History now={NOW} dates={['2027-02-10']} events={[sent, answered({ answer: 'accepted' })]} />)
      expect(html).toContain('Request sent to Josh')
      expect(html).toContain('Josh: available 10 Feb')
      expect(eventText({ ...answered({ answer: 'declined' }), guideName: null }, NOW).what).toBe('Guide: declined')
    })
  })

  it('shows every event, collapsed, and a text in it is never HTML', () => {
    const html = renderToStaticMarkup(<History now={NOW} events={[event('message.sent'), event('agent.auto_send_decided', { payload: { reasons: ['<img src=x>'] } }), event('some.new_type')]} />)
    expect(html.match(/data-event=/g)).toHaveLength(3)
    expect(html).not.toMatch(/<img/)
    expect(html).toContain('Some new type')
  })
})

it('history: the guide, the voucher and the amount of a paid client (FA-A.34)', () => {
  const said = (e: CardEvent) => { const { what, details } = eventText(e, NOW); return [what, details?.replaceAll('\u00a0', ' ') ?? null] }
  const amount = { amount_cents: 200000, currency: 'EUR' }
  expect([
    event('guide.assigned', { guideName: 'Kari Nordmann', payload: { previous_guide_id: null } }),
    event('guide.assigned', { guideName: 'Kari Nordmann', payload: { previous_guide_id: 'x' } }),
    event('trip.no_dates_allowed', { payload: { reason: 'voucher' } }),
    event('guide.amount_set', { payload: { ...amount, lines: [] } }),
    event('guide.amount_set', { payload: { ...amount, lines: [{ name: 'Guiding, 4 days', cents: 160000 }, { name: 'Boat', cents: 40000 }] } }),
  ].map(said)).toEqual([
    ['Guide assigned: Kari Nordmann', null],
    ['Guide changed: Kari Nordmann', null],
    ['No dates allowed: voucher', null],
    ['Guide amount set', 'EUR 2 000'],
    ['Guide amount set', 'EUR 2 000 (Guiding, 4 days EUR 1 600; Boat EUR 400)'],
  ])
})

it('history: the fields of the client offer (FA-A.36)', () => {
  const said = (e: CardEvent) => { const { what, details } = eventText(e, NOW); return [what, details] }
  expect([
    event('offer.read_started', { payload: { file_id: 'f' } }),
    event('offer.file_read', { payload: { state: 'done', fields_read: 9 } }),
    event('offer.file_read', { payload: { state: 'failed', fields_read: 0 } }),
    event('offer.file_read', { payload: { state: 'no_text', fields_read: 0 } }),
    event('offer.field_picked', { payload: { field: 'lodging' } }),
    event('offer.field_typed', { payload: { field: 'dates' } }),
    event('offer.field_ticked', { payload: { field: 'dates', value: true } }),
    event('offer.field_ticked', { payload: { field: 'dates', value: false } }),
    event('offer.published', { payload: { fields: ['dates', 'lodging'] } }),
    event('guide.offer_push_sent', { payload: { guide_id: 'g', sent: 1 }, guideName: 'Kari Example' }),
    event('guide.dates_push_sent', { payload: { guide_id: 'g', sent: 1 }, guideName: 'Kari Example' }),
  ].map(said)).toEqual([
    ['Reading the client offer file', null],
    ['Client offer file read', '9 of 11 fields'],
    ['Client offer file could not be read', null],
    ['Client offer file has no text to read', null],
    ['Client offer: option picked', 'House'],
    ['Client offer: field typed', 'Dates'],
    ['Client offer: field confirmed', 'Dates'],
    ['Client offer: field no longer confirmed', 'Dates'],
    ['Client offer confirmed for the guide', 'Dates · House'],
    ['Guide notified about the offer', null],
    ['Guide notified about the new dates', null],
  ])
})

describe('the client offer (FA-A.35)', () => {
  const file = (name: string) => ({ id: name, name, size: 1000, by: 'Krzysztof', at: '2026-12-23T13:10:00Z' })
  const section = (offer: ClientOffer, reading: OfferReadingView | null = null, notice: NoticeView = { reason: 'Confirm the offer first', link: null, last: null }) =>
    renderToStaticMarkup(<ClientOfferSection inquiryId="a" offer={offer} reading={reading} notice={reading == null ? null : notice} now={NOW} />)
  const text = (html: string) => html.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|')

  it('off: only the checkbox, also when there are files', () => {
    const html = section({ on: false, current: file('Offer.pdf'), previous: [file('Old.pdf')] })
    expect(text(html)).toBe('|Client offer|This client has a custom offer|')
    expect(html).not.toContain('checked')
  })
  it('on without a file', () => {
    expect(text(section({ on: true, current: null, previous: [] }))).toBe('|Client offer|This client has a custom offer|No file yet|Upload PDF or Word|')
  })
  it('on with a file and a previous one: who and when at each', () => {
    const said = text(section({ on: true, current: file('Offer.pdf'), previous: [file('Old.pdf')] }))
    expect(said).toContain('|Offer.pdf| · Krzysztof · 23 Dec, 14:10|Replace|Remove|')
    expect(said).toContain('|Previous files (1)|Old.pdf| · Krzysztof · 23 Dec, 14:10|')
  })
  describe('the fields read from the file (FA-A.36)', () => {
    const option = (value: string) => ({ value, passages: [{ quote: value, page: 1 }] })
    const reading = (change: Partial<OfferReadingView>, fields: Partial<Record<OfferFieldName, Partial<OfferFieldView>>> = {}): OfferReadingView => ({
      state: 'done', rev: 3, published: null, confirmed: null, ...change,
      fields: OFFER_FIELDS.map(field => ({ field, rev: 1, value: null, options: [], picked: null, typed: null, ticked: false, changed: false, ...fields[field] })),
    })
    const shown = (change: Partial<OfferReadingView>, fields?: Parameters<typeof reading>[1]) =>
      section({ on: true, current: file('Offer.pdf'), previous: [] }, reading(change, fields))
    const confirmButton = (html: string) => /<button[^>]*>Confirm</.exec(html)?.[0] ?? null

    it('a value, a choice and a field that is not in the file, with the count of ticks', () => {
      const html = shown({}, {
        dates: { value: '2027-05-06/2027-05-09', ticked: true }, lodging: { options: [option('Farm'), option('Lodge')] },
        area: { value: '<b>North</b>', typed: { by: 'Krzysztof' } },
      })
      const said = text(html)
      expect(said).toContain('|Read from the file|1 of 11 confirmed|')
      expect(said).toContain('|Dates|6–9 May 2027|')
      expect(said).toContain('|House|2 options in the file|Pick one|')
      expect(said).toContain('|Pick-up|not in the file|Fill in|')
      expect(said).toContain('typed by Krzysztof')
      expect(html).toContain('&lt;b&gt;North')
      expect(html.match(/type="checkbox"/g)).toHaveLength(3) // the marker and the two fields with a value
      expect(confirmButton(html)).not.toMatch(/disabled=""/)
    })
    it('"Confirm" is off with no tick, and when the guide has exactly this', () => {
      expect(confirmButton(shown({}, { area: { value: 'North' } }))).toMatch(/disabled=""/)
      const same = { published: { at: '2026-12-23T13:10:00Z', thisFile: true } }
      expect(confirmButton(shown(same, { area: { value: 'North', ticked: true } }))).toMatch(/disabled=""/)
      const changed = shown(same, { area: { value: 'South', ticked: true, changed: true } })
      expect(confirmButton(changed)).not.toMatch(/disabled=""/)
      expect(text(changed)).toContain('Changed since the guide’s version')
    })
    it('what the card warns about', () => {
      const said = text(shown({ confirmed: { start: '2027-05-06', end: '2027-05-09' }, published: { at: '2026-12-23T13:10:00Z', thisFile: false } }, {
        dates: { value: '2027-05-07/2027-05-10' }, included: { value: 'A flight worth €200' },
      }))
      expect(said).toContain('New file, not confirmed. The guide still sees the version from 23 Dec.')
      expect(said).toContain('Differs from the confirmed dates (6–9 May)')
      expect(said).toContain('This text mentions a price. The guide will see it.')
    })
    it('being read, failed, and without text', () => {
      const waiting = text(shown({ state: 'reading' }))
      expect(waiting).toContain('Reading the file…')
      expect(waiting).not.toMatch(/confirmed|Confirm|Fill in/)
      const failed = text(shown({ state: 'failed' }))
      expect(failed).toContain('|Couldn’t read the file. Fill in the fields or try again.|Try again|')
      expect(failed).toContain('|Dates|Fill in|')
      expect(failed).not.toContain('not in the file')
      const scan = text(shown({ state: 'no_text' }))
      expect(scan).toContain('This file has no text we can read. Fill in the fields or upload a version with text.')
      expect(scan).not.toContain('Try again')
    })

    describe('"Notify guide" (FA-M.24)', () => {
      const LINK = 'https://www.fjordanglers.com/dashboard/clients/a'
      const published = { at: '2026-12-23T13:10:00Z', thisFile: false }
      const row = (notice: NoticeView, change: Partial<OfferReadingView> = { published }) =>
        section({ on: true, current: file('Offer.pdf'), previous: [] }, reading(change, { area: { value: 'North', ticked: true } }), notice)
      const notifyButton = (html: string) => /<button[^>]*>Notify guide</.exec(html)?.[0] ?? null

      it('works: next to "Confirm", with the link and who was last to notify', () => {
        const html = row({ reason: null, link: LINK, last: { at: '2026-12-23T14:02:00Z', by: 'Krzysztof' } })
        expect(text(html)).toContain('|Confirm|Notify guide|Copy link|Last notified 23 Dec, 15:02 by Krzysztof|')
        expect(notifyButton(html)).not.toMatch(/disabled=""/)
      })
      it.each([
        ['offer_not_confirmed', 'Confirm the offer first', null], ['client_not_visible', 'The guide can&#x27;t see this client yet', null],
        ['no_account', 'Kari has no account', null], ['notifications_off', 'Kari has notifications off', LINK],
      ] as const)('%s: inactive, the reason beside it; the link only with notifications off', (blocked, reason, link) => {
        const html = row({ reason: blockText(blocked, 'Kari'), link, last: null })
        expect(notifyButton(html)).toMatch(/disabled=""/)
        expect(text(html)).toContain(`|Confirm|Notify guide|${reason}|${link == null ? '' : 'Copy link|'}`)
        expect(text(html).includes('Copy link')).toBe(link != null)
        expect(html).not.toContain('Last notified')
      })
      it('while a new file is being read it is there without "Confirm"; while the first one is, not at all', () => {
        const works: NoticeView = { reason: null, link: LINK, last: null }
        const again = row(works, { state: 'reading', published })
        expect([confirmButton(again), notifyButton(again) != null]).toEqual([null, true])
        expect(notifyButton(row(works, { state: 'reading' }))).toBeNull()
      })
    })
  })

  it('what the draft will be (FA-A.47): the follow-up that is due, another one, or an ordinary reply', () => {
    const reply = (followUps: InquiryCard['standing']) => renderToStaticMarkup(<Composer inquiryId="a" sms={{ ok: true }} phone={{ ok: true, number: '+14155552671' }} hasEmail offer={null} afterTrip={null} followUps={followUps} />)
    const chosen = (html: string) => /<option[^>]*selected[^>]*>([^<]*)/.exec(html)?.[1]
    const steps = [1, 2, 3] as const
    const due = reply({ ...CARD.standing, steps, due: { kind: 'client', step: 2, clientDays: 12, ourDays: 6 } })
    expect(chosen(due)).toBe('Follow-up 2 of 3')
    for (const text of ['Follow-up 1 of 3', 'Follow-up 3 of 3', 'Ordinary reply']) expect(due).toContain(text)
    // Not due yet: an ordinary reply, until a person picks one. A client who went silent has only the last one.
    expect(chosen(reply({ ...CARD.standing, steps }))).toBe('Ordinary reply')
    expect(chosen(reply({ ...CARD.standing, steps: ['last'] }))).toBe('Last follow-up')
    expect(reply(CARD.standing)).not.toContain('Ordinary reply')
  })

  it('"Attach offer" is in the reply only when there is an offer to attach; "Attach file" always', () => {
    const reply = (offer: ReturnType<typeof file> | null) => renderToStaticMarkup(<Composer inquiryId="a" sms={{ ok: true }} phone={{ ok: true, number: '+14155552671' }} hasEmail offer={offer} afterTrip={null} followUps={{ steps: [], due: null }} />)
    expect(reply(null)).not.toContain('Attach offer')
    expect(reply(null)).toContain('Attach file')
    expect(reply(file('Offer.pdf'))).toContain('Attach offer')
  })
})
