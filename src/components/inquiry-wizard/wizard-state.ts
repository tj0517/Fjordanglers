/**
 * The three-step inquiry form's state, its per-step validation and the `brief` it produces
 * (FA-1.55). No React and no DOM here, so every rule below is testable on its own.
 *
 * The browser is not trusted with any of it: the same brief is validated again by
 * `briefSchema` on the server, and the old columns (`requested_dates`, `party_size`,
 * `trip_length`, `message`) are derived there from the validated brief, not from what this
 * file sends. These checks exist to stop a visitor wasting a round trip, nothing more.
 */

import { stepFields, type StepField } from '@/lib/forms/form-steps'
import {
  DATES_MODES as DATES_MODE_VALUES,
  MAX_BRIEF_DAYS,
  PRIORITIES as PRIORITY_VALUES,
  type Brief,
  type DatesMode,
  type Priority,
} from '@/lib/inquiries/brief'
import { MAX_SPECIES, WADING_LEVELS, type WadingLevel } from '@/lib/forms/form-texts'

export type WizardStep = 1 | 2 | 3
/** A question of the inquiry form (the step map's `inquiry_form` keys). */
export type InquiryQuestion = StepField<'inquiry_form'>

export interface WizardAnswers {
  datesMode:  DatesMode
  /** `YYYY-MM-DD`, `exact` only. */
  dateFrom:   string
  /**
   * `exact` on a page that picks separate days (design pass 2): the days picked, ascending.
   * `dateFrom` is then the first of them and `days` their count.
   */
  dates:      string[]
  /** `YYYY-MM`, `flexible` only. */
  flexMonth:  string
  days:       number
  anglers:    number
  nonAnglers: number
  skillLevel: number | null
  priority:   Priority | null
  /** Design pass 2, batch 10: "How do you feel about wading and walking?" — optional. */
  wading:     WadingLevel | null
  /** Its "Anything your guide should know?" note — optional. */
  wadingNote: string
  /** "What would you like to catch?" — the species picked, by name; optional. */
  species:    string[]
  /** "No preference" (never together with `species`). */
  speciesAny: boolean
  /** `fixed` pages — the angler confirmed the price on the page. */
  budgetAck:  boolean
  /** `custom` pages — one of `budgetBandOptions`. */
  budgetBand: string | null
  firstName:  string
  lastName:   string
  email:      string
  country:    string
  phone:      string
  /** "Anything else" — free text, optional. */
  extra:      string
}

/** What the page the form sits on decides about the form's own questions. */
export interface WizardPageRules {
  offerMode: 'fixed' | 'custom'
  minDays:   number
  maxDays:   number | null
  /** Whether step 2 asks the budget question at all — false when the page has no price to show. */
  asksBudget: boolean
  /**
   * Design pass 2: the calendar picks separate days (a day-trip page — one day, or e.g. two days
   * apart) instead of a first-to-last range. Optional: an offer page leaves it unset (a range).
   */
  pickDays?: boolean
}

export function initialAnswers(rules: Pick<WizardPageRules, 'minDays'>): WizardAnswers {
  return {
    datesMode:  'flexible',
    dateFrom:   '',
    dates:      [],
    flexMonth:  '',
    days:       Math.max(1, rules.minDays),
    anglers:    2,
    nonAnglers: 0,
    skillLevel: null,
    priority:   null,
    wading:     null,
    wadingNote: '',
    species:    [],
    speciesAny: false,
    budgetAck:  false,
    budgetBand: null,
    firstName:  '',
    lastName:   '',
    email:      '',
    country:    '',
    phone:      '',
    extra:      '',
  }
}

// ─── Dates ────────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000

function utcOf(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
}

/** `YYYY-MM-DD` for today in UTC — the floor of the date picker. */
function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/** The twelve months from this one, for the "flexible" picker. */
export function nextMonths(count: number, now: Date = new Date()): { value: string; label: string }[] {
  const months: { value: string; label: string }[] = []
  for (let i = 0; i < count; i++) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1))
    months.push({
      value: date.toISOString().slice(0, 7),
      label: date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    })
  }
  return months
}

/** The last day of fishing, when the angler gave a start date and more than one day. */
function lastDay(dateFrom: string, days: number): string | undefined {
  if (days <= 1) return undefined
  return new Date(utcOf(dateFrom) + (days - 1) * DAY_MS).toISOString().slice(0, 10)
}

// ─── Validation, step by step ─────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Field name → what is wrong with it, for the step the angler is on. An empty object means
 * the step may be left. Messages are shown next to the field, so they say what to do.
 */
export type WizardErrors = Partial<Record<keyof WizardAnswers, string>>

/**
 * The answers each question of the inquiry form stands for — the error keys a question shows. Which
 * question is on which step is the site's one step map (lib/forms/form-steps, `inquiry_form`);
 * `option` is the page's "Pick your trip", checked by the page (OfferChoice) itself.
 */
