/**
 * The daily money job (FA-A.40): missing exchange rates, fees Stripe had not settled when the payment
 * came in, fees of payouts, Stripe refunds that did not fit the deposit when they were reported. SERVER-ONLY. One part failing does not stop the others; the next run makes
 * up for all of them.
 */
import type Stripe from 'stripe'
import type { DbClient } from '@fa/db/db-client'
import { fillDailyRates, type FetchRates } from './rates'
import { retryRefusals } from './refunds'
import { payoutFees, savePayoutFees, stripeDeposits, syncStripePayment } from './stripe-sync'

/** How far back a run looks for payouts: long enough to make up for a few weeks without runs. */
const PAYOUT_DAYS = 45

export interface DailyMoneyResult { rates: number; paymentFees: number; payoutFees: number; refunds: number; failed: number }

export async function runDailyMoney(db: DbClient, stripe: Stripe, fetchRates: FetchRates): Promise<DailyMoneyResult> {
  const result: DailyMoneyResult = { rates: 0, paymentFees: 0, payoutFees: 0, refunds: 0, failed: 0 }
  const part = async (name: string, run: () => Promise<void>) => {
    try {
      await run()
    } catch (err) {
      result.failed++
      console.error(`[daily-money] ${name}:`, err instanceof Error ? err.message : 'unknown error')
    }
  }
  await part('payment fees', async () => {
    for (const { inquiryId, sessionId } of await stripeDeposits(db, { onlyWithoutFee: true })) {
      await part('payment fee', async () => {
        const { fee } = await syncStripePayment(db, stripe, inquiryId, sessionId, 'cron')
        if (fee === 'saved') result.paymentFees++
      })
    }
  })
  await part('payout fees', async () => {
    result.payoutFees = await savePayoutFees(db, await payoutFees(stripe, new Date(Date.now() - PAYOUT_DAYS * 86_400_000)))
  })
  await part('refused refunds', async () => { result.refunds = await retryRefusals(db, null, 'cron') })
  // Last: a fee saved just now may need a rate.
  await part('exchange rates', async () => { result.rates = await fillDailyRates(db, fetchRates) })
  return result
}
