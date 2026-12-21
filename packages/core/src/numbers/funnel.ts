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
 */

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
export const TRIP_LENGTH_GROUPS: { key: TripLengthGroup; label: string }[] = [
  { key: 'day_trip',  label: 'Day trip' },
  { key: 'multi_day', label: 'Multi-day' },
  { key: 'unknown',   label: 'Unknown' },
]
export const UNKNOWN_LOCATION = 'Unknown'

export interface ValueTotals {
  offersEurCents:   number
  depositsEurCents: number
  /** Offers and deposits left out of the sums because no frozen rate is known. */
  offersNoRate:     number
  depositsNoRate:   number
}

export interface BreakdownRow extends ValueTotals {
  key:    string
  label:  string
  /** One count per FUNNEL_STAGES entry. */
  counts: number[]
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
}

export interface CohortNumbers {
  funnel:     FunnelRow[]
  value:      ValueTotals
  byLocation: BreakdownRow[]
  byLength:   BreakdownRow[]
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
function newestFacts(inquiry: NumbersInquiry, has: (facts: Record<string, unknown>) => boolean) {
  return [...inquiry.statusChanges]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .map(c => factsOf(c.facts))
    .find(has)
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)
const positiveInt = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null)
const positive = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null)

export function locationOf(inquiry: NumbersInquiry): string {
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
): Map<string, BreakdownRow> {
  const rows = new Map<string, BreakdownRow>()
  for (const inquiry of cohort) {
    const key = groupOf(inquiry)
    const row = rows.get(key) ?? { key, label: key, counts: FUNNEL_STAGES.map(() => 0), ...emptyTotals() }
    const stage = stages.get(inquiry.id) ?? 0
    for (let i = 0; i <= stage; i++) row.counts[i]++
    addValue(row, inquiry, stage)
    rows.set(key, row)
  }
  return rows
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
  const before = previous == null ? null : stageCounts(inquiries.filter(i => inRange(i, previous)).map(furthestStage))

  const funnel = FUNNEL_STAGES.map(({ key, label }, i) => ({
    key,
    label,
    count:         counts[i],
    previous:      before?.[i] ?? null,
    changePct:     before == null ? null : pct(counts[i] - before[i], before[i]),
    conversionPct: i === 0 ? null : pct(counts[i], counts[i - 1]),
  }))

  const value = emptyTotals()
  for (const inquiry of cohort) addValue(value, inquiry, stages.get(inquiry.id) ?? 0)

  const locations = breakdown(cohort, stages, locationOf)
  const byLocation = [...locations.values()].sort((a, b) =>
    Number(a.key === UNKNOWN_LOCATION) - Number(b.key === UNKNOWN_LOCATION)
    || b.counts[0] - a.counts[0]
    || a.label.localeCompare(b.label))

  const lengths = breakdown(cohort, stages, lengthOf)
  const byLength = TRIP_LENGTH_GROUPS.map(({ key, label }) => ({
    ...(lengths.get(key) ?? { key, counts: FUNNEL_STAGES.map(() => 0), ...emptyTotals() }),
    label,
  }))

  return { funnel, value, byLocation, byLength }
}
