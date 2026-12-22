'use client'

/**
 * The site's form fields (design pass 2, batch 8 — tj 2026-12-09): one set of components for the
 * public site's forms, in the tokens of `fields.module.css`. A label above every field in the same
 * type and spacing; the hint, then the error, under it.
 *
 *   Field        — label + hint + error around one control (or a group: `group`)
 *   TextInput / TextArea / PhoneInput
 *   SelectField  — a real <select> (closed: our field with our arrow); on a mouse its list opens as
 *                  our own listbox, on a touch screen the phone's native picker
 *   PillPick     — radios drawn as pills; picked = the active filter's .b3d salmon
 *   PillMultiPick — the same pills as checkboxes (several picked)
 *
 * The calendars and the counter of the inquiry form use the same module (inquiry-wizard/wizard-fields).
 */

import {
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { loadPhoneField, usePhoneField, type PhoneAnswer } from '@/lib/forms/phone'
import css from './fields.module.css'

export { css as fieldCss }

export function Field({
  id,
  label,
  hint,
  error,
  required = false,
  optional = false,
  group = false,
  field,
  className = '',
  children,
}: {
  /** The control's id (a group: the group's). */
  id: string
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  required?: boolean
  optional?: boolean
  /** A group of controls (pills, a calendar): a fieldset with a legend instead of a label. */
  group?: boolean
  /** The form's key of this field — what a form looks for to scroll to its first error. */
  field?: string
  className?: string
  children: ReactNode
}) {
  const head = (
    <>
      {label}
      {required && <span aria-hidden="true" className={css.required}> *</span>}
      {optional && <span className={css.optional}> (optional)</span>}
    </>
  )
  const tail = (
    <>
      {hint != null && <p id={`${id}-hint`} className={css.hint}>{hint}</p>}
      {error != null && <p id={`${id}-error`} role="alert" className={css.error}>{error}</p>}
    </>
  )
  if (group) {
    return (
      <fieldset
        className={`${css.field} ${className}`}
        data-field={field}
        aria-invalid={error != null ? true : undefined}
        aria-describedby={error != null ? `${id}-error` : undefined}
      >
        <legend className={`${css.label} mb-1.5`}>{head}</legend>
        {children}
        {tail}
      </fieldset>
    )
  }
  return (
    <div className={`${css.field} ${className}`} data-field={field}>
      <label htmlFor={id} className={css.label}>{head}</label>
      {children}
      {tail}
    </div>
  )
}

type ControlProps = { invalid?: boolean; describedBy?: string; inputRef?: Ref<HTMLInputElement> }

export function TextInput({ invalid = false, describedBy, inputRef, className = '', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'aria-invalid'> & ControlProps) {
  return <input ref={inputRef} {...props} aria-invalid={invalid || undefined} aria-describedby={describedBy} className={`${css.control} ${className}`} />
}

export function TextArea({ invalid = false, describedBy, className = '', ...props }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'aria-invalid'> & { invalid?: boolean; describedBy?: string }) {
  return <textarea {...props} aria-invalid={invalid || undefined} aria-describedby={describedBy} className={`${css.control} ${className}`} />
}

/**
 * The phone number with its country (FA-7.21): phone-field.tsx, fetched when the field comes on screen or
 * is focused. Until it is here a plain input of the same shape stands in — what is typed there is kept,
 * and so is the focus.
 */
export function PhoneInput({ id, name, answer, travellingFrom, onAnswer, invalid = false, describedBy, dataField }: {
  id: string
  name?: string
  answer: PhoneAnswer
  /** The form's "Travelling from" answer: the country until a number is typed or a country is picked. */
  travellingFrom: string
  onAnswer: (patch: Partial<PhoneAnswer>) => void
  invalid?: boolean
  describedBy?: string
  dataField?: string
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(false)
  const loaded = usePhoneField()

  useEffect(() => {
    const box = boxRef.current
    if (box == null) return
    if (typeof IntersectionObserver === 'undefined') { void loadPhoneField(); return }
    const observer = new IntersectionObserver(seen => { if (seen.some(entry => entry.isIntersecting)) void loadPhoneField() })
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const control = {
    id,
    name,
    type: 'tel',
    inputMode: 'tel',
    autoComplete: 'tel',
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
    'data-field': dataField,
  } as const

  if (loaded != null) return <loaded.PhoneField {...control} answer={answer} travellingFrom={travellingFrom} onAnswer={onAnswer} takeFocus={focused} />
  return (
    <div ref={boxRef} className={css.phone}>
      <span className={css.phoneCountry} aria-hidden="true" />
      <input
        {...control}
        className={css.phoneNumber}
        value={answer.phone}
        onChange={event => onAnswer({ phone: event.target.value })}
        onFocus={() => { setFocused(true); void loadPhoneField() }}
        onBlur={() => setFocused(false)}
      />
    </div>
  )
}

/**
 * The SMS consent line under every phone field (FA-S.02): needed for the toll-free number's
 * verification. Wording from tj 2026-12-14 (second version, with frequency, rates and HELP). Render it as the Field's `hint`; point the input's
 * aria-describedby at `${id}-hint`.
 */
export function SmsConsentHint() {
  return (
    <>
      By giving your phone number you agree to receive SMS from FjordAnglers about your inquiry. Message
      frequency varies. Msg &amp; data rates may apply. Reply STOP to opt out, HELP for help.{' '}
      <a href="/legal/privacy-policy" target="_blank" rel="noopener" className="underline">Privacy policy</a>
    </>
  )
}

/** aria-describedby for a phone input: the consent hint, plus the error when there is one. */
export function phoneDescribedBy(id: string, hasError: boolean): string {
  return hasError ? `${id}-hint ${id}-error` : `${id}-hint`
}

export type FieldOption = { value: string; label: string }

/** A mouse (not a touch screen): the select's list opens as ours. */
function finePointer(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches === true
}

type ListPlace = { left: number; width: number; top: number; bottom: number; maxHeight: number; up: boolean }

const LIST_GAP = 6
const LIST_MAX = 280
const LIST_EDGE = 12

/** Where the list goes for a select at `rect` (viewport px): below it, or above when below is short. */
export function listPlace(rect: { left: number; width: number; top: number; bottom: number }, viewportHeight = window.innerHeight): ListPlace {
  const below = viewportHeight - rect.bottom - LIST_GAP - LIST_EDGE
  const above = rect.top - LIST_GAP - LIST_EDGE
  const up = below < Math.min(LIST_MAX, 200) && above > below
  return {
    left: rect.left,
    width: rect.width,
    top: rect.bottom + LIST_GAP,
    bottom: viewportHeight - rect.top + LIST_GAP,
    maxHeight: Math.max(120, Math.min(LIST_MAX, up ? above : below)),
    up,
  }
}

export function SelectField({
  id,
  name,
  value,
  onChange,
  options,
  placeholder = 'Choose…',
  invalid = false,
  describedBy,
  required,
  disabled,
  autoComplete,
  dataField,
}: {
  id: string
  name?: string
  value: string
  onChange: (value: string) => void
  options: readonly FieldOption[]
  placeholder?: string
  invalid?: boolean
  describedBy?: string
  required?: boolean
  disabled?: boolean
  autoComplete?: string
  dataField?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [place, setPlace] = useState<ListPlace | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const outside = (event: MouseEvent) => {
      const target = event.target as Node
      if (!wrapRef.current?.contains(target) && !listRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [open])

  // The list sits on the page (a portal, `position: fixed`) at the select, so no box around the form —
  // a grain section's rounded clip, the card — can cut it; it opens upwards when there is no room below.
  useEffect(() => {
    if (!open) return
    const measure = () => { if (wrapRef.current != null) setPlace(listPlace(wrapRef.current.getBoundingClientRect())) }
    measure()
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    return () => { window.removeEventListener('scroll', measure, true); window.removeEventListener('resize', measure) }
  }, [open])

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active])

  const show = () => {
    setActive(Math.max(0, options.findIndex(o => o.value === value)))
    setOpen(true)
  }
  const pick = (i: number) => {
    const option = options[i]
    if (option != null) onChange(option.value)
    setOpen(false)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLSelectElement>) => {
    if (!open) {
      if (finePointer() && (event.key === 'Enter' || event.key === ' ' || (event.altKey && event.key === 'ArrowDown'))) {
        event.preventDefault()
        show()
      }
      return
    }
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => Math.min(options.length - 1, i + 1)) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => Math.max(0, i - 1)) }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0) }
    else if (event.key === 'End') { event.preventDefault(); setActive(options.length - 1) }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(active) }
    else if (event.key === 'Escape') { event.preventDefault(); setOpen(false) }
    else if (event.key === 'Tab') setOpen(false)
    else if (event.key.length === 1) {
      const letter = event.key.toLowerCase()
      const found = options.findIndex(o => o.label.toLowerCase().startsWith(letter))
      if (found >= 0) { event.preventDefault(); setActive(found) }
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <select
        id={id}
        name={name}
        value={value}
        onChange={e => onChange(e.target.value)}
        onMouseDown={event => {
          if (disabled === true || !finePointer()) return
          // Our list instead of the system's: the select keeps the focus and the value.
          event.preventDefault()
          event.currentTarget.focus()
          if (open) setOpen(false)
          else show()
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        required={required}
        disabled={disabled}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-field={dataField}
        data-empty={value === '' ? 'true' : undefined}
        className={`${css.control} ${css.select}`}
      >
        <option value="">{placeholder}</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {open && place != null && createPortal(
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-labelledby={id}
          className={css.listbox}
          style={{ left: place.left, width: place.width, maxHeight: place.maxHeight, ...(place.up ? { bottom: place.bottom } : { top: place.top }) }}
          data-placement={place.up ? 'up' : 'down'}
          data-testid="select-listbox"
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              data-active={i === active ? 'true' : undefined}
              className={css.option}
              onMouseDown={event => event.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(i)}
            >
              {o.label}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  )
}

export type PillOption<T extends string> = { value: T; label: ReactNode; description?: ReactNode }

/** Radios drawn as pills: a row (`wrap`), full-width rows (`stack`) or tiles (`grid`). */
export function PillPick<T extends string>({
  name,
  options,
  value,
  onChange,
  layout = 'wrap',
  invalid = false,
  describedBy,
  label,
  className = '',
  fill = false,
  size = 'md',
  testId,
  errorFocus = false,
}: {
  name: string
  options: readonly PillOption<T>[]
  value: T | null
  onChange: (value: T) => void
  layout?: 'wrap' | 'stack' | 'grid'
  invalid?: boolean
  describedBy?: string
  /** The group's accessible name when no Field legend gives it one. */
  label?: string
  className?: string
  /** `wrap`: the pills share the row's width. */
  fill?: boolean
  /** `sm`: the offer page's desktop card. */
  size?: 'md' | 'sm'
  testId?: string
  /**
   * The question's error sends the focus here, not to the question's first control — the month
   * tiles of "When do you want to fish?", not its "I have exact dates" switch (tj 2026-12-13).
   */
  errorFocus?: boolean
}) {
  const layoutClass = layout === 'stack' ? css.pillsStack : layout === 'grid' ? css.pillsGrid : css.pills
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={`${layoutClass} ${invalid ? css.invalid : ''} ${className}`}
      data-testid={testId}
      data-error-focus={errorFocus || undefined}
    >
      {options.map(option => {
        const on = option.value === value
        return (
          <label key={option.value} className={`${css.pill} ${size === 'sm' ? css.pillSm : ''} ${on ? css.pillOn : ''} ${fill ? 'flex-1' : ''}`} data-on={on || undefined}>
            <input type="radio" name={name} value={option.value} checked={on} onChange={() => onChange(option.value)} />
            <span className="min-w-0">
              {option.label}
              {option.description != null && <span className={css.pillDescription}>{option.description}</span>}
            </span>
          </label>
        )
      })}
    </div>
  )
}

/**
 * Design pass 2, batch 10: checkboxes drawn as the same pills — several may be picked ("What would
 * you like to catch?"). `value` is the picked values; `onToggle` reports one pill clicked.
 */
export function PillMultiPick<T extends string>({
  name,
  options,
  value,
  onToggle,
  layout = 'wrap',
  invalid = false,
  describedBy,
  label,
  testId,
}: {
  name: string
  options: readonly PillOption<T>[]
  value: readonly T[]
  onToggle: (value: T, picked: boolean) => void
  layout?: 'wrap' | 'stack' | 'grid'
  invalid?: boolean
  describedBy?: string
  label?: string
  testId?: string
}) {
  const layoutClass = layout === 'stack' ? css.pillsStack : layout === 'grid' ? css.pillsGrid : css.pills
  return (
    <div
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      className={`${layoutClass} ${invalid ? css.invalid : ''}`}
      data-testid={testId}
    >
      {options.map(option => {
        const on = value.includes(option.value)
        return (
          <label key={option.value} className={`${css.pill} ${on ? css.pillOn : ''}`} data-on={on || undefined}>
            <input type="checkbox" name={name} value={option.value} checked={on} onChange={e => onToggle(option.value, e.target.checked)} />
            <span className="min-w-0">
              {option.label}
              {option.description != null && <span className={css.pillDescription}>{option.description}</span>}
            </span>
          </label>
        )
      })}
    </div>
  )
}

