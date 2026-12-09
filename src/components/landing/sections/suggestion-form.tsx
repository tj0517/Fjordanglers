'use client'

/**
 * "Get my suggestion" (FA-7.07) — the block's button and the short form it opens. O-58 (tj,
 * 2026-12-08): four questions — when, how many days, which fish or style (since batch 10: the species and wading
 * questions), experience — plus how many
 * anglers (tj decision 2: the API needs `party_size`, and the page's own step 01 asks it), name and
 * e-mail (the API cannot file an inquiry without them) and an optional country.
 *
 * It files an ordinary inquiry with no offer through the one inquiry path (`POST /api/inquiries` →
 * `createInquiry` → `inquiry.created`), the FA-7.08 no-offer path: the API accepts it only from a
 * visible page with a visible `suggestion` section, takes the country from the page's hub, runs
 * qualification and skips the AI auto-reply (an event records the skip) — FA replies by hand. The
 * rate limit, the honeypot and the minimum fill time apply exactly as to the other forms. Suggestions
 * are told apart by `page_slug` (`iceland/trips`); no new `source` value.
 *
 * Mapping (tj, "their own columns where they match, the rest into one labelled message"; no brief,
 * no budget): anglers → `party_size`; days → `trip_length` in the column's own values (tj decision 3,
 * the CHECK `inquiries_trip_length_check` and what the v2 form writes); country → `angler_country`;
 * when, experience, wading and species → `message`.
 *
 * Wading and species (design pass 2, batch 10, tj 2026-12-09): the Details step asks "How do you
 * feel about wading and walking?" and "What would you like to catch?" (every species of the hub's
 * pages — they replace "Which fish, or what kind of fishing?"), sent as the message's "Wading: …" /
 * "Species: …" lines. Their texts are the section's (`form_texts` in /admin).
 *
 * Phone (design pass 2, tj 2026-12-09): optional, as on "Plan your trip" — `angler_phone`, with the
 * country picked as its dialling region (`angler_phone_country`).
 *
 * Required, as on FA-7.08's plan form: when, days, anglers, name, e-mail. Fish / style and experience
 * may stay empty. The form's fields and messages are code (PAGES.md: forms stay in code); the block's
 * heading, text, button, benefits and the note are the panel's.
 */

import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react'
import { InquiryTrapField, TRAP_FIELD_NAME, elapsedSinceShown } from '@/components/inquiry/InquiryTrapField'
import { INK, MUTED, NAVY, PAGE_BG, SALMON } from '@/components/site/ui'
import { Field, PhoneInput, PillPick, SelectField, TextInput } from '@/components/forms/fields'
import { FormSteps } from '@/components/forms/form-steps'
import { FORM_STEPS, errorsOnStep, stepFields, type StepField } from '@/lib/forms/form-steps'
import { ANGLER_COUNTRIES } from '@/lib/angler-countries'
import { firstTouchInquiryFields } from '@/lib/first-touch'
import { getStoredGclid } from '@/lib/gclid'
import { trackSubmitLeadForm } from '@/lib/gtag'
import { estimateLeadValue } from '@/lib/leadValue'
import { getStoredUtm } from '@/lib/utm'
import { TRIP_LENGTH_OPTIONS as DAY_OPTIONS, type TripLength } from '@/lib/inquiries/trip-length'
import { MAX_BRIEF_DAYS } from '@/lib/inquiries/brief'
import { LANDING_MIN_DAYS } from '@/lib/landing/form-rules'
import { DatesPicker, datesText, type DatesValue } from '@/components/inquiry-wizard/wizard-fields'
import { SpeciesQuestion, WadingQuestion } from '@/components/forms/wading-species-fields'
import { wadingSpeciesLines } from '@/lib/inquiries/brief'
import type { FormTexts, WadingLevel } from '@/lib/forms/form-texts'

/** The section's anchor: the CTA band's "Suggest a trip" points at it, and opens the form. */
export const SUGGESTION_ANCHOR = 'suggest'


const EXPERIENCE_OPTIONS = ['New to fly fishing', 'Some experience', 'Experienced'] as const

export type SuggestionValues = {
  when: string
  days: string
  experience: string
  /** "How do you feel about wading and walking?" — optional. */
  wading: WadingLevel | null
  wadingNote: string
  /** "What would you like to catch?" — the species picked, or "No preference". */
  species: string[]
  speciesAny: boolean
  anglers: string
  name: string
  email: string
  phone: string
  country: string
}

type Errors = Partial<Record<keyof SuggestionValues, string>>

