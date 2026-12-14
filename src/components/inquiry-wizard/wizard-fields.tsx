'use client'

/**
 * The controls the inquiry form's steps are built from (FA-1.55): the question, the choice rows, the
 * switch, the ± counter, the text fields, the calendars and the month tiles.
 *
 * Design pass 2, batch 8 (tj 2026-12-09): drawn with the site's form fields (components/forms) — the
 * same label, field, pill, checkbox and calendar look as every other form on the site, here and in
 * the offer page's card (which uses the switch and the range calendar). Every control is still a
 * real `<input>` or `<button>`, and the 44 px touch target is the kit's.
 */

import { useId, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { LINE, MUTED, NAVY } from '@/components/site/ui'
import { Field, PhoneInput, PillPick, SmsConsentHint, TextArea, TextInput, fieldCss as css, phoneDescribedBy } from '@/components/forms/fields'
import { nextMonths } from './wizard-state'

/** Muted text — the hint under a question, "(optional)". */
export const mutedText = { color: MUTED }

const CAL_MUTED = { color: 'rgba(10,46,77,0.62)' }

export function Question({
  label,
  hint,
  error,
  field,
  children,
}: {
  label:    string
  hint?:    string
  error?:   string
  /** The `WizardErrors` key of this question — what the wizard looks for to scroll to it (FA-1.61). */
  field?:   string
  children: ReactNode
}) {
  const id = useId()
  return (
    <Field id={id} group label={label} hint={hint} error={error} field={field}>
      {children}
    </Field>
  )
}

/** Full-width choice rows (title + an optional line under it) — radios drawn as stacked pills. */
export function ChoiceRows<T extends string>({
  name,
  options,
  value,
  onChange,
  invalid = false,
}: {
  name:     string
  options:  readonly { value: T; title: string; description?: string }[]
  value:    T | null
  onChange: (value: T) => void
  invalid?: boolean
}) {
  return (
    <PillPick
      name={name}
      layout="stack"
      invalid={invalid}
      value={value}
      onChange={onChange}
      options={options.map(o => ({ value: o.value, label: o.title, description: o.description }))}
    />
  )
}

/**
 * A two-way (or three-way) switch — "exact dates / flexible" — as pills that share the row. Radios
 * under the paint, so the keyboard and screen readers get a real group.
 */
export function SegmentedControl({
  name,
  options,
  value,
  onChange,
  compact = false,
}: {
  name:     string
  options:  readonly { value: string; label: string }[]
  value:    string
  onChange: (value: string) => void
  /** The offer card's small version; the form uses the 44 px touch target. */
  compact?: boolean
}) {
  return <PillPick name={name} options={options} value={value} onChange={onChange} fill size={compact ? 'sm' : 'md'} />
}

/**
 * The ± counter (anglers, days): a field with square ± buttons; the number is a read-only output.
 * As wide as its question (tj 2026-12-13: anglers and days the same width) — place it directly in
 * the question, not in a wrapper that sizes it to its content.
 */
export function Counter({
  label,
  unit,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  label:  string
  /** One of what is counted, for the buttons' names: "One more angler" (tj 2026-12-13: singular). */
  unit:   string
  hint?:  string
  value:  number
  min:    number
  max:    number
  onChange: (value: number) => void
}) {
  const step = (delta: number) => onChange(Math.min(max, Math.max(min, value + delta)))

  return (
    <div className={css.counter}>
      <span className="text-[15px] font-semibold">
        {label}
        {hint != null && <span className="text-[12px] font-normal" style={mutedText}> {hint}</span>}
      </span>
      <span className="flex items-center gap-2.5">
        <CounterButton label={`One fewer ${unit}`} disabled={value <= min} onClick={() => step(-1)}>−</CounterButton>
        <output className="w-7 text-center text-[17px] font-bold tabular-nums">{value}</output>
        <CounterButton label={`One more ${unit}`} disabled={value >= max} onClick={() => step(1)}>+</CounterButton>
      </span>
    </div>
  )
}

function CounterButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label:    string
  disabled: boolean
  onClick:  () => void
  children: ReactNode
}) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={css.counterButton}>
      {children}
    </button>
  )
}

