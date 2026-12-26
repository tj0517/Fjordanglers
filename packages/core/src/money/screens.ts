/** What Week, Finances and Ads show (FA-A.40), with the series of their charts (FA-A.44), computed from the rows with ./rules.ts. Pure. */
import { bucketsOf, type BucketSize } from '../numbers/funnel'
import { addDays, monthsBefore, resolvePeriod, type DayRange } from '../numbers/period'
import {
  AD_COUNTRIES, adCents, costsOf, earnedOf, isBooking, nextMonth, paidOn, paidWithin, sumOf, totalsOf, within,
  type AdCountry, type AdSpend, type Cost, type CostRows, type CostTotals, type EarnedTotals, type Payment, type RateOf, type Refund,
} from './rules'

// ─── Week ─────────────────────────────────────────────────────────────────────

export interface Goals { earnedEurCents: number | null; bookingsPerMonth: number | null; adsMaxPercent: number | null }

export interface WeekColumn { inquiries: number; offers: number; paid: number; adSpend: CostTotals }

/** One Monday–Sunday of the charts. */
export interface WeekPoint extends WeekColumn { from: string; to: string }

export interface Week {
  year:         number
  /** 'YYYY-MM' of today. */
  month:        string
  goals:        Goals
  earned:       { cents: number; noRate: number }
  /** Ahead of the goal (positive) or behind it (negative) for the part of the year that has passed; null without a goal. */
  aheadCents:   number | null
  bookings:     number
  /** Ad cost as % of earnings over the last three months; null when nothing was earned. */
  adsPercent:   number | null
  week:         { from: string; to: string }
  weekBefore:   { from: string; to: string }
  now:          WeekColumn
  before:       WeekColumn
  /** Twelve full weeks, oldest first; the last one is `week`. */
  weeks:        WeekPoint[]
}

export interface WeekRows {
  payments:    Payment[]
  ads:         AdSpend[]
  rateOf:      RateOf
  /** The Warsaw day each inquiry came in. */
  inquiryDays: string[]
  /** The Warsaw day each inquiry first got as far as an offer. */
  offerDays:   string[]
  goals:       Goals
}

/** The last full Monday–Sunday before `today`. */
export function lastFullWeek(today: string): { from: string; to: string } {
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  return { from: addDays(today, -weekday - 7), to: addDays(today, -weekday - 1) }
}

const WEEKS_SHOWN = 12

