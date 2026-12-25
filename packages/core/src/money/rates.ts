/**
 * The PLN rate of every calendar day (FA-A.40): fetched once the day is over and frozen, so an amount
 * never depends on when it is read. SERVER-ONLY. Fills every missing day since the first cost, so a day
 * the job did not run is made up for on the next run.
 */
import type { DbClient } from '@fa/db/db-client'
import { warsawToday } from '../inquiries/dates'
import { warsawDayOf } from '../numbers/funnel'
import { addDays } from '../numbers/period'

/** Longest run of days without a published rate, with a margin: Christmas and a weekend. */
const LOOK_BACK = 10
const CURRENCY = 'PLN'

export type FetchRates = (from: string, to: string, currency: string) => Promise<Map<string, number>>

/** Every stored rate, oldest first. The table has no id, so it is paged by day. */
export async function readRates(db: DbClient): Promise<{ day: string; perEur: number }[]> {
  const rows: { day: string; perEur: number }[] = []
  for (let after = '2000-01-01'; ;) {
    const { data, error } = await db.from('daily_rates').select('day, per_eur')
      .eq('currency', CURRENCY).gt('day', after).order('day').limit(1000)
    if (error != null) throw new Error(`daily rates: ${error.message}`)
    if (data.length === 0) return rows
    rows.push(...data.map(r => ({ day: r.day, perEur: r.per_eur })))
    after = data[data.length - 1].day
  }
}

/** The first day any cost needs a rate for; null when there are no costs. */
async function firstCostDay(db: DbClient): Promise<string | null> {
  const [ads, fixed, oneOff, fees, payments] = await Promise.all([
    db.from('ad_campaigns').select('date').order('date').limit(1),
    db.from('fixed_costs').select('first_month').not('first_month', 'is', null).order('first_month').limit(1),
    db.from('manual_cost_entries').select('month').order('month').limit(1),
    db.from('stripe_fees').select('charged_at').order('charged_at').limit(1),
    db.from('inquiries').select('deposit_paid_at').not('deposit_stripe_session_id', 'is', null).not('deposit_paid_at', 'is', null).order('deposit_paid_at').limit(1),
  ])
  for (const { error } of [ads, fixed, oneOff, fees, payments]) if (error != null) throw new Error(`first cost: ${error.message}`)
  const days = [
    ads.data?.[0]?.date,
    fixed.data?.[0]?.first_month,
    oneOff.data?.[0] == null ? null : `${oneOff.data[0].month}-01`,
    fees.data?.[0] == null ? null : warsawDayOf(fees.data[0].charged_at),
    payments.data?.[0]?.deposit_paid_at == null ? null : warsawDayOf(payments.data[0].deposit_paid_at),
  ].filter((d): d is string => d != null)
  return days.sort()[0] ?? null
}

/** The days up to yesterday that have no rate yet. */
export async function missingRateDays(db: DbClient, today: string = warsawToday()): Promise<string[]> {
  const first = await firstCostDay(db)
  if (first == null) return []
  const known = new Set((await readRates(db)).map(r => r.day))
  const days: string[] = []
  for (let day = first; day < today; day = addDays(day, 1)) if (!known.has(day)) days.push(day)
  return days
}

/** Fetches and freezes the rate of every missing day; returns how many were added. */
export async function fillDailyRates(db: DbClient, fetchRates: FetchRates, today: string = warsawToday()): Promise<number> {
  const days = await missingRateDays(db, today)
  if (days.length === 0) return 0
  const published = await fetchRates(addDays(days[0], -LOOK_BACK), days[days.length - 1], CURRENCY)
  const publishedDays = [...published.keys()].sort()
  const rows = days.flatMap(day => {
    // A weekend or a holiday carries the last published rate.
    const on = publishedDays.findLast(d => d <= day && d >= addDays(day, -LOOK_BACK))
    return on == null ? [] : [{ day, currency: CURRENCY, per_eur: published.get(on)!, published_on: on }]
  })
  if (rows.length === 0) throw new Error('daily rates: none published for the missing days')
  // Two runs at once: whoever is second leaves the frozen rate alone.
  const { error } = await db.from('daily_rates').upsert(rows, { onConflict: 'day,currency', ignoreDuplicates: true })
  if (error != null) throw new Error(`daily rates: ${error.message}`)
  return rows.length
}