/** A labelled text field of the contact step: input, phone or textarea. */
export function TextField({
  label,
  type = 'text',
  value,
  onChange,
  error,
  field,
  optional = false,
  autoComplete,
  inputMode,
  rows,
  min,
  hint,
}: {
  label:    string
  type?:    'text' | 'email' | 'tel' | 'date'
  value:    string
  onChange: (value: string) => void
  error?:   string
  /** The `WizardErrors` key of this field — what the wizard looks for to focus it (FA-1.61). */
  field?:   string
  optional?: boolean
  autoComplete?: string
  inputMode?: 'text' | 'email' | 'tel'
  /** Set to render a textarea instead of an input. */
  rows?: number
  /** `type="date"` only — the earliest day the picker offers. */
  min?: string
  /** A line under the label: why the question is asked. */
  hint?: string
}) {
  const id = useId()
  const describedBy = error != null ? `${id}-error` : undefined
  const shared = {
    id,
    value,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    invalid: error != null,
    describedBy,
    'data-field': field,
  }

  return (
    <Field id={id} label={label} optional={optional} error={error} hint={type === 'tel' ? <SmsConsentHint /> : undefined}>
      {rows != null
        ? <TextArea {...shared} rows={rows} />
        : type === 'tel'
        ? <PhoneInput {...shared} describedBy={phoneDescribedBy(id, error != null)} autoComplete={autoComplete} />
        : <TextInput {...shared} type={type} autoComplete={autoComplete} inputMode={inputMode} min={min} />}
    </Field>
  )
}

/** "Step 2 of 3" and the three bars under it. */
export function Progress({ step, total }: { step: number; total: number }) {
  return (
    <div>
      <p
        className="f-body mb-2 text-[12px] font-bold uppercase tracking-[0.12em]"
        style={{ color: MUTED }}
        data-testid="wizard-progress"
      >
        Step {step} of {total}
      </p>
      <div className="flex gap-1" aria-hidden>
        {/* A spread, so this tree stays free of any Supabase-looking query call. */}
        {[...new Array(total)].map((_, i) => (
          <div
            key={i}
            className="h-1.5 flex-1 rounded-full"
            style={{ background: i < step ? NAVY : LINE }}
          />
        ))}
      </div>
    </div>
  )
}

// ─── Dates, in the site's own calendar ────────────────────────────────────────

const DAY_MS = 86_400_000

function isoOf(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10)
}

function utcOf(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
}

/** `YYYY-MM-DD` for today in UTC — the floor of every picker here. */
function todayIsoUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

function fmtDay(iso: string, withYear: boolean): string {
  return new Date(utcOf(iso)).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC',
  })
}

/** "Sat 14 Mar – Mon 16 Mar 2027 · 3 days" — what the range the angler picked means. */
export function rangeLabel(dateFrom: string, days: number): string {
  if (dateFrom === '') return ''
  const last = isoOf(utcOf(dateFrom) + (days - 1) * DAY_MS)
  const span = days === 1 ? fmtDay(dateFrom, true) : `${fmtDay(dateFrom, false)} – ${fmtDay(last, true)}`
  return `${span} · ${days} ${days === 1 ? 'day' : 'days'}`
}

/**
 * A range on one month grid, the way v1's widget picked days — first click is the first day
 * of fishing, the next click the last. The range is stored as `dateFrom` + `days`, the same
 * two answers the rest of the form already keeps, so nothing else learns a new shape.
 */
