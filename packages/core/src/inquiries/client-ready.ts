/**
 * Is a paid client ready to be shown to their guide (FA-A.34) — the rules, without the database.
 *
 * A client needs three things: an assigned guide; confirmed dates, or the "no dates" exception of a
 * voucher; and the guide's amount, confirmed for this very assignment. Every change of guide is a new
 * assignment (`inquiries.guide_assignment_no`), also back to an earlier guide, so the amount has to be
 * confirmed again. Dates confirmed after the exception end it. A trip completed before "Opieka" shipped
 * is never shown and misses nothing.
 *
 * What the panel marks red and what a guide may see (./guide-clients) both come from missingFor().
 */
import { parsePrice } from '@fa/db/shared/guides/price-form'
import { tripDatesText } from '../offers/text'
import type { TripDates } from './care'
import { parseIsoDateStrict } from './dates'
import type { DepositCurrency } from './deposit'
import { canonicalStatus } from './state'

/** In the order they are shown and filled in: the amount needs the guide first. */
export type MissingItem = 'guide' | 'dates' | 'amount'

export const MISSING_LABELS: Record<MissingItem, string> = {
  guide:  'No guide assigned',
  dates:  'Confirm dates',
  amount: 'Set guide amount',
}

/** The columns the rule needs, as the database returns them; the same in every read. */
export const READY_COLUMNS = `
  status, assigned_guide_id, guide_assignment_no,
  care:inquiry_care(predates_care, trip_start, trip_end),
  terms:inquiry_guide_terms(no_dates_at, amount_cents, currency, lines, amount_assignment_no)
` as const

export interface ReadyRow {
  status:              string
  assigned_guide_id:   string | null
  guide_assignment_no: number
  care:  { predates_care: boolean; trip_start: string | null; trip_end: string | null } | null
  terms: { no_dates_at: string | null; amount_cents: number | null; currency: string | null; lines: unknown; amount_assignment_no: number | null } | null
}

/** A trip these marks are about: paid, or completed after "Opieka" shipped. The database refuses the rest. */
export function isReadyTrip(row: ReadyRow): boolean {
  const phase = canonicalStatus(row.status)
  return phase === 'paid' || (phase === 'completed' && row.care?.predates_care !== true)
}

export function confirmedDates(row: ReadyRow): TripDates | null {
  return row.care?.trip_start != null && row.care.trip_end != null ? { start: row.care.trip_start, end: row.care.trip_end } : null
}

/** The "no dates" exception counts only while there are no confirmed dates. */
export function hasNoDatesException(row: ReadyRow): boolean {
  return confirmedDates(row) == null && row.terms?.no_dates_at != null
}

export interface GuideAmountLine { name: string; cents: number }
export interface GuideAmount { cents: number; currency: string; lines: GuideAmountLine[] }

/** The amount as last saved, whichever assignment it was for. */
export function savedAmount(row: ReadyRow): GuideAmount | null {
  const { amount_cents: cents, currency, lines } = row.terms ?? {}
  if (cents == null || currency == null) return null
  // The database keeps every line as exactly { name, cents }.
  return { cents, currency, lines: (Array.isArray(lines) ? lines as GuideAmountLine[] : []).map(({ name, cents: c }) => ({ name, cents: c })) }
}

/** The amount confirmed for the current assignment; null when nobody confirmed it for this one. */
export function confirmedAmount(row: ReadyRow): GuideAmount | null {
  return row.assigned_guide_id != null && row.terms?.amount_assignment_no === row.guide_assignment_no ? savedAmount(row) : null
}

/** What stops this client from being shown to the guide. Empty also for a trip the marks are not about. */
export function missingFor(row: ReadyRow): MissingItem[] {
  if (!isReadyTrip(row)) return []
  const missing: MissingItem[] = []
  if (row.assigned_guide_id == null) missing.push('guide')
  if (confirmedDates(row) == null && !hasNoDatesException(row)) missing.push('dates')
  if (confirmedAmount(row) == null) missing.push('amount')
  return missing
}

