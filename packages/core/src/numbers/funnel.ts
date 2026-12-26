/**
 * Numbers (FA-A.28): the funnel of a cohort of inquiries, with its value. Pure: the rows come from
 * ./read.ts, so the rules below are tested on exact inputs.
 *
 * The rules (tj, 2026-12-21, docs/tasks/FA-A.28.md):
 * - Cohort: the period selects inquiries by the Warsaw day they came in (`created_at`). Every stage
 *   counts how many of them reached it, whenever that happened.
 * - A stage is reached when a phase change (`status.changed`, from or to) or the current phase shows
 *   it; the funnel is monotone, so a later stage counts for every earlier one. Lost, Cancelled and
 *   Postponed count up to the furthest stage before them. Old statuses map as in FA-A.20.
 * - Paid is a paid deposit, `deposit_paid_at` (CLAUDE.md rule 7). A phase change to Paid without one
 *   counts up to Awaiting payment.
 * - Location and trip length: the newest `payload.facts` that has them, else the inquiry's columns.
 * - Money: integer cents, converted one amount at a time to EUR cents with the rate frozen at an event,
 *   then summed. An amount with no such rate stays out of the sum and is counted in `noRate`.
 * - Charts (FA-A.32): the same cohort cut into buckets by the day the inquiry came in, so the buckets
 *   always add up to the funnel. Days up to 31 days of period, weeks (7 days from the period's first
 *   day) up to 26 weeks, calendar months after that. The previous period is cut the same way.
 */
import { addDays } from './period'

export const FUNNEL_STAGES = [
  { key: 'new',              label: 'New' },
  { key: 'qualifying',       label: 'Collecting info' },
  { key: 'waiting_guide',    label: 'Waiting guide' },
  { key: 'offer_presented',  label: 'Offer presented' },
  { key: 'awaiting_payment', label: 'Awaiting payment' },
  { key: 'paid',             label: 'Paid' },
] as const

const OFFER_PRESENTED = 3
const AWAITING_PAYMENT = 4
const PAID = 5

/** The stage a status stands for; null for Lost, Cancelled and Postponed, which are not stages. */
const STAGE_OF_STATUS: Record<string, number> = {
  new: 0, pending: 0,
  qualifying: 1, in_negotiation: 1,
  waiting_guide: 2, waiting_for_guide_offer: 2,
  offer_presented: 3, offer_sent: 3,
  awaiting_payment: 4, waiting_for_deposit: 4, deposit_sent: 4,
  paid: 5, handed_over: 5, deposit_paid: 5, completed: 5,
}

/** Offer presented or any later phase, the old names included. */
export const OFFER_STATUSES = Object.keys(STAGE_OF_STATUS).filter(s => STAGE_OF_STATUS[s] >= OFFER_PRESENTED)

export interface Money { cents: number; currency: string }

export interface NumbersInquiry {
  id:            string
  createdAt:     string
  status:        string
  depositPaidAt: string | null
  /** The deposit as set on the inquiry, with the rate frozen then (units of `currency` for 1 EUR). */
  deposit:       (Money & { eurRate: number | null }) | null
  tripCountry:   string | null
  tripLength:    string | null
  /** The price according to the offers table (valueFromOffers), without a rate of its own. */
  offerValue:    Money | null
  /** `inquiries.offer_total_eur`, the offer total from before the offers table, in EUR. */
  legacyOfferTotalEur: number | null
  statusChanges: { from: string | null; to: string | null; occurredAt: string; facts: unknown }[]
}

export type TripLengthGroup = 'day_trip' | 'multi_day' | 'unknown'
const TRIP_LENGTH_GROUPS: { key: TripLengthGroup; label: string }[] = [
  { key: 'day_trip',  label: 'Day trip' },
  { key: 'multi_day', label: 'Multi-day' },
  { key: 'unknown',   label: 'Unknown' },
]
const UNKNOWN_LOCATION = 'Unknown'

interface ValueTotals {
  offersEurCents:   number
  depositsEurCents: number
  /** Offers and deposits left out of the sums because no frozen rate is known. */
  offersNoRate:     number
  depositsNoRate:   number
}

interface GroupTotals extends ValueTotals {
  key:    string
  label:  string
  /** One count per FUNNEL_STAGES entry. */
  counts: number[]
}

export interface BreakdownRow extends GroupTotals {
  /** The same row in the previous period: its new inquiries and its sums; null when there is no previous period. */
  previous: { count: number; offersEurCents: number; depositsEurCents: number } | null
}

export type BucketSize = 'day' | 'week' | 'month'