/** The answers typed as text (the fields `text` draws). */
type TextKey = { [K in keyof SuggestionValues]: SuggestionValues[K] extends string ? K : never }[keyof SuggestionValues]

/** The calendar's answer — a range or a flexible month; sent as before in the "When" line (`datesText`). */
const NO_DATES: DatesValue = { mode: 'flexible', dateFrom: '', days: 1, dates: [], flexMonth: '' }

const EMPTY: SuggestionValues = {
  when: '', days: '', experience: '', wading: null, wadingNote: '', species: [], speciesAny: false,
  anglers: '', name: '', email: '', phone: '', country: '',
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_ANGLERS = 20

function wholeNumber(value: string): number | null {
  return /^\d{1,3}$/.test(value.trim()) ? Number(value.trim()) : null
}

function tripLength(value: string): TripLength | null {
  return DAY_OPTIONS.find(o => o.value === value)?.value ?? null
}

/** What the form refuses before it sends (the API checks again). */
function validateSuggestion(v: SuggestionValues): Errors {
  const e: Errors = {}
  if (v.when.trim() === '') e.when = 'Pick your dates, or a month.'
  else if (v.when.trim().length > 120) e.when = 'At most 120 characters.'
  if (tripLength(v.days) == null) e.days = 'How many days of fishing.'
  if (v.wadingNote.trim().length > 500) e.wading = 'At most 500 characters in the note.'
  const anglers = wholeNumber(v.anglers)
  if (anglers == null || anglers < 1 || anglers > MAX_ANGLERS) e.anglers = `How many anglers (1–${MAX_ANGLERS}).`
  if (v.name.trim() === '') e.name = 'Your name.'
  else if (v.name.trim().length > 100) e.name = 'At most 100 characters.'
  if (!EMAIL_RE.test(v.email.trim())) e.email = 'An address we can reply to.'
  if (v.phone.trim().length > 50) e.phone = 'At most 50 characters.'
  return e
}

/** One labelled message: every answer that has no column of its own. */
function suggestionMessage(v: SuggestionValues): string {
  const lines = ['Get my suggestion', `When: ${v.when.trim()}`]
  if (v.experience !== '') lines.push(`Experience: ${v.experience}`)
  lines.push(...wadingSpeciesLines({ wading: v.wading, wading_note: v.wadingNote, species: v.species, species_any: v.speciesAny }))
  return lines.join('\n')
}

/**
 * The request body for `POST /api/inquiries` from valid answers (attribution and the trap field are
 * added by the form): no offer, no `brief`, `page_slug` always — the API files it only for a visible
 * page with a visible suggestion section.
 */
export function suggestionBody(v: SuggestionValues, pageSlug: string) {
  return {
    experience_page_id: null,
    angler_name: v.name.trim(),
    angler_email: v.email.trim(),
    angler_country: v.country === '' ? null : v.country,
    angler_phone: v.phone.trim() === '' ? null : v.phone.trim(),
    // 'ZZ' is "somewhere else" — not a dialling region.
    angler_phone_country: v.country === '' || v.country === 'ZZ' ? null : v.country,
    party_size: wholeNumber(v.anglers) ?? 0,
    trip_length: tripLength(v.days),
    requested_dates: [] as string[],
    message: suggestionMessage(v),
    page_slug: pageSlug,
    form_type: 'suggestion' as const,
  }
}

/** The field of the step map's key, focused when it is the first with an error. */
function focusField(key: string) {
  const host = document.querySelector(`[data-testid="suggestion-form"] [data-field="${key}"]`)
  host?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea')?.focus()
}

function SuggestionForm({ pageSlug, country, note, species, texts }: {
  pageSlug: string
  country: string | null
  note: string | null
  species: readonly string[]
  texts: FormTexts
}) {
  const [values, setValues] = useState<SuggestionValues>(EMPTY)
  const [dates, setDates] = useState<DatesValue>(NO_DATES)
  const [errors, setErrors] = useState<Errors>({})
  const [current, setCurrent] = useState(0)
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const trapRef = useRef<HTMLInputElement | null>(null)
  const shownAt = useRef<number | null>(null)
  const sending = useRef(false)

  // Shown = opened: the minimum fill time counts from here, not from the page load.
  useEffect(() => { shownAt.current = performance.now() }, [])

  const setValue = (key: TextKey) => (value: string) => setValues(v => ({ ...v, [key]: value }))

  async function send() {
    if (sending.current) return
    // Every step was checked on the way; a field left wrong on an earlier one sends the angler back to it.
    const all = validateSuggestion(values)
    const back = FORM_STEPS.suggestion.findIndex((_, i) => Object.keys(errorsOnStep('suggestion', i, all)).length > 0)
    if (back >= 0) {
      setErrors(errorsOnStep('suggestion', back, all))
      setCurrent(back)
      return
    }
    sending.current = true
    setState('sending')
    const body = suggestionBody(values, pageSlug)
    try {
      const response = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body,
          gclid: getStoredGclid() ?? null,
          utm: getStoredUtm() ?? null,
          ...firstTouchInquiryFields(),
          [TRAP_FIELD_NAME]: trapRef.current?.value ?? '',
          form_elapsed_ms: elapsedSinceShown(shownAt.current, performance.now()),
        }),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setState('done')
      // Same Ads/GA call as the other forms; the trip name is the page — never a guide's name.
      trackSubmitLeadForm({
        value: estimateLeadValue({ tripLength: body.trip_length ?? '1', groupSize: body.party_size, location: country ?? undefined }),
        trip_name: pageSlug,
      })
      setValues(EMPTY)
      setDates(NO_DATES)
    } catch (err) {
      console.error('[suggestion-form] submit failed:', err instanceof Error ? err.message : 'unknown error')
      setState('error')
      sending.current = false
    }
  }

  /** "Continue": only this step's fields (the step map); the last step sends. */
  const onContinue = (): boolean => {
    const found = errorsOnStep('suggestion', current, validateSuggestion(values))
    setErrors(found)
    const first = stepFields('suggestion', current).find(key => found[key] != null)
    if (first != null) {
      focusField(first)
      return false
    }
    if (current === FORM_STEPS.suggestion.length - 1) void send()
    else setCurrent(c => c + 1)
    return true
  }

  if (state === 'done') {
    return (
      <div role="status" className="b3d f-body flex flex-col gap-2 rounded-[20px] p-6" style={{ background: PAGE_BG, color: NAVY }} data-testid="suggestion-done">
        <p className="f-display m-0 text-[22px] font-bold">Thank you — your answers are in.</p>
        <p className="m-0 text-[15.5px]" style={{ color: MUTED }}>We will write back by e-mail with one trip that fits. Nothing to pay until a guide confirms your date.</p>
      </div>
    )
  }

  const err = (key: TextKey) => ({ invalid: errors[key] != null, describedBy: errors[key] != null ? `suggest-${key}-error` : undefined })
  const text = (key: TextKey, placeholder: string, extra: { autoComplete?: string; inputMode?: 'numeric' | 'email' | 'text'; type?: string; inputRef?: Ref<HTMLInputElement> } = {}) => (
    <TextInput id={`suggest-${key}`} name={key} value={values[key]} onChange={e => setValue(key)(e.target.value)} placeholder={placeholder} {...extra} {...err(key)} />
  )

  const FIELDS: Record<StepField<'suggestion'>, ReactNode> = {
    when: (
      <Field id="suggest-when" field="when" group label="When are you coming?" required error={errors.when}>
        <DatesPicker
          modeName="suggest-dates-mode"
          monthName="suggest-month"
          exact="range"
          minDays={LANDING_MIN_DAYS}
          maxDays={MAX_BRIEF_DAYS}
          value={dates}
          onChange={patch => {
            const next = { ...dates, ...patch }
            setDates(next)
            setValue('when')(datesText(next))
          }}
        />
      </Field>
    ),
    days: (
      <Field id="suggest-days" field="days" group label="How many days of fishing?" required error={errors.days}>
        <PillPick name="suggest-days" value={values.days === '' ? null : values.days} onChange={setValue('days')} options={DAY_OPTIONS} invalid={errors.days != null} describedBy={errors.days != null ? 'suggest-days-error' : undefined} />
      </Field>
    ),
    anglers: <Field id="suggest-anglers" field="anglers" label="How many anglers?" required hint={`1–${MAX_ANGLERS}`} error={errors.anglers}>{text('anglers', '2', { inputMode: 'numeric' })}</Field>,
    experience: (
      <Field id="suggest-experience" field="experience" label="Your experience" optional>
        <SelectField id="suggest-experience" name="experience" value={values.experience} onChange={setValue('experience')} options={EXPERIENCE_OPTIONS.map(o => ({ value: o, label: o }))} />
      </Field>
    ),
    wading: (
      <WadingQuestion
        name="suggest-wading"
        field="wading"
        texts={texts}
        value={values.wading}
        note={values.wadingNote}
        onChange={wading => setValues(v => ({ ...v, wading }))}
        onNote={wadingNote => setValues(v => ({ ...v, wadingNote }))}
      />
    ),
    species: (
      <SpeciesQuestion
        name="suggest-species"
        field="species"
        texts={texts}
        species={species}
        value={{ species: values.species, any: values.speciesAny }}
        onChange={next => setValues(v => ({ ...v, species: [...next.species], speciesAny: next.any }))}
      />
    ),
    name: <Field id="suggest-name" field="name" label="Your name" required error={errors.name}>{text('name', 'First and last name', { autoComplete: 'name' })}</Field>,
    email: <Field id="suggest-email" field="email" label="E-mail" required error={errors.email}>{text('email', 'you@example.com', { autoComplete: 'email', inputMode: 'email', type: 'email' })}</Field>,
    phone: (
      <Field id="suggest-phone" field="phone" label="Phone, for a short call" optional error={errors.phone}>
        <PhoneInput id="suggest-phone" name="phone" value={values.phone} onChange={e => setValue('phone')(e.target.value)} placeholder="+1 …" {...err('phone')} />
      </Field>
    ),
    country: (
      <Field id="suggest-country" field="country" label="Travelling from" optional>
        <SelectField id="suggest-country" name="country" value={values.country} onChange={setValue('country')} options={ANGLER_COUNTRIES.map(c => ({ value: c.code, label: c.name }))} autoComplete="country" />
      </Field>
    ),
  }

  return (
    <FormSteps
      formType="suggestion"
      current={current}
      onContinue={onContinue}
      onBack={() => { setErrors({}); setCurrent(c => Math.max(0, c - 1)) }}
      sending={state === 'sending'}
      sendLabel="Get my suggestion"
      error={state === 'error' ? 'We could not send that. Please try again, or write to us directly.' : null}
      className="b3d relative rounded-[20px] p-5 sm:p-7"
      style={{ background: PAGE_BG, color: NAVY }}
      testId="suggestion-form"
      head={<InquiryTrapField inputRef={trapRef} />}
      footer={note != null ? <p className="f-body m-0 text-[14px]" style={{ lineHeight: 1.5, color: INK }}>{note}</p> : null}
      renderStep={i => (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {stepFields('suggestion', i).map(key => (
            <div key={key} className={key === 'days' || key === 'when' || key === 'wading' || key === 'species' ? 'sm:col-span-2' : ''}>{FIELDS[key]}</div>
          ))}
        </div>
      )}
    />
  )
}

