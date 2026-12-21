/** The local stand-ins for Stripe and the AI (FA-A.26): what they answer, and that nothing else pretends to work. */
import { describe, expect, it, vi } from 'vitest'
import { fakeAsk, fakeStripe } from './provider-fake'

describe('fakeStripe', () => {
  it('creates a deposit link locally and switches it off', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const stripe = fakeStripe()
    const product = await stripe.products.create({ name: 'Deposit' })
    const price = await stripe.prices.create({ currency: 'nzd', unit_amount: 33_000, product: product.id })
    const link = await stripe.paymentLinks.create({ line_items: [{ price: price.id, quantity: 1 }] })
    expect(link.url).toMatch(/^https:\/\/buy\.stripe\.test\/plink_fake[0-9a-f]{12}$/)
    await expect(stripe.paymentLinks.update(link.id, { active: false })).resolves.toEqual({})
  })

  it('RED: any other call throws instead of pretending', () => {
    const stripe = fakeStripe()
    expect(() => stripe.refunds.create({ payment_intent: 'pi_1' })).toThrow('stripe.refunds.create is not faked')
    expect(() => stripe.paymentLinks.retrieve('plink_1')).toThrow('stripe.paymentLinks.retrieve is not faked')
  })
})

it('the AI read returns no facts', async () => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  expect(await fakeAsk('system', 'user')).toEqual({ guide: null, item: null, anglers: null, days: null, date_from: null, date_to: null })
})