export interface SeriesPoint {
  /** The first and the last Warsaw day of the bucket, inside the period. */
  from:   string
  to:     string
  /** One count per FUNNEL_STAGES entry, of the inquiries that came in during the bucket. */
  counts: number[]
  offersEurCents:   number
  depositsEurCents: number
  /** New inquiries in the bucket at the same place of the previous period; null when there is none. */
  previousNew: number | null
}

export interface FunnelRow {
  key:        string
  label:      string
  count:      number
  /** null when there is no previous period. */
  previous:   number | null
  /** Rounded %, null when there is nothing to compare with (no previous period, or 0 there). */
  changePct:  number | null
  /** Rounded % of the stage before; null for the first stage and after a 0. */
  conversionPct: number | null
  /** The same in the previous period; null also when there is no previous period. */
  previousConversionPct: number | null
}

export interface CohortNumbers {
  funnel:     FunnelRow[]
  value:      ValueTotals
  /** The sums of the previous period; null when there is none. */
  previousValue: ValueTotals | null
  byLocation: BreakdownRow[]
  byLength:   BreakdownRow[]
  series:     { bucket: BucketSize; points: SeriesPoint[] }
}

/** The Warsaw calendar day of an instant, 'YYYY-MM-DD'. */
export function warsawDayOf(instant: string): string {
  return new Date(instant).toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })
}

export function inRange(inquiry: NumbersInquiry, range: { from: string | null; to: string }): boolean {
  const day = warsawDayOf(inquiry.createdAt)
  return (range.from == null || day >= range.from) && day <= range.to
}

/** The furthest stage the inquiry reached, 0 (New) to 5 (Paid). */
export function furthestStage(inquiry: NumbersInquiry): number {
  const stages = [inquiry.status, ...inquiry.statusChanges.flatMap(c => [c.from, c.to])]
    .map(s => (s == null ? undefined : STAGE_OF_STATUS[s]))
    .filter((s): s is number => s != null)
  const furthest = Math.max(0, ...stages)
  if (inquiry.depositPaidAt != null) return PAID
  return Math.min(furthest, AWAITING_PAYMENT)
}

function factsOf(value: unknown): Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

/** The newest facts that answer `has`, newest phase change first. */
function newestFacts(inquiry: Pick<NumbersInquiry, 'statusChanges'>, has: (facts: Record<string, unknown>) => boolean) {
  return [...inquiry.statusChanges]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .map(c => factsOf(c.facts))
    .find(has)
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)
const positiveInt = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null)
const positive = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null)

export function locationOf(inquiry: Pick<NumbersInquiry, 'statusChanges' | 'tripCountry'>): string {
  const facts = newestFacts(inquiry, f => text(f.location) != null)
  return text(facts?.location) ?? text(inquiry.tripCountry) ?? UNKNOWN_LOCATION
}

/** '1' is a day trip; '2-3', '4-7', '7+' are multi-day (inquiries.trip_length buckets). */
function groupOfBucket(bucket: string | null): TripLengthGroup | null {
  if (bucket === '1') return 'day_trip'
  if (bucket === '2-3' || bucket === '4-7' || bucket === '7+') return 'multi_day'
  return null
}

export function lengthOf(inquiry: NumbersInquiry): TripLengthGroup {
  const facts = newestFacts(inquiry, f => positiveInt(f.trip_days) != null || groupOfBucket(text(f.trip_length)) != null)
  const days = positiveInt(facts?.trip_days)
  if (days != null) return days === 1 ? 'day_trip' : 'multi_day'
  return groupOfBucket(text(facts?.trip_length)) ?? groupOfBucket(inquiry.tripLength) ?? 'unknown'
}

const upper = (currency: string) => currency.trim().toUpperCase()

/** EUR cents of an amount at a frozen rate (units of the currency for 1 EUR); null without a rate. */
export function eurCents(money: Money, rate: number | null): number | null {
  if (upper(money.currency) === 'EUR') return money.cents
  return rate != null && rate > 0 ? Math.round(money.cents / rate) : null
}

/**
 * The offer's value and its frozen rate: the newest value in the facts, else the offers table, else
 * the old offer total. Without a rate of its own, a value takes the rate frozen when the inquiry's
 * deposit was set, in the same currency (tj, 2026-12-21). null when no price is known anywhere.
 */