/**
 * The block's interactive part: the button (with its note) under the server-drawn heading, the
 * server-drawn benefits beside it, and the form under both once opened. The form also opens when
 * the page is reached at, or moves to, `#suggest` (the CTA band's link).
 */
export function SuggestionBlock({ head, benefits, buttonLabel, buttonNote, pageSlug, country, note, species, texts }: {
  head: ReactNode
  benefits: ReactNode
  buttonLabel: string
  buttonNote: string | null
  pageSlug: string
  country: string | null
  note: string | null
  /** Every species of the hub's pages, in order (refs.species). */
  species: readonly string[]
  texts: FormTexts
}) {
  const [open, setOpen] = useState(false)
  const formId = useId()
  const box = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const fromHash = () => { if (window.location.hash === `#${SUGGESTION_ANCHOR}`) setOpen(true) }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [])

  // Opened: the focus on the first question (its picked choice — the dates' mode).
  useEffect(() => {
    if (!open) return
    const first = box.current?.querySelector<HTMLElement>('[data-form-step="1"] input:checked') ?? box.current?.querySelector<HTMLElement>('[data-form-step="1"] input')
    first?.focus({ preventScroll: true })
  }, [open])

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-x-14 gap-y-8">
        <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-4">
          {head}
          <div className="flex flex-wrap items-center gap-3.5 pt-1.5">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls={formId}
              className="b3d-cr f-body inline-flex min-h-[54px] items-center rounded-xl px-7 text-[17px] font-bold"
              style={{ background: '#E67E50', color: '#F3EDE4' }}
              data-testid="suggestion-open"
            >
              {buttonLabel}
            </button>
            {buttonNote != null && <span className="f-body text-[14.5px]" style={{ color: SALMON }}>{buttonNote}</span>}
          </div>
        </div>
        {benefits}
      </div>
      <div id={formId} ref={box} hidden={!open}>
        {open && <SuggestionForm pageSlug={pageSlug} country={country} note={note} species={species} texts={texts} />}
      </div>
    </div>
  )
}