/** The full weeks of the charts, oldest first. */
export function shownWeeks(today: string): { from: string; to: string }[] {
  const { from, to } = lastFullWeek(today)
  return Array.from({ length: WEEKS_SHOWN }, (_, i) => (WEEKS_SHOWN - 1 - i) * -7).map(days => ({ from: addDays(from, days), to: addDays(to, days) }))
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000

export function computeWeek(rows: WeekRows, today: string): Week {
  const year = Number(today.slice(0, 4))
  const month = today.slice(0, 7)
  const adSpendIn = (range: DayRange) => sumOf(rows.ads.filter(a => within(a.day, range)).map(a => ({ cents: adCents(a, rows.rateOf) })))
  const column = (range: DayRange): WeekColumn => ({
    inquiries: rows.inquiryDays.filter(d => within(d, range)).length,
    offers:    rows.offerDays.filter(d => within(d, range)).length,
    paid:      totalsOf(paidWithin(rows.payments, range)).bookings,
    adSpend:   adSpendIn(range),
  })

  const earned = totalsOf(paidWithin(rows.payments, { from: `${year}-01-01`, to: today }))
  const goal = rows.goals.earnedEurCents
  const start = dayNumber(`${year}-01-01`)
  const passed = dayNumber(today) - start + 1
  const quarter = resolvePeriod({ period: 'last_3_months' }, today)
  const quarterEarned = totalsOf(paidWithin(rows.payments, quarter)).earnedCents
  const week = lastFullWeek(today)
  const weekBefore = { from: addDays(week.from, -7), to: addDays(week.to, -7) }

  return {
    year, month,
    goals:      rows.goals,
    earned:     { cents: earned.earnedCents, noRate: earned.noRate },
    aheadCents: goal == null ? null : earned.earnedCents - Math.round((goal * passed) / (dayNumber(`${year + 1}-01-01`) - start)),
    bookings:   totalsOf(paidWithin(rows.payments, { from: `${month}-01`, to: today })).bookings,
    adsPercent: quarterEarned > 0 ? Math.round((adSpendIn(quarter).cents / quarterEarned) * 100) : null,
    week, weekBefore,
    now:        column(week),
    before:     column(weekBefore),
    weeks:      shownWeeks(today).map(range => ({ ...range, ...column(range) })),
  }
}

// ─── Finances ─────────────────────────────────────────────────────────────────

interface MonthPayment {
  inquiryId:   string
  name:        string
  day:         string
  amount:      { cents: number; currency: string } | null
  refunds:     Refund[]
  /** null: no amount or no frozen rate. */
  earnedCents: number | null
  booking:     boolean
}

export interface MonthMoney {
  /** 'YYYY-MM' */
  month:       string
  earnedCents: number
  costsCents:  number
  leftCents:   number
  refunds:     number
  /** Payments and costs that stay out of the sums because no rate is known. */
  noRate:      number
  payments:    MonthPayment[]
  /** One line per cost: Google Ads and Stripe fees summed over the month. */
  costs:       { kind: Cost['kind']; name: string; cents: number; noRate: number }[]
}

const KIND_ORDER: Cost['kind'][] = ['ads', 'stripe', 'fixed', 'one_off']

function costLines(costs: Cost[]): MonthMoney['costs'] {
  const lines = new Map<string, Cost[]>()
  for (const cost of costs) {
    const key = `${KIND_ORDER.indexOf(cost.kind)} ${cost.name}`
    lines.set(key, [...(lines.get(key) ?? []), cost])
  }
  return [...lines].sort(([a], [b]) => a.localeCompare(b))
    .map(([, items]) => ({ kind: items[0].kind, name: items[0].name, ...sumOf(items) }))
}

/** Every month from the first payment or cost to this one, newest first. */
export function computeMonths(rows: CostRows & { payments: Payment[] }, today: string): MonthMoney[] {
  const costs = costsOf(rows, rows.payments, today)
  const first = [...rows.payments.map(paidOn), ...costs.map(c => c.day)].sort()[0] ?? today
  const months: MonthMoney[] = []
  for (let start = `${first.slice(0, 7)}-01`; start <= today; start = nextMonth(start)) {
    const month = start.slice(0, 7)
    const paid = rows.payments.filter(p => paidOn(p).startsWith(month))
    const spent = costs.filter(c => c.day.startsWith(month))
    const earned = totalsOf(paid)
    const cost = sumOf(spent)
    months.push({
      month,
      earnedCents: earned.earnedCents,
      costsCents:  cost.cents,
      leftCents:   earned.earnedCents - cost.cents,
      refunds:     paid.reduce((sum, p) => sum + p.refunds.length, 0),
      noRate:      earned.noRate + cost.noRate,
      payments:    paid
        .map((p): MonthPayment => ({
          inquiryId: p.inquiryId, name: p.name, day: paidOn(p), refunds: p.refunds, earnedCents: earnedOf(p), booking: isBooking(p),
          amount: p.deposit == null ? null : { cents: p.deposit.cents, currency: p.deposit.currency },
        }))
        .sort((a, b) => b.day.localeCompare(a.day) || a.name.localeCompare(b.name)),
      costs:       costLines(spent),
    })
  }
  return months.reverse()
}

/** One month of this year's charts. */
export type MonthPoint = Pick<MonthMoney, 'month' | 'earnedCents' | 'costsCents' | 'leftCents'>

export interface YearMoney {
  /** This year up to today. */
  range:    { from: string; to: string }
  earned:   CostTotals
  costs:    CostTotals
  leftCents: number
  /** The same days of the year before. */
  previous: { from: string; to: string; earnedCents: number; costsCents: number; leftCents: number }
  /** January to this month, oldest first; a month without any data is all zeros. */
  months:   MonthPoint[]
  /** Every kind of cost, also one without a cost. */
  kinds:    ({ kind: Cost['kind'] } & CostTotals)[]
}

/** This year out of `months` (computeMonths() of the same rows), so the charts and the list cannot differ. */
export function computeYear(rows: CostRows & { payments: Payment[] }, months: MonthMoney[], today: string): YearMoney {
  const year = today.slice(0, 4)
  const own = months.filter(m => m.month.startsWith(year))
  const lines = own.flatMap(m => m.costs)
  const costs = addUp(lines)
  const earnedCents = own.reduce((sum, m) => sum + m.earnedCents, 0)
  const to = monthsBefore(today, 12)
  const before = { from: `${to.slice(0, 4)}-01-01`, to }
  const earnedBefore = totalsOf(paidWithin(rows.payments, before)).earnedCents
  const costsBefore = sumOf(costsOf(rows, rows.payments, today).filter(c => within(c.day, before))).cents
  return {
    range:     { from: `${year}-01-01`, to: today },
    earned:    { cents: earnedCents, noRate: own.reduce((sum, m) => sum + m.noRate, 0) - costs.noRate },
    costs,
    leftCents: earnedCents - costs.cents,
    previous:  { ...before, earnedCents: earnedBefore, costsCents: costsBefore, leftCents: earnedBefore - costsBefore },
    months:    Array.from({ length: Number(today.slice(5, 7)) }, (_, i): MonthPoint => {
      const month = `${year}-${String(i + 1).padStart(2, '0')}`
      const { earnedCents, costsCents, leftCents } = own.find(m => m.month === month) ?? { earnedCents: 0, costsCents: 0, leftCents: 0 }
      return { month, earnedCents, costsCents, leftCents }
    }),
    kinds:     KIND_ORDER.map(kind => ({ kind, ...addUp(lines.filter(line => line.kind === kind)) })),
  }
}

const addUp = (totals: CostTotals[]): CostTotals =>
  ({ cents: totals.reduce((sum, t) => sum + t.cents, 0), noRate: totals.reduce((sum, t) => sum + t.noRate, 0) })

// ─── Ads ──────────────────────────────────────────────────────────────────────

export interface AdsRow extends EarnedTotals {
  /** null: "Not assigned", always the last row. */
  country:             AdCountry | null
  spend:               { cents: number; noRate: number }
  inquiries:           number
  costPerBooking:      number | null
  /** The spend divided by the bookings that surely came from an ad. */
  costPerAdBooking:    number | null
}

export interface AdsRows {
  payments:  Payment[]
  ads:       AdSpend[]
  rateOf:    RateOf
  /** The Warsaw day each inquiry came in, and where it wants to go. */
  inquiries: { day: string; country: AdCountry | null }[]
  /** Campaign name → country; a campaign that is not here is not assigned. */
  campaigns: Map<string, AdCountry>
}

/** What "Compare" on Destinations shows of a row of Ads (FA-A.41): figures of a country, nothing of a campaign or a client. */
export interface CountryFigures { country: AdCountry; inquiries: number; bookings: number; earnedCents: number; spendCents: number }

/** Every country in the order of Ads, zeros where Ads has no row; "Not assigned" belongs to no country and stays in Ads. */
export function countryFigures(rows: AdsRow[]): { rows: CountryFigures[]; noRate: number } {
  const own = rows.filter(r => r.country != null)
  return {
    rows: AD_COUNTRIES.map(country => {
      const row = own.find(r => r.country === country)
      return { country, inquiries: row?.inquiries ?? 0, bookings: row?.bookings ?? 0, earnedCents: row?.earnedCents ?? 0, spendCents: row?.spend.cents ?? 0 }
    }),
    noRate: own.reduce((sum, r) => sum + r.noRate + r.spend.noRate, 0),
  }
}

const perBooking = (cents: number, bookings: number) => (bookings === 0 ? null : Math.round(cents / bookings))

export function computeAds(rows: AdsRows, period: DayRange): AdsRow[] {
  const payments = paidWithin(rows.payments, period)
  const inquiries = rows.inquiries.filter(i => within(i.day, period))
  const ads = rows.ads.filter(a => within(a.day, period))
  return [...AD_COUNTRIES, null].flatMap(country => {
    const paid = payments.filter(p => p.country === country)
    const spends = ads.filter(a => (rows.campaigns.get(a.campaign) ?? null) === country)
    const count = inquiries.filter(i => i.country === country).length
    if (country != null && paid.length === 0 && spends.length === 0 && count === 0) return []
    const totals = totalsOf(paid)
    const spend = sumOf(spends.map(a => ({ cents: adCents(a, rows.rateOf) })))
    return [{
      country, spend, inquiries: count, ...totals,
      costPerBooking:   perBooking(spend.cents, totals.bookings),
      costPerAdBooking: perBooking(spend.cents, totals.bookingsFromAds),
    }]
  })
}

/** All the rows of Ads together, "Not assigned" too. */
export interface AdsTotals {
  spend:          CostTotals
  inquiries:      number
  bookings:       number
  earnedCents:    number
  /** Payments left out of the earnings because no rate is known. */
  noRate:         number
  /** All the spend divided by all the bookings; null without a booking. */
  costPerBooking: number | null
}

export function adsTotals(rows: AdsRow[]): AdsTotals {
  const spend = addUp(rows.map(r => r.spend))
  const sum = (of: (row: AdsRow) => number) => rows.reduce((total, row) => total + of(row), 0)
  const bookings = sum(r => r.bookings)
  return { spend, bookings, inquiries: sum(r => r.inquiries), earnedCents: sum(r => r.earnedCents), noRate: sum(r => r.noRate), costPerBooking: perBooking(spend.cents, bookings) }
}

export interface AdsSeries { bucket: BucketSize; points: ({ from: string; to: string } & AdsTotals)[] }

/** The same totals bucket by bucket, cut as in Numbers. All time starts at the first day with any data. */
export function adsSeries(rows: AdsRows, period: DayRange): AdsSeries {
  const first = [...rows.ads.map(a => a.day), ...rows.inquiries.map(i => i.day), ...rows.payments.map(paidOn)].filter(day => day <= period.to).sort()[0]
  const { size, ranges } = bucketsOf(period.from ?? first ?? period.to, period.to)
  return { bucket: size, points: ranges.map(range => ({ ...range, ...adsTotals(computeAds(rows, range)) })) }
}