export const QUESTION_KEYS = {
  option:   [],
  when:     ['dateFrom', 'flexMonth'],
  days:     ['days'],
  party:    ['anglers'],
  skill:    ['skillLevel'],
  priority: ['priority'],
  wading:   [],
  species:  [],
  price:    ['budgetAck', 'budgetBand'],
  name:     ['firstName', 'lastName'],
  email:    ['email'],
  country:  ['country'],
  phone:    [],
  extra:    [],
} as const satisfies Record<InquiryQuestion, readonly (keyof WizardAnswers)[]>

/** The error keys of a step, in display order (the step map's question order). */
function stepKeys(step: WizardStep): readonly (keyof WizardAnswers)[] {
  return stepFields('inquiry_form', step - 1).flatMap(question => QUESTION_KEYS[question])
}

/** Errors of the questions on `step` only (the step map decides which those are). */
export function validateStep(
  step: WizardStep,
  a: WizardAnswers,
  rules: WizardPageRules,
  now: Date = new Date(),
): WizardErrors {
  const all = validateAll(a, rules, now)
  const errors: WizardErrors = {}
  for (const key of stepKeys(step)) if (all[key] != null) errors[key] = all[key]
  return errors
}

/** Every question's error, whatever step it is on. */
function validateAll(a: WizardAnswers, rules: WizardPageRules, now: Date): WizardErrors {
  const errors: WizardErrors = {}

  {
    if (a.datesMode === 'exact' && rules.pickDays === true) {
      if (a.dates.length === 0) errors.dateFrom = 'Pick at least one day of fishing.'
      else if (a.dates[0]! < todayIso(now)) errors.dateFrom = 'That day is in the past.'
    } else if (a.datesMode === 'exact') {
      if (a.dateFrom === '') errors.dateFrom = 'Pick the first day of fishing.'
      else if (a.dateFrom < todayIso(now)) errors.dateFrom = 'That day is in the past.'
    } else if (a.flexMonth === '') {
      errors.flexMonth = 'Pick a month.'
    }

    // The page's own `maxDays` is a hint ("usually 1–3 days"), not a wall: a longer trip is
    // a normal inquiry, priced on request. Only the brief's hard cap is enforced here.
    if (a.days < rules.minDays) {
      errors.days = `This trip runs for at least ${rules.minDays} day${rules.minDays === 1 ? '' : 's'}.`
    } else if (a.days > MAX_BRIEF_DAYS) {
      errors.days = `Ask us directly for more than ${MAX_BRIEF_DAYS} days.`
    }
    if (a.anglers < 1) errors.anglers = 'At least one angler.'
  }

  {
    if (a.skillLevel == null) errors.skillLevel = 'Pick the line that fits you best.'
    if (a.priority == null)   errors.priority   = 'Pick what matters most.'
    if (rules.asksBudget) {
      if (rules.offerMode === 'fixed' && !a.budgetAck) {
        errors.budgetAck = 'Confirm the price so we only send you offers you want.'
      }
      if (rules.offerMode === 'custom' && a.budgetBand == null) {
        errors.budgetBand = 'Pick the range you are planning for.'
      }
    }
  }

  {
    if (a.firstName.trim() === '') errors.firstName = 'Your first name.'
    if (a.lastName.trim()  === '') errors.lastName  = 'Your last name.'
    if (!EMAIL_RE.test(a.email.trim())) errors.email = 'An address we can send the offer to.'
    if (a.country === '') errors.country = 'Where you are travelling from.'
  }

  return errors
}

/**
 * The questions of each step in the order they are rendered — what "first" means when a
 * step has several errors. A key that never fails on a given page (the budget question the
 * page does not ask) is simply never in the error map.
 */
const FIELD_ORDER: Record<WizardStep, readonly (keyof WizardAnswers)[]> = { 1: stepKeys(1), 2: stepKeys(2), 3: stepKeys(3) }

/** The first question of `step`, in display order, that has an error — or null if none. */
export function firstInvalidField(step: WizardStep, errors: WizardErrors): keyof WizardAnswers | null {
  return FIELD_ORDER[step].find(field => errors[field] != null) ?? null
}

// ─── The brief ────────────────────────────────────────────────────────────────

/**
 * The answers as the `brief` the API stores. Only keys the page actually asked about are
 * included: `budget_ack` on a `fixed` page, `budget_band` on a `custom` one, and neither
 * when the page has no price to anchor the question to. An unknown key here would be a 400
 * (`briefSchema` is `.strict()`), which is the point — the two files cannot drift apart
 * silently.
 */
