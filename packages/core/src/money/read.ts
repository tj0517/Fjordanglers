/**
 * Week, Finances and Ads (FA-A.40): what the owner sees, read behind requireOwner(), and the figures of each
 * country for Destinations (FA-A.41), behind requireStaff(). SERVER-ONLY. The
 * rules are in ./rules.ts and ./screens.ts; this file only reads the rows they need.
 */
import { requireOwner, requireStaff } from '@fa/db/auth/guards'
import { PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import { warsawToday } from '../inquiries/dates'
import { eurCents, locationOf, OFFER_STATUSES, warsawDayOf } from '../numbers/funnel'
import { addDays, resolvePeriod, type DayRange, type Period, type PeriodInput } from '../numbers/period'
import { readRates } from './rates'
import { openRefusals, shownRefunds, twinsOf } from './refunds'
import { AD_COUNTRIES, adCountryOf, depositOf, rateBook, type AdCountry, type AdSpend, type FixedFee, type OneOffCost, type Payment, type RateOf, type StripeFee } from './rules'
import {
  adsSeries, adsTotals, computeAds, computeMonths, computeWeek, computeYear, countryFigures, shownWeeks,
  type AdsRow, type AdsRows, type AdsSeries, type AdsTotals, type CountryFigures, type Goals, type MonthMoney, type Week, type YearMoney,
} from './screens'

type Db = ReturnType<typeof createServiceClient>

const LOCATION = 'trip_country, inquiry_events(from_status, to_status, occurred_at, facts:payload->facts)' as const

interface LocationRow {
  trip_country:   string | null
  inquiry_events: { from_status: string | null; to_status: string | null; occurred_at: string; facts: unknown }[]
}

const countryOf = (row: LocationRow): AdCountry | null => adCountryOf(locationOf({
  tripCountry:   row.trip_country,
  statusChanges: row.inquiry_events.map(e => ({ from: e.from_status, to: e.to_status, occurredAt: e.occurred_at, facts: e.facts })),
}))

async function readPayments(db: Db): Promise<Payment[]> {
  const rows = await readAll(after => db.from('inquiries')
    .select(`id, angler_name, deposit_paid_at, deposit_amount_cents, deposit_currency, deposit_eur_rate, gclid, ${LOCATION},
      deposit_refunds(id, amount_cents, currency, refunded_on, stripe_refund_id, taken_back_at)`)
    .eq('inquiry_events.type', 'status.changed').not('deposit_paid_at', 'is', null)
    .gt('id', after).order('id').limit(PAGE))
  return rows.map(row => ({
    inquiryId: row.id,
    name:      row.angler_name,
    paidAt:    row.deposit_paid_at!,
    deposit:   depositOf(row),
    refunds:   shownRefunds(row.deposit_refunds),
    country:   countryOf(row),
    fromAd:    (row.gclid ?? '').trim() !== '',
  }))
}

/** Google Ads only: other platforms are not part of these screens. */
async function readAds(db: Db, range: DayRange): Promise<AdSpend[]> {
  const rows = await readAll(after => {
    let query = db.from('ad_campaigns').select('id, date, campaign_name, spend_cents').eq('platform', 'google_ads').lte('date', range.to)
    if (range.from != null) query = query.gte('date', range.from)
    return query.gt('id', after).order('id').limit(PAGE)
  })
  return rows.map(r => ({ day: r.date, campaign: r.campaign_name, plnCents: r.spend_cents ?? 0 }))
}

const readRateBook = async (db: Db): Promise<RateOf> => rateBook(await readRates(db))

// ─── Week ─────────────────────────────────────────────────────────────────────

const NO_GOALS: Goals = { earnedEurCents: null, bookingsPerMonth: null, adsMaxPercent: null }

async function readGoals(db: Db, year: number): Promise<Goals> {
  const { data, error } = await db.from('yearly_goals').select('earned_eur_cents, bookings_per_month, ads_max_percent').eq('year', year).maybeSingle()
  if (error != null) throw new Error(`goals: ${error.message}`)
  return data == null ? NO_GOALS : { earnedEurCents: data.earned_eur_cents, bookingsPerMonth: data.bookings_per_month, adsMaxPercent: data.ads_max_percent }
}

/** The Warsaw day each inquiry first got as far as an offer, or further. */
async function readOfferDays(db: Db): Promise<string[]> {
  const rows = await readAll(after => db.from('inquiry_events').select('id, inquiry_id, occurred_at')
    .eq('type', 'status.changed').in('to_status', OFFER_STATUSES).gt('id', after).order('id').limit(PAGE))
  const first = new Map<string, number>()
  for (const { inquiry_id, occurred_at } of rows) first.set(inquiry_id, Math.min(first.get(inquiry_id) ?? Infinity, Date.parse(occurred_at)))
  return [...first.values()].map(at => warsawDayOf(new Date(at).toISOString()))
}

/** The Week screen. Owner only: throws for anyone else. */
export async function readWeek(): Promise<Week> {
  await requireOwner()
  const db = createServiceClient()
  const today = warsawToday()
  // The charts need twelve full weeks, "Ads vs earnings" three months: on some days one is longer, on some the other.
  const [firstWeek] = shownWeeks(today)
  const quarter = resolvePeriod({ period: 'last_3_months' }, today)
  const adsFrom = quarter.from != null && quarter.from < firstWeek.from ? quarter.from : firstWeek.from
  const [payments, ads, rateOf, offerDays, goals, inquiries] = await Promise.all([
    readPayments(db), readAds(db, { from: adsFrom, to: today }), readRateBook(db), readOfferDays(db), readGoals(db, Number(today.slice(0, 4))),
    // A day of margin for the Warsaw offset; computeWeek() keeps the exact days.
    readAll(after => db.from('inquiries').select('id, created_at').gte('created_at', `${addDays(firstWeek.from, -1)}T00:00:00Z`)
      .gt('id', after).order('id').limit(PAGE)),
  ])
  return computeWeek({ payments, ads, rateOf, offerDays, goals, inquiryDays: inquiries.map(i => warsawDayOf(i.created_at)) }, today)
}

// ─── Finances ─────────────────────────────────────────────────────────────────

interface OpenOffer { inquiryId: string; name: string; since: string; amount: { cents: number; currency: string } | null; eurCents: number | null }

export interface Finances {
  today:      string
  /** Clients whose refunds need the owner: one that does not fit the deposit, or probably one counted twice. */
  refundProblems: { inquiryId: string; name: string; kind: 'refused' | 'twin' }[]
  /** This year for the tiles and the charts. */
  year:       YearMoney
  months:     MonthMoney[]
  openOffers: { totalCents: number; noRate: number; offers: OpenOffer[] }
  /** On now, or switched off with months that are not set yet; the rest is history. */
  fixedFees:  FixedFee[]
  oneOff:     OneOffCost[]
}

async function readOpenOffers(db: Db): Promise<Finances['openOffers']> {
  const rows = await readAll(after => db.from('inquiries')
    .select('id, angler_name, created_at, deposit_amount_cents, deposit_currency, deposit_eur_rate, inquiry_events(to_status, occurred_at)')
    .eq('status', 'awaiting_payment').is('deposit_paid_at', null).eq('inquiry_events.type', 'status.changed').eq('inquiry_events.to_status', 'awaiting_payment')
    .gt('id', after).order('id').limit(PAGE))
  const offers = rows.map((row): OpenOffer => {
    const amount = row.deposit_amount_cents == null || row.deposit_currency == null ? null : { cents: row.deposit_amount_cents, currency: row.deposit_currency }
    const waitingSince = row.inquiry_events.map(e => e.occurred_at).sort((a, b) => Date.parse(b) - Date.parse(a))[0]
    return {
      inquiryId: row.id, name: row.angler_name, since: warsawDayOf(waitingSince ?? row.created_at), amount,
      eurCents: amount == null ? null : eurCents(amount, row.deposit_eur_rate),
    }
  }).sort((a, b) => a.since.localeCompare(b.since) || a.name.localeCompare(b.name))
  return { offers, totalCents: offers.reduce((sum, o) => sum + (o.eurCents ?? 0), 0), noRate: offers.filter(o => o.eurCents == null).length }
}

async function readCosts(db: Db, today: string) {
  const [ads, fixed, oneOff, stripe, rateOf] = await Promise.all([
    readAds(db, { from: null, to: today }),
    readAll(after => db.from('fixed_costs').select('id, name, amount_cents, billing_cycle, active, first_month, last_month').gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('manual_cost_entries').select('id, name, amount_cents, month, spent_on').gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('stripe_fees').select('id:balance_transaction_id, inquiry_id, fee_cents, currency, charged_at').gt('balance_transaction_id', after).order('balance_transaction_id').limit(PAGE)),
    readRateBook(db),
  ])
  return {
    ads, rateOf,
    fixed:  fixed.map((f): FixedFee => ({ id: f.id, name: f.name, plnCents: f.amount_cents ?? 0, cycle: f.billing_cycle, active: f.active, firstMonth: f.first_month, lastMonth: f.last_month }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    // An entry of the old panel knows only its month.
    oneOff: oneOff.map((c): OneOffCost => ({ id: c.id, name: c.name, plnCents: c.amount_cents ?? 0, day: c.spent_on ?? `${c.month}-01` }))
      .sort((a, b) => b.day.localeCompare(a.day) || a.name.localeCompare(b.name)),
    stripe: stripe.map((s): StripeFee => ({ inquiryId: s.inquiry_id, money: { cents: s.fee_cents, currency: s.currency }, chargedAt: s.charged_at })),
  }
}

/** The Finances screen. Owner only: throws for anyone else. */
export async function readFinances(): Promise<Finances> {
  await requireOwner()
  const db = createServiceClient()
  const today = warsawToday()
  const [payments, costs, openOffers, refusals] = await Promise.all([readPayments(db), readCosts(db, today), readOpenOffers(db), openRefusals(db, null)])
  const refused = new Set(refusals.map(r => r.inquiryId))
  const of = (list: Payment[], kind: 'refused' | 'twin') => list.map(p => ({ inquiryId: p.inquiryId, name: p.name, kind }))
  const months = computeMonths({ ...costs, payments }, today)
  return {
    today, openOffers, months,
    year:      computeYear({ ...costs, payments }, months, today),
    refundProblems: [...of(payments.filter(p => refused.has(p.inquiryId)), 'refused'), ...of(payments.filter(p => twinsOf(p.refunds).length > 0), 'twin')],
    fixedFees: costs.fixed.filter(f => f.active || f.firstMonth == null),
    oneOff:    costs.oneOff,
  }
}

// ─── Ads ──────────────────────────────────────────────────────────────────────

export interface Ads {
  period:    Period
  rows:      AdsRow[]
  totals:    AdsTotals
  /** The period of the same length before; null for All time. */
  previous:  AdsTotals | null
  series:    AdsSeries
  /** Payments and days of ad spend left out of the sums because no rate is known. */
  noRate:    number
  /** Every campaign ever seen, the ones without a country first. */
  campaigns: { name: string; country: AdCountry | null }[]
}

/**
 * What the figures of Ads are computed from, with the inquiries that came in from `since` on (null: all).
 * It checks nobody and computes nothing: each caller checks first, and decides what leaves the server.
 */
async function readAdsRows(period: Period, since: string | null): Promise<AdsRows> {
  const db = createServiceClient()
  const [payments, ads, rateOf, assigned, inquiries] = await Promise.all([
    readPayments(db), readAds(db, { from: null, to: warsawToday() }), readRateBook(db),
    db.from('ad_campaign_countries').select('campaign_name, country'),
    readAll(after => {
      let query = db.from('inquiries').select(`id, created_at, ${LOCATION}`).eq('inquiry_events.type', 'status.changed')
        .lt('created_at', `${addDays(period.to, 2)}T00:00:00Z`)
      if (since != null) query = query.gte('created_at', `${addDays(since, -1)}T00:00:00Z`)
      return query.gt('id', after).order('id').limit(PAGE)
    }),
  ])
  if (assigned.error != null) throw new Error(`campaign countries: ${assigned.error.message}`)
  const campaigns = new Map(assigned.data.flatMap(c => {
    const country = AD_COUNTRIES.find(a => a === c.country)
    return country == null ? [] : [[c.campaign_name, country] as const]
  }))
  return { payments, ads, rateOf, campaigns, inquiries: inquiries.map(i => ({ day: warsawDayOf(i.created_at), country: countryOf(i) })) }
}

/** The Ads screen for the period the address asks for. Owner only: throws for anyone else. */
export async function readAdsScreen(input: PeriodInput): Promise<Ads> {
  await requireOwner()
  const period = resolvePeriod(input, warsawToday())
  const all = await readAdsRows(period, period.previous?.from ?? period.from)
  const { ads, campaigns } = all
  const rows = computeAds(all, period)
  return {
    period, rows,
    totals:    adsTotals(rows),
    previous:  period.previous == null ? null : adsTotals(computeAds(all, period.previous)),
    series:    adsSeries(all, period),
    noRate:    rows.reduce((sum, r) => sum + r.noRate + r.spend.noRate, 0),
    campaigns: [...new Set(ads.map(a => a.campaign))].map(name => ({ name, country: campaigns.get(name) ?? null }))
      .sort((a, b) => Number(a.country != null) - Number(b.country != null) || a.name.localeCompare(b.name)),
  }
}

// ─── Compare, on Destinations ─────────────────────────────────────────────────

export interface CountryComparison {
  period: Period
  rows:   CountryFigures[]
  /** As in Ads, of these countries only. */
  noRate: number
}

/** The figures of each country, the same as in Ads (FA-A.41). For staff too: no campaign, payment or client leaves this function. */
export async function readCountryComparison(input: PeriodInput): Promise<CountryComparison> {
  await requireStaff()
  const period = resolvePeriod(input, warsawToday())
  return { period, ...countryFigures(computeAds(await readAdsRows(period, period.from), period)) }
}
