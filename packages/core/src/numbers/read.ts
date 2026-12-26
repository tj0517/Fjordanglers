/**
 * Numbers (FA-A.28): what the owner sees, read behind requireOwner(). SERVER-ONLY. The rules are in
 * ./funnel.ts; this file only reads the rows they need.
 */
import { requireOwner } from '@fa/db/auth/guards'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import { warsawToday } from '../inquiries/dates'
import { valueFromOffers } from '../inquiries/funnel-facts'
import { addDays, resolvePeriod, type Period, type PeriodInput } from './period'
import { computeNumbers, type CohortNumbers, type NumbersInquiry } from './funnel'

export interface Numbers extends CohortNumbers {
  period: Period
}

const SELECT = `id, created_at, status, deposit_paid_at, deposit_amount_cents, deposit_currency, deposit_eur_rate,
  trip_country, trip_length, offer_total_eur,
  inquiry_events(from_status, to_status, occurred_at, facts:payload->facts),
  offers(status, offer_options(price_cents, currency, is_accepted))`

/**
 * The inquiries that came in from `from` (Warsaw day) up to `to`. The database is asked with a day of
 * margin on each side, for the Warsaw offset; ./funnel.ts keeps the exact days.
 */
async function readInquiries(from: string | null, to: string): Promise<NumbersInquiry[]> {
  const db = createServiceClient()
  const rows = await readAll(after => {
    let query = db.from('inquiries').select(SELECT, COUNTED)
      .eq('inquiry_events.type', 'status.changed')
      .lt('created_at', `${addDays(to, 2)}T00:00:00Z`)
    if (from != null) query = query.gte('created_at', `${addDays(from, -1)}T00:00:00Z`)
    return query.gt('id', after).order('id').limit(PAGE)
  })
  return rows.map(row => ({
    id:            row.id,
    createdAt:     row.created_at,
    status:        row.status,
    depositPaidAt: row.deposit_paid_at,
    deposit:       row.deposit_amount_cents != null && row.deposit_currency != null
      ? { cents: row.deposit_amount_cents, currency: row.deposit_currency, eurRate: row.deposit_eur_rate }
      : null,
    tripCountry:   row.trip_country,
    tripLength:    row.trip_length,
    offerValue:    valueFromOffers(row.offers),
    legacyOfferTotalEur: row.offer_total_eur,
    statusChanges: row.inquiry_events.map(e => ({ from: e.from_status, to: e.to_status, occurredAt: e.occurred_at, facts: e.facts })),
  }))
}

/** The Numbers screen for the period the address asks for. Owner only: throws for anyone else. */
export async function readNumbers(input: PeriodInput): Promise<Numbers> {
  await requireOwner()
  const period = resolvePeriod(input, warsawToday())
  const inquiries = await readInquiries(period.previous?.from ?? period.from, period.to)
  return { period, ...computeNumbers(inquiries, period, period.previous) }
}