export function briefFromAnswers(a: WizardAnswers, rules: WizardPageRules): Brief {
  const picked = a.datesMode === 'exact' && rules.pickDays === true
  const last = a.dates[a.dates.length - 1]
  const dates = picked
    ? { dates_mode: 'exact' as const, date_from: a.dates[0]!, ...(a.dates.length > 1 && last != null ? { date_to: last } : {}), dates: [...a.dates] }
    : a.datesMode === 'exact'
    ? { dates_mode: 'exact' as const, date_from: a.dateFrom, ...(lastDay(a.dateFrom, a.days) != null ? { date_to: lastDay(a.dateFrom, a.days)! } : {}) }
    : { dates_mode: 'flexible' as const, flex_month: a.flexMonth }

  const budget = !rules.asksBudget
    ? {}
    : rules.offerMode === 'fixed'
      ? { budget_ack: a.budgetAck }
      : (a.budgetBand != null ? { budget_band: a.budgetBand } : {})

  return {
    ...dates,
    days:        picked ? a.dates.length : a.days,
    anglers:     a.anglers,
    non_anglers: a.nonAnglers,
    skill_level: a.skillLevel ?? 1,
    priority:    a.priority ?? 'learning',
    ...(a.wading != null ? { wading: a.wading } : {}),
    ...(a.wadingNote.trim() !== '' ? { wading_note: a.wadingNote.trim().slice(0, 500) } : {}),
    ...(a.speciesAny ? { species_any: true as const } : a.species.length > 0 ? { species: a.species.slice(0, MAX_SPECIES) } : {}),
    ...budget,
  }
}

// ─── Keeping the answers across steps ─────────────────────────────────────────

const STORAGE_PREFIX = 'fa.inquiry-wizard.v1.'

export function storageKey(experiencePageId: string): string {
  return `${STORAGE_PREFIX}${experiencePageId}`
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function strOrNull(value: unknown, fallback: string | null): string | null {
  return typeof value === 'string' ? value : value === null ? null : fallback
}

function int(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : fallback
}

function intOrNull(value: unknown, fallback: number | null): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : value === null ? null : fallback
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

function oneOfOrNull<T extends string>(value: unknown, allowed: readonly T[], fallback: T | null): T | null {
  if (value === null) return null
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

/**
 * `sessionStorage` throws outright in some browsers (a blocked third-party context, Safari's
 * private mode under pressure) — not just "returns null". Every access here is wrapped, and
 * a failure means the form keeps its in-memory state and forgets it on reload. Losing the
 * convenience is acceptable; losing the form is not.
 */
export function loadAnswers(experiencePageId: string, fallback: WizardAnswers): WizardAnswers {
  try {
    const raw = window.sessionStorage.getItem(storageKey(experiencePageId))
    if (raw == null) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return fallback

    // Field by field, with the type checked on each one: a stored shape from an older
    // version of the form must not be able to put a string where a number belongs, and a
    // cast ("it is a WizardAnswers because it was one when we wrote it") would let it.
    const v = parsed as Record<string, unknown>
    return {
      datesMode:  oneOf(v.datesMode, DATES_MODE_VALUES, fallback.datesMode),
      dateFrom:   str(v.dateFrom, fallback.dateFrom),
      dates:      Array.isArray(v.dates) && v.dates.every(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
        ? [...new Set(v.dates as string[])].sort().slice(0, MAX_BRIEF_DAYS)
        : fallback.dates,
      flexMonth:  str(v.flexMonth, fallback.flexMonth),
      days:       int(v.days, fallback.days),
      anglers:    int(v.anglers, fallback.anglers),
      nonAnglers: int(v.nonAnglers, fallback.nonAnglers),
      skillLevel: intOrNull(v.skillLevel, fallback.skillLevel),
      priority:   oneOfOrNull(v.priority, PRIORITY_VALUES, fallback.priority),
      wading:     oneOfOrNull(v.wading, WADING_LEVELS, fallback.wading),
      wadingNote: str(v.wadingNote, fallback.wadingNote),
      species:    Array.isArray(v.species) && v.species.every(s => typeof s === 'string')
        ? [...new Set(v.species as string[])].slice(0, MAX_SPECIES)
        : fallback.species,
      speciesAny: bool(v.speciesAny, fallback.speciesAny),
      budgetAck:  bool(v.budgetAck, fallback.budgetAck),
      budgetBand: strOrNull(v.budgetBand, fallback.budgetBand),
      firstName:  str(v.firstName, fallback.firstName),
      lastName:   str(v.lastName, fallback.lastName),
      email:      str(v.email, fallback.email),
      country:    str(v.country, fallback.country),
      phone:      str(v.phone, fallback.phone),
      extra:      str(v.extra, fallback.extra),
    }
  } catch {
    return fallback
  }
}

export function saveAnswers(experiencePageId: string, answers: WizardAnswers): void {
  try {
    window.sessionStorage.setItem(storageKey(experiencePageId), JSON.stringify(answers))
  } catch {
    // Storage full, disabled or throwing — the form carries on from memory.
  }
}

/**
 * Called the moment a submit succeeds. The stored copy holds an e-mail, a name and possibly
 * a phone number; once the inquiry is in, there is no reason for any of it to stay in the
 * browser (task security note, FA-1.55).
 */
export function clearAnswers(experiencePageId: string): void {
  try {
    window.sessionStorage.removeItem(storageKey(experiencePageId))
  } catch {
    // Nothing to do: the data is gone from the page either way when the tab closes.
  }
}
