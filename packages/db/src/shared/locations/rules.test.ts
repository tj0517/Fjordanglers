/** FA-A.17 — the pure rules of locations: which text is about which location, and what a client pays there. */
import { describe, expect, it } from 'vitest'
import { LOCATION_FIELD_KEYS } from './fields'
import { isAboutLocation, namesLocation, readLocationName, spellingsOf, type LocationName } from './naming'
import { clientPriceLines, type PricedEntry } from './price-lines'

const taupo: LocationName = { name: 'Taupō', country: 'New Zealand' }
const nz: LocationName = { name: 'New Zealand', country: null }
const south: LocationName = { name: 'South Iceland', country: 'Iceland' }
const known: LocationName[] = [taupo, nz, south, { name: 'Lumsden', country: 'New Zealand' }, { name: 'Lake Taupō North', country: 'New Zealand' }]

it('a location has 16 fields', () => { expect(LOCATION_FIELD_KEYS).toHaveLength(16) })

describe('a passage is about one location', () => {
  it.each<[string, LocationName]>([
    ['Taupo opens 1 October', taupo],
    ['in TAUPŌ, New Zealand we wade', taupo],
    ['the licence for New Zealand costs 80', nz],
    ['the NZ licence costs 80', nz],
    ['South Iceland is best in May', south],
  ])('%s', (passage, location) => { expect(isAboutLocation(passage, location, known)).toBe(true) })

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
  ])('RED, no: %s', (_name, passage, location) => { expect(isAboutLocation(passage, location, known)).toBe(false) })

  it('a name that stands under two countries needs its country beside it', () => {
    const lake = { name: 'Big Lake', country: 'Norway' }
    const both = [lake, { name: 'Big Lake', country: 'Sweden' }]
    expect(isAboutLocation('Big Lake opens in June', lake, both)).toBe(false)
    expect(isAboutLocation('Big Lake in Norway opens in June', lake, both)).toBe(true)
    expect(isAboutLocation('Big Lake in Sweden opens in June', lake, both)).toBe(false)
  })

  it('which messages are worth reading, and what to search them for', () => {
    expect(namesLocation('Taupo and Lumsden are both open', taupo)).toBe(true)
    expect(namesLocation('South Iceland only', { name: 'Iceland', country: null })).toBe(true)
    expect(namesLocation('we open 1 November', taupo)).toBe(false)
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
