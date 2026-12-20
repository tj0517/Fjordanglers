import { describe, expect, it } from 'vitest'
import { entriesClash, parsePrice, priceToText, readPriceForm, type PriceForm } from './price-form'

describe('parsePrice', () => {
  it.each([
    ['1100', 110_000], ['1 100', 110_000], ['1\u00a0100.50', 110_050], ['1100,5', 110_050], ['0.01', 1], [' 670 ', 67_000],
    ['1 234 567.89', 123_456_789], ['19.99', 1_999], ['1.10', 110],
  ])('%s → %i', (text, cents) => expect(parsePrice(text)).toBe(cents))

  it.each(['', '0', '-5', '1,100', '1.100', '1100.505', '11 00', '1e3', 'NZ$100', '1100.', '.5', '12345678901'])(
    'refuses %j instead of guessing', text => expect(parsePrice(text)).toBeNull(),
  )

  it('priceToText is read back as the same amount', () => {
    for (const cents of [1, 10, 110, 1_999, 110_000, 110_050]) expect(parsePrice(priceToText(cents))).toBe(cents)
  })
})

describe('readPriceForm', () => {
  const FORM: PriceForm = {
    name: ' Full day ', areaId: '', currency: 'nzd', validFrom: '2026-09-01', validTo: '',
    prices: [{ anglers: '2', price: '1 100' }, { anglers: '3', price: '1200.50' }, { anglers: '', price: '' }],
  }

  it('reads the entry and leaves out an empty row', () => {
    expect(readPriceForm(FORM)).toEqual({ ok: true, entry: {
      name: 'Full day', areaId: null, currency: 'NZD', days: 1, validFrom: '2026-09-01', validTo: null,
      prices: [{ anglers: 2, priceCents: 110_000 }, { anglers: 3, priceCents: 120_050 }],
    } })
  })

  it('reads the days an entry covers; empty is a day price', () => {
    expect(readPriceForm({ ...FORM, days: ' 3 ' })).toMatchObject({ ok: true, entry: { days: 3 } })
    expect(readPriceForm({ ...FORM, days: '' })).toMatchObject({ ok: true, entry: { days: 1 } })
  })

  it('carries the chosen area', () => {
    expect(readPriceForm({ ...FORM, areaId: 'x' })).toMatchObject({ ok: true, entry: { areaId: 'x' } })
  })

  it.each<[string, Partial<PriceForm>, string]>([
    ['no name', { name: ' ' }, 'name'],
    ['zero days', { days: '0' }, 'Days'],
    ['more than 60 days', { days: '61' }, 'Days'],
    ['days that are not a number', { days: '2.5' }, 'Days'],
    ['an unknown currency', { currency: 'NZB' }, 'currency'],
    ['an end before the start', { validTo: '2026-08-31' }, 'ends before'],
    ['no price', { prices: [{ anglers: '', price: '' }] }, 'at least one'],
    ['a price without anglers', { prices: [{ anglers: '', price: '5' }] }, 'anglers'],
    ['a price that is unclear', { prices: [{ anglers: '2', price: '1,100' }] }, 'Price for 2'],
    ['the same number twice', { prices: [{ anglers: '2', price: '1' }, { anglers: '2', price: '2' }] }, 'two prices'],
  ])('refuses %s', (_name, wrong, message) => {
    expect(readPriceForm({ ...FORM, ...wrong })).toMatchObject({ ok: false, message: expect.stringContaining(message) })
  })
})

it('entriesClash follows the rule: name, area and at least one shared day', () => {
  const entry = { name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: '2026-08-31', prices: [] }
  expect(entriesClash(entry, { ...entry, name: ' FULL DAY' })).toBe(true)
  expect(entriesClash(entry, { ...entry, validFrom: '2026-08-31', validTo: null })).toBe(true)
  expect(entriesClash(entry, { ...entry, validFrom: '2026-09-01', validTo: null })).toBe(false)
  expect(entriesClash(entry, { ...entry, name: 'Half day' })).toBe(false)
  expect(entriesClash(entry, { ...entry, areaId: 'x' })).toBe(false)
})