export function offerValueOf(inquiry: NumbersInquiry): { money: Money; rate: number | null } | null {
  const facts = newestFacts(inquiry, f => positiveInt(f.value_cents) != null && text(f.value_currency) != null)
  const fromFacts = facts != null
    ? { money: { cents: Number(facts.value_cents), currency: upper(String(facts.value_currency)) }, rate: positive(facts.value_eur_rate) }
    : null
  const legacy = inquiry.legacyOfferTotalEur != null && inquiry.legacyOfferTotalEur > 0
    ? { money: { cents: Math.round(inquiry.legacyOfferTotalEur * 100), currency: 'EUR' }, rate: 1 }
    : null
  const found = fromFacts ?? (inquiry.offerValue != null ? { money: inquiry.offerValue, rate: null } : null) ?? legacy
  if (found == null) return null
  const deposit = inquiry.deposit
  const depositRate = deposit != null && upper(deposit.currency) === upper(found.money.currency) ? deposit.eurRate : null
  return { money: found.money, rate: found.rate ?? depositRate }
}

function emptyTotals(): ValueTotals {
  return { offersEurCents: 0, depositsEurCents: 0, offersNoRate: 0, depositsNoRate: 0 }
}

function addValue(totals: ValueTotals, inquiry: NumbersInquiry, stage: number) {
  if (stage >= OFFER_PRESENTED) {
    const offer = offerValueOf(inquiry)
    if (offer != null) {
      const eur = eurCents(offer.money, offer.rate)
      if (eur == null) totals.offersNoRate++
      else totals.offersEurCents += eur
    }
  }
  if (inquiry.depositPaidAt != null && inquiry.deposit != null) {
    const eur = eurCents(inquiry.deposit, inquiry.deposit.eurRate)
    if (eur == null) totals.depositsNoRate++
    else totals.depositsEurCents += eur
  }
}

function stageCounts(stages: number[]): number[] {
  return FUNNEL_STAGES.map((_, i) => stages.filter(s => s >= i).length)
}

const pct = (part: number, whole: number) => (whole === 0 ? null : Math.round((part / whole) * 100))

function breakdown(
  cohort: NumbersInquiry[],
  stages: Map<string, number>,
  groupOf: (inquiry: NumbersInquiry) => string,
): Map<string, GroupTotals> {
  const rows = new Map<string, GroupTotals>()
  for (const inquiry of cohort) {
    const key = groupOf(inquiry)
    const row = rows.get(key) ?? emptyGroup(key)
    const stage = stages.get(inquiry.id) ?? 0
    for (let i = 0; i <= stage; i++) row.counts[i]++
    addValue(row, inquiry, stage)
    rows.set(key, row)
  }
  return rows
}

const emptyGroup = (key: string): GroupTotals => ({ key, label: key, counts: FUNNEL_STAGES.map(() => 0), ...emptyTotals() })

/** The row with what the same group had in the previous period. */
function withPrevious(row: GroupTotals, before: Map<string, GroupTotals> | null): BreakdownRow {
  const was = before?.get(row.key)
  return {
    ...row,
    previous: before == null ? null : {
      count:            was?.counts[0] ?? 0,
      offersEurCents:   was?.offersEurCents ?? 0,
      depositsEurCents: was?.depositsEurCents ?? 0,
    },
  }
}

