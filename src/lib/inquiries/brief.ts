/**
 * `inquiries.brief` — the answers of the v2 three-step inquiry form (FA-1.55).
 *
 * The column is `jsonb` (FA-1.50), so the database promises nothing about its shape: this
 * file is the shape. The endpoint is public, so the schema is strict in both directions —
 * every enum, range and length is bounded, and an **unknown key is rejected** (`.strict()`)
 * rather than stripped, because the value is stored 1:1 and a brief nobody validated would
 * be read later as if someone had.
 *
 * The keys are the ones fixed in docs/proposals/2026-10-05-experience-offer-centric.md §2
 * ("Co z `inquiries`"), with one addition: `budget_band` carries its currency inside the
 * string (`"EUR:140000-230000"`) so a band stays readable without a second key.
 *
 * It also owns the mapping back onto the columns that existed before `brief`
 * (`requested_dates`, `party_size`, `trip_length`, `message`). That mapping runs on the
 * server, from the validated brief — never from whatever the client sent alongside it — so
 * the old columns and the brief can never disagree.
 *
 * Imported by the public API route, by the data layer and by the browser wizard: plain
 * TypeScript, no server-only imports — and no zod. The zod schema lives in `./brief-schema`,
 * which only the server imports, so zod stays out of the offer page's client JS (FA-1.92).
 */

import type { Brief } from './brief-schema'
import { formatCents } from '@/lib/format-price'
import { WADING_SUMMARY, type WadingLevel } from '@/lib/forms/form-texts'

export const DATES_MODES = ['exact', 'flexible'] as const
export const PRIORITIES  = ['trophy', 'numbers', 'learning', 'scenery'] as const
export const FITNESS     = ['low', 'mid', 'high'] as const

export type DatesMode = (typeof DATES_MODES)[number]
export type Priority  = (typeof PRIORITIES)[number]
type Fitness   = (typeof FITNESS)[number]

/**
 * The longest trip the form can describe. It is also what keeps `requested_dates` inside
 * the 30-entry cap of the API schema, because exact dates are expanded day by day.
 */
export const MAX_BRIEF_DAYS = 30

/** Mirrors the API schema's own ceiling on `party_size`. */
export const MAX_PEOPLE = 20

export type { Brief } from './brief-schema'

// ─── Dates ────────────────────────────────────────────────────────────────────

function utcOf(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
}

const DAY_MS = 86_400_000

export function daysBetween(from: string, to: string): number {
  return Math.round((utcOf(to) - utcOf(from)) / DAY_MS)
}

function addDays(iso: string, n: number): string {
  return new Date(utcOf(iso) + n * DAY_MS).toISOString().slice(0, 10)
}

/**
 * Every day the angler asked for, so the existing blocked-date check and the FA
 * notification see the same list a v1 form would have produced by clicking those days.
 *
 * `flexible` has no days to list: the month lives in the brief and in the message, and
 * inventing "1 March" here would read as a commitment the angler never made.
 */
export function requestedDatesFromBrief(brief: Brief): string[] {
  if (brief.dates_mode !== 'exact' || brief.date_from == null) return []
  // Separate days (design pass 2): exactly the days picked, not the span between them.
  if (brief.dates != null) return [...brief.dates]
  const last = brief.date_to ?? addDays(brief.date_from, Math.min(brief.days, MAX_BRIEF_DAYS) - 1)
  const span = Math.min(daysBetween(brief.date_from, last), MAX_BRIEF_DAYS - 1)
  if (span < 0) return [brief.date_from]
  return Array.from({ length: span + 1 }, (_, i) => addDays(brief.date_from!, i))
}

/** The buckets `inquiries.trip_length` has always used. */
export function tripLengthFromBrief(brief: Brief): '1' | '2-3' | '4-7' | '7+' {
  if (brief.days <= 1) return '1'
  if (brief.days <= 3) return '2-3'
  if (brief.days <= 7) return '4-7'
  return '7+'
}

/**
 * `party_size` is what prices and guide capacity are counted in, so it is the number of
 * **anglers**. Companions are not dropped — they are a line of the message summary and a
 * key of the brief.
 */
export function partySizeFromBrief(brief: Brief): number {
  return brief.anglers
}

// ─── Reading a brief out loud ─────────────────────────────────────────────────

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function monthLabel(isoMonthValue: string): string {
  const index = Number(isoMonthValue.slice(5, 7)) - 1
  return `${MONTHS[index] ?? isoMonthValue.slice(5, 7)} ${isoMonthValue.slice(0, 4)}`
}

