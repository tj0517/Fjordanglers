/** FA-M.23 — the pure part of the Clients tab: groups, order, the "past" boundary, texts, contact links. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { warsawToday } from '@fa/core/inquiries/dates'
import type { GuideClient } from '@fa/core/inquiries/guide-clients'
import { cardSummaryText, contactLinks, groupClients, rowDatesText, rowDetailsText } from '../clients'

const client = (name: string, start: string | null, end: string | null, rest: Partial<GuideClient> = {}): GuideClient => ({
  inquiryId: `id-${name}`, name, email: 'a@seed.test', phone: null, anglers: 4, country: 'Iceland',
  start, end, voucher: start == null, amountCents: 200000, currency: 'EUR', lines: [], ...rest,
})
const names = (list: GuideClient[]) => list.map(c => c.name)

afterEach(() => { vi.useRealTimers() })

describe('groupClients', () => {
  it('upcoming: nearest first; past: newest first; dates not set: by name', () => {
    const groups = groupClients([
      client('Late', '2027-06-20', '2027-06-20'), client('Zoe', null, null), client('Older', '2026-05-01', '2026-05-03'),
      client('Soon', '2027-05-06', '2027-05-09'), client('adam', null, null), client('Newer', '2026-09-01', '2026-09-03'),
      client('Middle', '2027-05-20', '2027-05-21'), client('Milo', null, null),
    ], '2027-01-01')
    expect(names(groups.upcoming)).toEqual(['Soon', 'Middle', 'Late'])
    expect(names(groups.undated)).toEqual(['adam', 'Milo', 'Zoe'])
    expect(names(groups.past)).toEqual(['Newer', 'Older'])
  })

  it('last day today → upcoming; last day yesterday → past; a trip in progress stays', () => {
    const groups = groupClients([
      client('Ends today', '2027-05-06', '2027-05-09'), client('Ended yesterday', '2027-05-05', '2027-05-08'),
      client('In progress', '2027-05-08', '2027-05-12'),
    ], '2027-05-09')
    expect(names(groups.upcoming)).toEqual(['Ends today', 'In progress'])
    expect(names(groups.past)).toEqual(['Ended yesterday'])
  })

  it('RED: the day turns at midnight in Warsaw, not in UTC', () => {
    const trip = [client('Trip', '2027-05-06', '2027-05-09')]
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-05-09T21:59:00Z')) // 23:59 in Warsaw
    expect(names(groupClients(trip, warsawToday()).upcoming)).toEqual(['Trip'])
    vi.setSystemTime(new Date('2027-05-09T22:01:00Z')) // 00:01 on 10 May in Warsaw, still 9 May in UTC
    expect(names(groupClients(trip, warsawToday()).past)).toEqual(['Trip'])
  })
})

describe('texts', () => {
  it('one angler, many, unknown; an unknown part leaves no separator', () => {
    const at = (rest: Partial<GuideClient>) => client('X', '2027-05-06', '2027-05-09', rest)
    expect(rowDetailsText(at({}), false)).toBe('4 anglers · Iceland')
    expect(rowDetailsText(at({ anglers: 1 }), false)).toBe('1 angler · Iceland')
    expect(rowDetailsText(at({ anglers: null }), false)).toBe('Iceland')
    expect(rowDetailsText(at({ country: null }), false)).toBe('4 anglers')
    expect(rowDetailsText(at({ country: null, anglers: null }), false)).toBe('')
    expect(rowDetailsText(at({}), true)).toBe('4 anglers · Iceland · Offer')
    expect(rowDetailsText(at({ country: null, anglers: null }), true)).toBe('Offer')
    expect(cardSummaryText(at({}))).toBe('6–9 May 2027 · 4 anglers')
    expect(cardSummaryText(at({ anglers: null }))).toBe('6–9 May 2027')
  })

  it('a voucher: "Voucher" on the list; on the card with the anglers when they are known (tj 2026-12-23)', () => {
    expect(rowDatesText(client('V', null, null))).toBe('Voucher')
    expect(cardSummaryText(client('V', null, null, { anglers: 2 }))).toBe('Dates not set · Voucher · 2 anglers')
    expect(cardSummaryText(client('V', null, null, { anglers: null }))).toBe('Dates not set · Voucher')
  })
})

describe('contactLinks', () => {
  const links = (phone: string | null, email: string | null = 'a@seed.test') => contactLinks({ phone, email })

  it.each([
    ['+354 555 0199',        'tel:+3545550199',   'https://wa.me/3545550199'],
    ['00354 555 0199',       'tel:+3545550199',   'https://wa.me/3545550199'],
    ['+44 (0)20 7946 0018',  'tel:+442079460018', 'https://wa.me/442079460018'],
    // No country code: both links all the same (tj 2026-12-23).
    ['555-0199 22',          'tel:555019922',     'https://wa.me/555019922'],
  ])('%s', (phone, call, whatsapp) => {
    expect(links(phone)).toEqual({ call, whatsapp, email: 'mailto:a@seed.test' })
  })

  it('no phone → no Call, no WhatsApp; no email → no Email', () => {
    expect(links(null)).toEqual({ call: null, whatsapp: null, email: 'mailto:a@seed.test' })
    expect(links('+354 555 0199', '')).toEqual({ call: 'tel:+3545550199', whatsapp: 'https://wa.me/3545550199', email: null })
    expect(links(null, null)).toEqual({ call: null, whatsapp: null, email: null })
  })

  it('RED: what a client typed cannot add anything to a link', () => {
    expect(links('javascript:alert(1)')).toMatchObject({ call: null, whatsapp: null })
    expect(links('+354 555 0199?text=hi&x=<b>')).toMatchObject({ call: 'tel:+3545550199', whatsapp: 'https://wa.me/3545550199' })
    expect(links(null, 'a@seed.test?bcc=x&body=y').email).toBe('mailto:a@seed.test%3Fbcc%3Dx%26body%3Dy')
    expect(links(null, 'a+b@seed.test').email).toBe('mailto:a%2Bb@seed.test')
    expect(links(null, 'a@b@c.test').email).toBeNull()
    expect(links(null, 'not an address').email).toBeNull()
  })
})
