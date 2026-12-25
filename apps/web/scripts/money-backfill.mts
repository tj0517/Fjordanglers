/**
 * FA-A.40 — money from before the new panel: Stripe's fees and refunds of deposits already paid, fees of
 * payouts, exchange rates, the months of the fixed fees.
 *
 *   npx tsx --env-file=<file with the variables> scripts/money-backfill.mts                 preview, writes nothing
 *   npx tsx --env-file=<file with the variables> scripts/money-backfill.mts --write         saves it
 *
 *   --months "<name of the fee>=2026-01..2026-06"   other months than proposed; "..": still on. Repeatable.
 *   The name as the preview prints it: two fees with one name are "<name> (on)" and "<name> (off)".
 *
 * Reads Stripe, never writes there. Prints counts, sums and names of fixed fees; no names, e-mails or
 * ids of clients, no keys. A second run with --write changes nothing.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and STRIPE_SECRET_KEY.
 */
import { applyBackfill, planBackfill, type FeeMonths } from '@fa/core/money/backfill'
import { fetchEurRatesBetween } from '@fa/core/eur-rate'
import { createStripeClient } from '@fa/core/stripe/client'
import { createServiceClient } from '@fa/db/server'

const fail = (message: string): never => { console.error(message); process.exit(1) }
const needed = (name: string): string => process.env[name] || fail(`${name} is not set.`)

const args = process.argv.slice(2)
const write = args.includes('--write')
const chosen = new Map<string, { firstMonth: string; lastMonth: string | null }>()
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--write') continue
  if (args[i] !== '--months') fail(`Unknown option: ${args[i]}`)
  const match = /^(.+)=(20\d{2}-(?:0[1-9]|1[0-2]))\.\.(20\d{2}-(?:0[1-9]|1[0-2]))?$/.exec(args[++i] ?? '')
  if (match == null) fail('--months needs "<name>=2026-01..2026-06", or "<name>=2026-01.." for a fee that is still on.')
  chosen.set(match![1], { firstMonth: match![2], lastMonth: match![3] ?? null })
}

const host = new URL(needed('NEXT_PUBLIC_SUPABASE_URL')).hostname
needed('SUPABASE_SERVICE_ROLE_KEY')
const key = needed('STRIPE_SECRET_KEY')
const local = host === '127.0.0.1' || host === 'localhost'
const live = /^(sk|rk)_live_/.test(key)
// The payments of a database and the account of the key must be of the same kind.
if (local === live) fail(`Refused: ${local ? 'a local database with a live Stripe key' : 'a remote database with a test Stripe key'}.`)

const money = (sums: Record<string, number>) => Object.entries(sums).map(([currency, cents]) => `${(cents / 100).toFixed(2)} ${currency}`).join(', ') || '0'
const db = createServiceClient()
const stripe = createStripeClient(key)

console.log(`Database: ${local ? 'local' : 'REMOTE'} (${host}). Stripe: ${live ? 'live' : 'test'}. Mode: ${write ? 'WRITE' : 'preview, nothing is saved'}.\n`)
const plan = await planBackfill(db, stripe)

const payoutSums: Record<string, number> = {}
for (const fee of plan.payoutFees) payoutSums[fee.currency] = (payoutSums[fee.currency] ?? 0) + fee.feeCents
console.log(`Deposits paid through Stripe: ${plan.deposits.length}`)
console.log(`  fees to save: ${plan.paymentFees.count} (${money(plan.paymentFees.cents)}), not known yet: ${plan.paymentFees.pending}`)
console.log(`  refunds to save: ${plan.refunds.length}`)
for (const r of plan.refunds) console.log(`    ${(r.cents / 100).toFixed(2)} ${r.currency} on ${r.on}${r.failed ? ' (did not go through, will not count)' : ''}`)
console.log(`  refunded in full in Stripe, only in part here (the saved deposit is higher): ${plan.fullOnlyInStripe.length}`)
for (const d of plan.fullOnlyInStripe) {
  const [saved, charged, refunded, left] = [d.savedCents, d.chargedCents, d.refundedCents, d.leftCents].map(c => (c / 100).toFixed(2))
  console.log(`    saved ${saved}, taken by Stripe ${charged}, refunded ${refunded}: ${left} ${d.currency} stays as earned, and the booking stays`)
}
console.log(`Payout fees to save: ${plan.payoutFees.length} (${money(payoutSums)})`)
console.log(`Days without an exchange rate: ${plan.rateDays.count}${plan.rateDays.from == null ? '' : ` (${plan.rateDays.from} to ${plan.rateDays.to})`}`)

const labelOf = ({ name, active }: { name: string; active: boolean }) =>
  plan.fixedFees.filter(f => f.name === name).length === 1 ? name : `${name} (${active ? 'on' : 'off'})`
const unknown = [...chosen.keys()].filter(label => plan.fixedFees.filter(f => labelOf(f) === label).length !== 1)
if (unknown.length > 0) fail(`--months: exactly one fixed fee without months must be printed with this name: ${unknown.join(', ')}`)
const months: FeeMonths[] = plan.fixedFees.map(fee => ({ ...fee, ...chosen.get(labelOf(fee)) }))
for (const fee of months) {
  if (fee.active !== (fee.lastMonth == null)) fail(`${labelOf(fee)}: ${fee.active ? 'it is on, so it has no last month' : 'it is off, so it needs a last month'}.`)
}
console.log(`Fixed fees without months: ${months.length}`)
for (const fee of months) console.log(`  ${labelOf(fee)}: ${fee.firstMonth} to ${fee.lastMonth ?? 'now'}${fee.active ? '' : ', off'}${chosen.has(labelOf(fee)) ? ', as given' : ', proposed'}`)

if (!write) console.log('\nPreview only. Nothing was saved.')
else {
  const saved = await applyBackfill(db, stripe, fetchEurRatesBetween, plan, months)
  console.log(`\nSaved: ${saved.paymentFees} fees, ${saved.refunds} refunds (${saved.refused} did not fit the deposit, see Finances), ${saved.payoutFees} payout fees, ${saved.rates} exchange rates, months of ${saved.fixedFees} fixed fees.`)
}