// ─── Texts ────────────────────────────────────────────────────────────────────

/** "EUR 2 000", "EUR 1 250.50"; the spaces do not break. */
export function guideAmountText(cents: number, currency: string): string {
  const [whole, rest] = [Math.trunc(cents / 100), cents % 100]
  const grouped = String(whole).replace(/\B(?=(\d{3})+$)/g, '\u00a0')
  return `${currency}\u00a0${grouped}${rest === 0 ? '' : `.${String(rest).padStart(2, '0')}`}`
}

/** What the client asked for, in their words: real dates as one range, anything else as written. */
export function askedDatesText(requested: readonly string[] | null | undefined): string | null {
  const asked = (requested ?? []).map(d => d.trim()).filter(d => d !== '')
  if (asked.length === 0) return null
  if (!asked.every(parseIsoDateStrict)) return asked.join(', ')
  const sorted = [...asked].sort()
  return tripDatesText(sorted[0], sorted[sorted.length - 1])
}

// ─── The amount as a person types it ──────────────────────────────────────────

export interface GuideAmountForm {
  amount:   string
  currency: DepositCurrency
  lines:    { name: string; amount: string }[]
}

type AmountCheck = { ok: true; value: GuideAmount } | { ok: false; message: string }

/** The form and the server read the same text the same way. A line left empty is not a line. */
export function readGuideAmount(form: GuideAmountForm): AmountCheck {
  const refuse = (message: string): AmountCheck => ({ ok: false, message })
  const cents = parsePrice(form.amount)
  if (cents == null) return refuse('Enter an amount like 2000 or 2000.50.')
  const lines: GuideAmountLine[] = []
  for (const line of form.lines) {
    const name = line.name.trim()
    if (name === '' && line.amount.trim() === '') continue
    if (name === '') return refuse('Every line needs a name.')
    const lineCents = parsePrice(line.amount)
    if (lineCents == null) return refuse(`${name}: enter an amount like 400 or 400.50.`)
    lines.push({ name, cents: lineCents })
  }
  const sum = lines.reduce((total, line) => total + line.cents, 0)
  if (lines.length > 0 && sum !== cents) {
    return refuse(`The lines add up to ${guideAmountText(sum, form.currency)}, the amount is ${guideAmountText(cents, form.currency)}`)
  }
  return { ok: true, value: { cents, currency: form.currency, lines } }
}

// ─── The suggestion ───────────────────────────────────────────────────────────

export interface AmountSources {
  /** The amount confirmed before, for another assignment. */
  previous: GuideAmount | null
  /** The current offer's option. */
  offer:    { clientCents: number; guideCents: number | null; currency: string } | null
  deposit:  { cents: number; currency: string } | null
  /** The old panel's numbers. Both are in `currency`, whatever their columns are called. */
  deal:     { total: number | null; commission: number | null; currency: string }
}

/**
 * What stands in the field before a person confirms it; never saved by itself. The previous amount;
 * the guide's price of the offer; for older deals the price without our part: from the old numbers,
 * or, when the offer and the deposit are in another currency than those (New Zealand: NZD, the numbers
 * in USD), from the offer (tj 2026-12-23).
 */
export function suggestAmount({ previous, offer, deposit, deal }: AmountSources): GuideAmount | null {
  const only = (cents: number, currency: string): GuideAmount | null => (cents > 0 ? { cents, currency, lines: [] } : null)
  if (previous != null) return previous
  if (offer?.guideCents != null) return only(offer.guideCents, offer.currency)
  const fromOffer = offer != null && deposit?.currency === offer.currency ? only(offer.clientCents - deposit.cents, offer.currency) : null
  if (fromOffer != null && fromOffer.currency !== deal.currency) return fromOffer
  const fromDeal = deal.total != null && deal.commission != null
    ? only(Math.round(deal.total * 100) - Math.round(deal.commission * 100), deal.currency) : null
  return fromDeal ?? fromOffer
}