function dateLabel(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ''} ${iso.slice(0, 4)}`.replace(/\s+/g, ' ').trim()
}

/** What each level means in terms of what the angler can actually do on the water. */
export const SKILL_LEVELS: readonly { level: number; title: string; description: string }[] = [
  { level: 1, title: 'First time',   description: 'I have never fly-fished — teach me from the first cast.' },
  { level: 2, title: 'Beginner',     description: 'I can cast a short line on a good day, but I miss most fish.' },
  { level: 3, title: 'Intermediate', description: 'I cast 15 m, fish a dry fly on a drift and land what I hook.' },
  { level: 4, title: 'Experienced',  description: 'I read water myself, change tactics and cast in wind.' },
  { level: 5, title: 'Expert',       description: 'I guide myself or fish demanding water abroad every season.' },
]

export const PRIORITY_LABELS: Record<Priority, string> = {
  trophy:  'One big fish, even if it is the only one',
  numbers: 'A good number of fish in the day',
  learning: 'Learning — I want to fish better afterwards',
  scenery: 'The place itself, the fishing second',
}

/** How an inquiry from before batch 10 reads its `fitness` answer. */
const FITNESS_LABELS: Record<Fitness, string> = {
  low:  'I would rather stay near the vehicle or the boat',
  mid:  'A few kilometres of walking is fine',
  high: 'Walk me in — rough ground and a long day are the point',
}

/** The band as the angler saw it on the page: "under €1,400", "€1,400–€2,300", "over €3,200". */
export function budgetBandLabel(band: string): string {
  const [currency, range] = band.split(':')
  if (currency == null || range == null) return band
  if (range.endsWith('+')) {
    return `over ${formatCents(Number(range.slice(0, -1)), currency)}`
  }
  const [from, to] = range.split('-')
  if (from == null || to == null) return band
  return Number(from) === 0
    ? `under ${formatCents(Number(to), currency)}`
    : `${formatCents(Number(from), currency)}–${formatCents(Number(to), currency)}`
}

/**
 * The brief as lines a person reads — the FA notification, `inquiries.message` and the
 * block the AI agent is given (FA-1.46) all print the same text, so nobody is working from
 * a different version of the answers.
 */
export function briefSummaryLines(brief: Brief): string[] {
  return summaryLines(brief, { budget: true })
}

/**
 * The brief as the guide reads it on the request page (FA-M.04, tj D2 a): the same lines
 * without the budget ones. The angler's budget already carries FA's fee, and the guide prices
 * the trip — what guides see about money is decided in FA-M.07.
 */
export function guideBriefSummaryLines(brief: Brief): string[] {
  return summaryLines(brief, { budget: false })
}

/**
 * When the angler wants to fish, as one phrase — the brief's "When:" line, and (design pass 2) the
 * days in the header of an inquiry's card in /admin: separate days listed, a span as from – to, a
 * flexible month with its day count.
 */
export function briefWhen(brief: Brief): string {
  const separate = brief.dates != null && brief.dates.length > 1 && daysBetween(brief.dates[0]!, brief.dates[brief.dates.length - 1]!) + 1 !== brief.dates.length
  const when = brief.dates_mode === 'exact' && separate
    ? `${brief.dates!.map(dateLabel).join(', ')} (${brief.days} day(s) fishing)`
    : brief.dates_mode === 'exact'
    ? (brief.date_from == null
        ? `${brief.days} day(s), dates to confirm`
        : brief.date_to != null && brief.date_to !== brief.date_from
          ? `${dateLabel(brief.date_from)} – ${dateLabel(brief.date_to)} (${brief.days} day(s) fishing)`
          : `${dateLabel(brief.date_from)} (${brief.days} day(s) fishing)`)
    : `flexible — ${brief.flex_month == null ? 'month to confirm' : monthLabel(brief.flex_month)} (${brief.days} day(s) fishing)`
  return when
}

function summaryLines(brief: Brief, opts: { budget: boolean }): string[] {
  const when = briefWhen(brief)
  const skill = SKILL_LEVELS.find(s => s.level === brief.skill_level)

  const lines = [
    `When: ${when}`,
    `Party: ${brief.anglers} angler(s)${brief.non_anglers > 0 ? `, ${brief.non_anglers} non-angler(s)` : ''}`,
    `Skill level: ${brief.skill_level}/5${skill != null ? ` — ${skill.title}: ${skill.description}` : ''}`,
    `Priority: ${PRIORITY_LABELS[brief.priority]}`,
  ]
  // Inquiries from before design pass 2 batch 10 carry these two; newer ones the answers below.
  if (brief.fitness != null) lines.push(`Fitness: ${FITNESS_LABELS[brief.fitness]}`)
  if (brief.wading_ok != null) lines.push(`Wading: ${brief.wading_ok ? 'yes, happy to wade' : 'prefers not to wade'}`)
  lines.push(...wadingSpeciesLines(brief))

  if (!opts.budget) return lines

  if (brief.budget_band != null) lines.push(`Budget band: ${budgetBandLabel(brief.budget_band)}`)
  if (brief.budget_ack === true) lines.push('Budget: confirmed the price shown on the page')
  if (brief.budget_ack === false) lines.push('Budget: did not confirm the price shown on the page')

  return lines
}

/**
 * Design pass 2, batch 10: the wading and species answers as FA reads them — "Wading: some wading
 * fine", "Guide should know: bad knee", "Species: Brown trout, Arctic char" / "Species: no
 * preference". The brief's summary and the message of a form with no brief ("Plan your trip", "Get
 * my suggestion") use the same lines. Nothing answered → no line.
 */
export function wadingSpeciesLines(a: { wading?: WadingLevel | null; wading_note?: string | null; species?: readonly string[] | null; species_any?: boolean | null }): string[] {
  const lines: string[] = []
  if (a.wading != null) lines.push(`Wading: ${WADING_SUMMARY[a.wading]}`)
  const note = a.wading_note?.trim() ?? ''
  if (note !== '') lines.push(`Guide should know: ${note}`)
  if (a.species_any === true) lines.push('Species: no preference')
  else if (a.species != null && a.species.length > 0) lines.push(`Species: ${a.species.join(', ')}`)
  return lines
}

/** The heading the summary sits under, in the message and in the agent's input block. */
export const BRIEF_BLOCK_HEADING = 'Answers from the inquiry form'

/** The exact line `composeBriefMessage` writes, and the one `anglerTextFromMessage` cuts at. */
const BRIEF_BLOCK_MARKER = `— ${BRIEF_BLOCK_HEADING} —`

/**
 * What the angler actually typed, out of a stored `message` that also carries the summary.
 *
 * The AI block prints the brief from the brief itself, so without this the agent would read
 * the same answers twice — once as prose, once as a list.
 */
export function anglerTextFromMessage(message: string | null | undefined): string | null {
  if (message == null) return null
  const cut  = message.indexOf(BRIEF_BLOCK_MARKER)
  const typed = (cut === -1 ? message : message.slice(0, cut)).trim()
  return typed === '' ? null : typed
}

/**
 * `inquiries.message` for a v2 inquiry: what the angler typed, then the summary. Composed
 * on the server so the stored text cannot contradict the stored brief.
 */
export function composeBriefMessage(freeText: string | null | undefined, brief: Brief): string {
  const typed = freeText?.trim() ?? ''
  const summary = [BRIEF_BLOCK_MARKER, ...briefSummaryLines(brief)].join('\n')
  return typed === '' ? summary : `${typed}\n\n${summary}`
}

// ─── Budget bands for a `custom` page (tj 2026-10-07, option A) ───────────────

export type BudgetBandOption = { value: string; label: string }

/** Rounded to whole hundreds of the currency unit, so a band never reads like a quote. */
function roundToHundred(cents: number): number {
  return Math.round(cents / 10_000) * 10_000
}

/**
 * Four bands built from the page's own indicative range, in the page's currency: under the
 * first third, the two middle thirds, and over the top of the range. A page whose range is
 * missing or too narrow to cut gets no bands at all — and therefore no budget question —
 * rather than bands that contradict the price above them.
 */
export function budgetBandOptions(
  fromCents: number | null,
  toCents:   number | null,
  currency:  string,
): BudgetBandOption[] {
  if (fromCents == null || toCents == null || toCents <= fromCents) return []

  const span = toCents - fromCents
  const cut1 = roundToHundred(fromCents + span / 3)
  const cut2 = roundToHundred(fromCents + (span * 2) / 3)

  // Rounding can collapse two cuts onto one number on a narrow range; three bands then,
  // or two, is still honest. Duplicates are what would not be.
  const cuts = [...new Set([cut1, cut2, toCents])].filter(c => c > 0).sort((a, b) => a - b)
  if (cuts.length === 0) return []

  const bands: BudgetBandOption[] = []
  let lower = 0
  for (const cut of cuts) {
    if (cut === lower) continue
    const value = `${currency}:${lower}-${cut}`
    bands.push({ value, label: budgetBandLabel(value) })
    lower = cut
  }
  const top = `${currency}:${lower}+`
  bands.push({ value: top, label: budgetBandLabel(top) })

  return bands
}
