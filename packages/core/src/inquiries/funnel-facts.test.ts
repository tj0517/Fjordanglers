import { describe, expect, it } from 'vitest'
import { tripLengthFromDays, valueFromOffers } from './funnel-facts'

const offer = (status: string, ...options: [cents: number, currency?: string, accepted?: boolean][]) => ({
  status,
  offer_options: options.map(([price_cents, currency = 'EUR', is_accepted = false]) => ({ price_cents, currency, is_accepted })),
})

describe('the value of a trip from its offers', () => {
  it.each([
    ['the accepted option wins over the others', [offer('accepted', [100], [200, 'EUR', true])], { cents: 200, currency: 'EUR' }],
    ['one price shown to the client', [offer('presented', [100]), offer('draft', [900])], { cents: 100, currency: 'EUR' }],
    ['two different prices, none accepted: unknown', [offer('presented', [100], [200])], null],
    ['the same amount in two currencies: unknown', [offer('presented', [100], [100, 'USD'])], null],
    ['only a draft', [offer('draft', [300, 'nok'])], { cents: 300, currency: 'NOK' }],
    ['a withdrawn offer does not count', [offer('superseded', [100, 'EUR', true])], null],
    ['no offer', [], null],
  ])('%s', (_name, offers, want) => expect(valueFromOffers(offers)).toEqual(want))
})

it('days fall into the buckets of the form', () => {
  expect([1, 2, 3, 4, 7, 8].map(tripLengthFromDays)).toEqual(['1', '2-3', '2-3', '4-7', '4-7', '7+'])
})