export function DateRangeCalendar({
  dateFrom,
  days,
  minDays,
  maxDays,
  onChange,
  onRangeComplete,
  compact = false,
}: {
  dateFrom: string
  days:     number
  minDays:  number
  maxDays:  number
  onChange: (dateFrom: string, days: number) => void
  /** Called after the second click, once a whole range is picked (the widget's pop-up closes on it). */
  onRangeComplete?: () => void
  /** The widget's smaller version. */
  compact?: boolean
}) {
  const today = todayIsoUtc()
  const [view, setView] = useState(() => {
    const base = dateFrom !== '' ? new Date(utcOf(dateFrom)) : new Date()
    return { year: base.getUTCFullYear(), month: base.getUTCMonth() }
  })
  const [pickingEnd, setPickingEnd] = useState(false)
  const [hover, setHover] = useState<string | null>(null)

  const from = dateFrom === '' ? null : dateFrom
  const to   = from == null ? null : isoOf(utcOf(from) + (days - 1) * DAY_MS)

  const move = (delta: number) => setView(v => {
    const d = new Date(Date.UTC(v.year, v.month + delta, 1))
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() }
  })

  const pick = (iso: string) => {
    if (from == null || !pickingEnd || iso < from) {
      onChange(iso, Math.max(1, minDays))
      setPickingEnd(true)
      return
    }
    const span = Math.round((utcOf(iso) - utcOf(from)) / DAY_MS) + 1
    onChange(from, Math.min(maxDays, Math.max(minDays, span)))
    setPickingEnd(false)
    onRangeComplete?.()
  }

  // While the second click is pending, the days under the pointer preview the range.
  const previewTo = pickingEnd && from != null && hover != null && hover >= from ? hover : to

  const first       = new Date(Date.UTC(view.year, view.month, 1))
  const offset      = (first.getUTCDay() + 6) % 7
  const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate()
  const cells: (number | null)[] = [...new Array<null>(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  const monthName = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const canGoBack = view.year > Number(today.slice(0, 4)) || (view.year === Number(today.slice(0, 4)) && view.month > Number(today.slice(5, 7)) - 1)

  return (
    <div className="select-none" data-testid="date-range-calendar" onMouseLeave={() => setHover(null)}>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => move(-1)} disabled={!canGoBack} aria-label="Previous month" className={css.calNav}>
          <ChevronLeft size={15} />
        </button>
        <span className={`font-semibold ${compact ? 'text-[13px]' : 'text-[14px]'}`} style={{ color: NAVY }}>{monthName}</span>
        <button type="button" onClick={() => move(1)} aria-label="Next month" className={css.calNav}>
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <div key={i} className={css.calWeekday}>{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-0.5" role="group" aria-label="Pick the first and the last day of fishing">
        {cells.map((day, i) => {
          if (day == null) return <div key={`e-${i}`} />
          const iso      = `${view.year}-${String(view.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          const past     = iso < today
          const isStart  = iso === from
          const isEnd    = previewTo != null && iso === previewTo && from != null
          const inRange  = from != null && previewTo != null && iso > from && iso < previewTo
          const edge     = isStart || isEnd
          return (
            <div
              key={iso}
              className={`flex justify-center ${inRange || (edge && from !== previewTo) ? css.calRange : ''}`}
              style={{
                borderRadius: isStart && from !== previewTo ? '10px 0 0 10px' : isEnd && from !== previewTo ? '0 10px 10px 0' : 0,
              }}
            >
              <button
                type="button"
                disabled={past}
                onClick={() => pick(iso)}
                onMouseEnter={() => setHover(iso)}
                aria-label={`${fmtDay(iso, true)}${isStart ? ' — first day' : isEnd ? ' — last day' : ''}`}
                aria-pressed={isStart || (isEnd && !pickingEnd)}
                data-on={edge ? 'true' : undefined}
                data-today={iso === today ? 'true' : undefined}
                className={`${css.calDay} ${compact ? 'h-8 w-8 text-[12px]' : 'h-10 w-10 text-[14px]'}`}
              >
                {day}
              </button>
            </div>
          )
        })}
      </div>

      <p className={`mt-2.5 ${compact ? 'text-[12px]' : 'text-[13px]'} font-medium`} style={from == null ? CAL_MUTED : { color: NAVY }} aria-live="polite" data-testid="date-range-label">
        {from == null
          ? 'Tap the first day of fishing, then the last.'
          : pickingEnd ? `From ${fmtDay(from, true)} — now tap the last day.` : rangeLabel(from, days)}
      </p>
    </div>
  )
}

/**
 * Design pass 2 (tj 2026-12-09) — the calendar of a day-trip page: each tap picks or drops one day,
 * so the angler gives one day, or several separate days ("two days of fishing, not in a row").
 * The days come back ascending; there is no first-to-last range and no minimum length here.
 */
function DayPickCalendar({
  dates,
  onChange,
}: {
  dates:    readonly string[]
  onChange: (dates: string[]) => void
}) {
  const today = todayIsoUtc()
  const [view, setView] = useState(() => {
    const base = dates.length > 0 ? new Date(utcOf(dates[0]!)) : new Date()
    return { year: base.getUTCFullYear(), month: base.getUTCMonth() }
  })
  const picked = new Set(dates)

  const move = (delta: number) => setView(v => {
    const d = new Date(Date.UTC(v.year, v.month + delta, 1))
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() }
  })
  const toggle = (iso: string) => {
    const next = new Set(picked)
    if (next.has(iso)) next.delete(iso)
    else next.add(iso)
    onChange([...next].sort())
  }

  const first       = new Date(Date.UTC(view.year, view.month, 1))
  const offset      = (first.getUTCDay() + 6) % 7
  const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate()
  const cells: (number | null)[] = [...new Array<null>(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  const monthName = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const canGoBack = view.year > Number(today.slice(0, 4)) || (view.year === Number(today.slice(0, 4)) && view.month > Number(today.slice(5, 7)) - 1)

  return (
    <div className="select-none" data-testid="day-pick-calendar">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => move(-1)} disabled={!canGoBack} aria-label="Previous month" className={css.calNav}>
          <ChevronLeft size={15} />
        </button>
        <span className="text-[14px] font-semibold" style={{ color: NAVY }}>{monthName}</span>
        <button type="button" onClick={() => move(1)} aria-label="Next month" className={css.calNav}>
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <div key={i} className={css.calWeekday}>{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-0.5" role="group" aria-label="Pick your days of fishing">
        {cells.map((day, i) => {
          if (day == null) return <div key={`e-${i}`} />
          const iso  = `${view.year}-${String(view.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          const past = iso < today
          const on   = picked.has(iso)
          return (
            <div key={iso} className="flex justify-center">
              <button
                type="button"
                disabled={past}
                onClick={() => toggle(iso)}
                aria-label={fmtDay(iso, true)}
                aria-pressed={on}
                data-on={on ? 'true' : undefined}
                data-today={iso === today ? 'true' : undefined}
                className={`${css.calDay} h-10 w-10 text-[14px]`}
              >
                {day}
              </button>
            </div>
          )
        })}
      </div>

      <p className="mt-2.5 text-[13px] font-medium" style={dates.length === 0 ? CAL_MUTED : { color: NAVY }} aria-live="polite" data-testid="day-pick-label">
        {dates.length === 0
          ? 'Tap the day you want to fish — or several days.'
          : `${dates.map(d => fmtDay(d, false)).join(', ')} · ${dates.length} day${dates.length === 1 ? '' : 's'} of fishing`}
      </p>
    </div>
  )
}

/** The twelve months from this one as tiles — the "flexible" half, in the same style as the calendar. */
function MonthGrid({
  name,
  options,
  value,
  onChange,
}: {
  name:     string
  options:  readonly { value: string; label: string }[]
  value:    string
  onChange: (value: string) => void
}) {
  return (
    <PillPick
      name={name}
      layout="grid"
      label="Month"
      testId="month-grid"
      errorFocus
      value={value === '' ? null : value}
      onChange={onChange}
      options={options.map(option => {
        const [month, year] = option.label.split(' ')
        return { value: option.value, label: month, description: year }
      })}
    />
  )
}

// ─── The dates question: one picker for every form (design pass 2, tj 2026-12-09) ──────────────

/** What a dates question holds: exact days (a range, or separate days) or a flexible month. */
export type DatesValue = {
  mode:      'exact' | 'flexible'
  /** The range's first day, or the first of the separate days. */
  dateFrom:  string
  /** The range's length in days. */
  days:      number
  /** The separate days ("several days, not in a row"). */
  dates:     readonly string[]
  /** `YYYY-MM`. */
  flexMonth: string
}

/**
 * "I have exact dates" / "Flexible — any month", then the calendar: the v2 offer page's range
 * calendar (`DateRangeCalendar`), the day-trip pages' separate days (`DayPickCalendar`), or the
 * twelve months (`MonthGrid`) — the inquiry form, "Plan your trip" and "Get my suggestion" alike.
 * The field slot keeps one height: switching modes never moves the questions below — unless
 * `fitMonths` (the inquiry form, tj 2026-12-13): there the box fits the twelve months and leaves
 * no empty band under them, at the price of the questions below moving when the mode switches.
 */
export function DatesPicker({
  value,
  onChange,
  exact,
  minDays,
  maxDays,
  modeName,
  monthName,
  fitMonths = false,
}: {
  value:     DatesValue
  onChange:  (patch: Partial<DatesValue>) => void
  /** What "exact" picks: a first-to-last range, or separate days. */
  exact:     'range' | 'days'
  minDays:   number
  maxDays:   number
  /** The radio groups' names (one document can hold two forms). */
  modeName:  string
  monthName: string
  /** The flexible mode's box is as tall as the month grid, not the calendar's 300 px. */
  fitMonths?: boolean
}) {
  return (
    <div className="flex flex-col gap-3" data-testid="dates-picker">
      <SegmentedControl
        name={modeName}
        options={[{ value: 'exact', label: 'I have exact dates' }, { value: 'flexible', label: 'Flexible — any month' }]}
        value={value.mode}
        onChange={mode => onChange({ mode: mode === 'exact' ? 'exact' : 'flexible' })}
      />
      <div className={css.calBox} style={fitMonths && value.mode !== 'exact' ? undefined : { minHeight: 300 }} data-testid="dates-box">
        {value.mode === 'exact' && exact === 'days' ? (
          <div className="mx-auto max-w-[360px]">
            <DayPickCalendar
              dates={value.dates}
              onChange={dates => onChange({ dates, dateFrom: dates[0] ?? '', days: Math.max(1, dates.length) })}
            />
          </div>
        ) : value.mode === 'exact' ? (
          <div className="mx-auto max-w-[360px]">
            <DateRangeCalendar
              dateFrom={value.dateFrom}
              days={value.days}
              minDays={minDays}
              maxDays={maxDays}
              onChange={(dateFrom, days) => onChange({ dateFrom, days })}
            />
          </div>
        ) : (
          <MonthGrid name={monthName} options={nextMonths(12)} value={value.flexMonth} onChange={flexMonth => onChange({ flexMonth })} />
        )}
      </div>
    </div>
  )
}

/**
 * The picked dates as one line of text, for a form that sends its dates in its message ("Date
 * window: …", "When: …"): "Sat 14 Mar – Mon 16 Mar 2027 · 3 days", "Flexible — June 2027";
 * empty while nothing is picked.
 */
export function datesText(value: DatesValue): string {
  if (value.mode === 'flexible') {
    if (value.flexMonth === '') return ''
    const month = new Date(`${value.flexMonth}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    return `Flexible — ${month}`
  }
  return rangeLabel(value.dateFrom, value.days)
}