const DAY_MS = 86_400_000
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`)
const daysFrom = (from: string, day: string) => Math.round((dayMs(day) - dayMs(from)) / DAY_MS)
const monthOf = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1

export function bucketSizeOf(from: string, to: string): BucketSize {
  const days = daysFrom(from, to) + 1
  return days <= 31 ? 'day' : days <= 182 ? 'week' : 'month'
}

/** Which bucket a day falls into, counted from the first day of its period. */
function bucketIndex(size: BucketSize, from: string, day: string): number {
  if (size === 'month') return monthOf(day) - monthOf(from)
  return Math.floor(daysFrom(from, day) / (size === 'week' ? 7 : 1))
}

function bucketDays(size: BucketSize, from: string, to: string, index: number): { from: string; to: string } {
  const earlier = (a: string, b: string) => (a < b ? a : b)
  if (size !== 'month') {
    const first = addDays(from, index * (size === 'week' ? 7 : 1))
    return { from: first, to: earlier(addDays(first, size === 'week' ? 6 : 0), to) }
  }
  const month = monthOf(from) + index
  const first = new Date(Date.UTC(Math.floor(month / 12), month % 12, 1)).toISOString().slice(0, 10)
  const last = new Date(Date.UTC(Math.floor(month / 12), month % 12 + 1, 0)).toISOString().slice(0, 10)
  return { from: index === 0 ? from : first, to: earlier(last, to) }
}

/** The days `from`–`to` cut into the buckets of the charts. */
export function bucketsOf(from: string, to: string): { size: BucketSize; ranges: { from: string; to: string }[] } {
  const size = bucketSizeOf(from, to)
  return { size, ranges: Array.from({ length: bucketIndex(size, from, to) + 1 }, (_, index) => bucketDays(size, from, to, index)) }
}

/**
 * The cohort bucket by bucket. `from` null (All time) starts at the first inquiry. A previous period
 * has the same number of days, so its buckets line up; a month more at its end counts into the last one.
 */
function series(
  cohort: NumbersInquiry[],
  stages: Map<string, number>,
  period: { from: string | null; to: string },
  before: { cohort: NumbersInquiry[]; from: string } | null,
): CohortNumbers['series'] {
  const start = period.from ?? cohort.map(i => warsawDayOf(i.createdAt)).sort()[0] ?? period.to
  const { size: bucket, ranges } = bucketsOf(start, period.to)
  const points: SeriesPoint[] = ranges.map(range => ({
    ...range,
    counts: FUNNEL_STAGES.map(() => 0),
    offersEurCents: 0,
    depositsEurCents: 0,
    previousNew: before == null ? null : 0,
  }))
  for (const inquiry of cohort) {
    const point = points[bucketIndex(bucket, start, warsawDayOf(inquiry.createdAt))]
    const stage = stages.get(inquiry.id) ?? 0
    for (let i = 0; i <= stage; i++) point.counts[i]++
    const totals = emptyTotals()
    addValue(totals, inquiry, stage)
    point.offersEurCents += totals.offersEurCents
    point.depositsEurCents += totals.depositsEurCents
  }
  for (const inquiry of before?.cohort ?? []) {
    const point = points[Math.min(bucketIndex(bucket, before!.from, warsawDayOf(inquiry.createdAt)), points.length - 1)]
    point.previousNew = (point.previousNew ?? 0) + 1
  }
  return { bucket, points }
}

/**
 * The numbers of the inquiries that came in during `period`, compared with `previous` (null: All
 * time, nothing to compare with). `inquiries` may hold more than both periods; the rest is ignored.
 */
export function computeNumbers(
  inquiries: NumbersInquiry[],
  period: { from: string | null; to: string },
  previous: { from: string; to: string } | null,
): CohortNumbers {
  const cohort = inquiries.filter(i => inRange(i, period))
  const stages = new Map(cohort.map(i => [i.id, furthestStage(i)]))
  const counts = stageCounts([...stages.values()])
  const earlier = previous == null ? null : inquiries.filter(i => inRange(i, previous))
  const earlierStages = new Map((earlier ?? []).map(i => [i.id, furthestStage(i)]))
  const before = earlier == null ? null : stageCounts([...earlierStages.values()])

  const funnel = FUNNEL_STAGES.map(({ key, label }, i) => ({
    key,
    label,
    count:         counts[i],
    previous:      before?.[i] ?? null,
    changePct:     before == null ? null : pct(counts[i] - before[i], before[i]),
    conversionPct: i === 0 ? null : pct(counts[i], counts[i - 1]),
    previousConversionPct: i === 0 || before == null ? null : pct(before[i], before[i - 1]),
  }))

  const value = emptyTotals()
  for (const inquiry of cohort) addValue(value, inquiry, stages.get(inquiry.id) ?? 0)
  const previousValue = earlier == null ? null : emptyTotals()
  if (previousValue != null) for (const inquiry of earlier ?? []) addValue(previousValue, inquiry, earlierStages.get(inquiry.id) ?? 0)

  const locations = breakdown(cohort, stages, locationOf)
  const locationsBefore = earlier == null ? null : breakdown(earlier, earlierStages, locationOf)
  const byLocation = [...locations.values()]
    .sort((a, b) =>
      Number(a.key === UNKNOWN_LOCATION) - Number(b.key === UNKNOWN_LOCATION)
      || b.counts[0] - a.counts[0]
      || a.label.localeCompare(b.label))
    .map(row => withPrevious(row, locationsBefore))

  const lengths = breakdown(cohort, stages, lengthOf)
  const lengthsBefore = earlier == null ? null : breakdown(earlier, earlierStages, lengthOf)
  const byLength = TRIP_LENGTH_GROUPS.map(({ key, label }) => withPrevious({ ...(lengths.get(key) ?? emptyGroup(key)), label }, lengthsBefore))

  return {
    funnel, value, previousValue, byLocation, byLength,
    series: series(cohort, stages, period, earlier == null || previous == null ? null : { cohort: earlier, from: previous.from }),
  }
}
