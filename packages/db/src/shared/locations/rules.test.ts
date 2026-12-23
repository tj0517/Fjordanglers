/** FA-A.17 — the pure rules of locations: which text is about which location, and what a client pays there. */
import { describe, expect, it } from 'vitest'
import { LOCATION_FIELD_KEYS } from './fields'
import { isAboutLocation, namesFor, readLocationName, spellingsOf, standsTwice, type LocationName } from './naming'
import { clientPriceLines, type PricedEntry } from './price-lines'

const taupo: LocationName = { name: 'Taupō', country: 'New Zealand' }
const nz: LocationName = { name: 'New Zealand', country: null }
const south: LocationName = { name: 'South Iceland', country: 'Iceland' }
const known: LocationName[] = [taupo, nz, south, { name: 'Lumsden', country: 'New Zealand' }, { name: 'Lake Taupō North', country: 'New Zealand' }]

/** Is the passage about the location, after a conversation that said `soFar`? The passage's own message is a part of it. */
const about = (passage: string, location: LocationName, soFar = '', all = known) => {
  const read = namesFor(location, all)
  return isAboutLocation(read(passage), read(`${soFar} ${passage}`), standsTwice(location, all))
}

it('a location has 16 fields', () => { expect(LOCATION_FIELD_KEYS).toHaveLength(16) })

describe('a passage is about one location', () => {
  it.each<[string, LocationName]>([
    ['Taupo opens 1 October', taupo],
    ['in TAUPŌ, New Zealand we wade', taupo],
    ['the licence for New Zealand costs 80', nz],
    ['the NZ licence costs 80', nz],
    ['South Iceland is best in May', south],
  ])('%s', (passage, location) => { expect(about(passage, location)).toBe(true) })

  it.each<[string, string, LocationName]>([
    ['another place', 'Lumsden opens 1 November', taupo],
    ['no place at all', 'we open 1 November', taupo],
    ['two places at once', 'Taupō and Lumsden open 1 November', taupo],
    ['a longer name that holds it', 'Lake Taupō North opens 1 November', taupo],
    ['a part of a word', 'the Taupokai river opens late', taupo],
    ['another country', 'Taupō is not like Iceland', taupo],
    ['a place of the country, for the country', 'Taupō in New Zealand opens 1 October', nz],
    ['the longer name, for the country in it', 'South Iceland is best in May', { name: 'Iceland', country: null }],
    ['a currency, for the country', 'a licence is NZ$80, or 80 NZ dollars', nz],
  ])('RED, no: %s', (_name, passage, location) => { expect(about(passage, location)).toBe(false) })

  it.each<[string, string, string, LocationName]>([
    ['named earlier', 'Taupō is great.', 'Season opens 1 October', taupo],
    ['named earlier beside its own country', 'How is Taupo in New Zealand?', 'we open 1 October', taupo],
    ['a country', 'What about NZ?', 'the licence costs 80', nz],
  ])('the conversation says which one: %s', (_name, soFar, passage, location) => { expect(about(passage, location, soFar)).toBe(true) })

  it.each<[string, string, string, LocationName]>([
    ['only the country was named, for the place', 'How is New Zealand?', 'we open 1 October', taupo],
    ['a place was named, for its country', 'Taupō in New Zealand is great.', 'we open 1 October', nz],
    ['another place was named too', 'Taupō and Lumsden are great.', 'we open 1 October', taupo],
    ['another country was named too', 'Taupō is not like Norway.', 'we open 1 October', taupo],
    ['the passage names another place', 'Taupō is great.', 'Lumsden opens 1 November', taupo],
    ['the passage is about the whole country', 'Taupō is great.', 'the licence for New Zealand costs 80', taupo],
  ])('RED, the conversation does not: %s', (_name, soFar, passage, location) => { expect(about(passage, location, soFar)).toBe(false) })

  it('a name that stands under two countries needs its country, in the passage or in the conversation so far', () => {
    const lake = { name: 'Big Lake', country: 'Norway' }
    const both = [lake, { name: 'Big Lake', country: 'Sweden' }]
    const inNorway = (passage: string, soFar = '') => about(passage, lake, soFar, both)
    expect(inNorway('Big Lake opens in June')).toBe(false)
    expect(inNorway('Big Lake in Norway opens in June')).toBe(true)
    expect(inNorway('Big Lake in Sweden opens in June')).toBe(false)
    expect(inNorway('Big Lake opens in June', 'We guide in Norway.')).toBe(true)
    expect(inNorway('it opens in June', 'Big Lake in Norway is great.')).toBe(true)
    expect(inNorway('it opens in June', 'Big Lake is great.')).toBe(false)
    expect(inNorway('Big Lake opens in June', 'We guide in Norway and Sweden.')).toBe(false)
  })

  it('what to search the messages for', () => {
    expect(spellingsOf(taupo)).toEqual(expect.arrayContaining(['Taupō', 'taupo']))
    expect(spellingsOf(nz)).toContain('nz')
  })

  it('a typed name is tidied; an empty or an endless one is refused', () => {
    expect(readLocationName('  Lake   Taupō ')).toEqual({ ok: true, value: 'Lake Taupō' })
    expect(readLocationName(' ').ok).toBe(false)
    expect(readLocationName('x'.repeat(101)).ok).toBe(false)
  })
})

describe('the client price', () => {
  const TODAY = '2026-12-23'
  const entry = (over: Partial<PricedEntry> = {}): PricedEntry => ({
    name: 'Full day', area: null, currency: 'NZD', days: 1, state: 'confirmed', validTo: null, prices: [{ anglers: 2, priceCents: 110_000 }], ...over,
  })

  it('1,100 NZD for 2 anglers → 1,320 NZD', () => {
    expect(clientPriceLines([entry()], TODAY)).toEqual([
      { name: 'Full day', area: null, currency: 'NZD', days: 1, anglers: 2, fromCents: 132_000, toCents: 132_000 },
    ])
  })

  it('two guides give a range, whatever the case of the name', () => {
    const lines = clientPriceLines([entry(), entry({ name: 'full day ', prices: [{ anglers: 2, priceCents: 130_000 }] })], TODAY)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ fromCents: 132_000, toCents: 156_000 })
  })

  it.each<[string, Partial<PricedEntry>]>([
    ['two currencies', { currency: 'EUR' }],
    ['a full and a half day', { name: 'Half day' }],
    ['different group sizes', { prices: [{ anglers: 1, priceCents: 90_000 }] }],
    ['different trip lengths', { days: 3 }],
    ['an area and everywhere', { area: 'Lake Taupō' }],
  ])('RED: %s never share a range', (_name, over) => {
    const lines = clientPriceLines([entry(), entry(over)], TODAY)
    expect(lines).toHaveLength(2)
    for (const line of lines) expect(line.fromCents).toBe(line.toCents)
  })

  it('RED: proposed and expired entries are left out; one valid until today is not', () => {
    expect(clientPriceLines([entry({ state: 'proposed' }), entry({ validTo: '2026-12-22' })], TODAY)).toEqual([])
    expect(clientPriceLines([entry({ validTo: TODAY })], TODAY)).toHaveLength(1)
  })
})
