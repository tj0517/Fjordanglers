'use client'

/**
 * "Plan your trip" (FA-7.08, tj 2026-12-08 option A) — the short form of the multi-day mockup. No
 * offer to pick and no budget question (PAGES.md rule 4). It files an ordinary inquiry through the
 * one inquiry path (`POST /api/inquiries` → `createInquiry` → `inquiry.created`), so the rate limit,
 * the honeypot and the minimum fill time apply exactly as to the v2 form:
 *   - a plan picked with "A plan like this" that points at a guide's active offer → filed against
 *     that offer (`experience_page_id`), the plan named in the message;
 *   - otherwise → no offer, `page_slug` names this page; the API accepts that only for a page with
 *     a visible "Plan your trip" section and takes the country from the page's hub.
 *
 * Dates (design pass 2, tj 2026-12-09): the site's calendar (`DatesPicker` — the v2 offer page's
 * range calendar, or a flexible month), sent as before in the "Date window" line of the message.
 *
 * Days (design pass 2, tj 2026-12-09): "Days of fishing" is required and offers every bucket from
 * 1 day (no minimum on these pages, LANDING_MIN_DAYS); it goes to `trip_length`, with
 * `form_type: 'plan_form'` naming the form to the API.
 *
 * Wading and species (design pass 2, batch 10, tj 2026-12-09): the Details step asks "How do you
 * feel about wading and walking?" and "What would you like to catch?" (the page's species — they
 * replace the "Fish you want" text field), sent as the message's "Wading: …" / "Species: …" lines.
 * Their texts are the section's (`form_texts` in /admin).
 *
 * Decision 6: no `brief`. Anglers → `party_size`, phone and country → their columns, the rest → one
 * labelled `message`. Name and e-mail are added to the mockup's fields (decision, condition 1): the
 * API cannot file an inquiry without them, and FA could not reply.
 *
 * The form's fields and messages are code (PAGES.md "Edytowalność": forms stay in code); the
 * section's heading, subtitle and note are the panel's.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { InquiryTrapField, TRAP_FIELD_NAME, elapsedSinceShown } from '@/components/inquiry/InquiryTrapField'
import { CREAM, INK, PAGE_BG, MUTED, NAVY } from '@/components/site/ui'
import { NO_PHONE, phoneError, phoneFields, type PhoneAnswer } from '@/lib/forms/phone'
import { NewsletterCheck, NewsletterNextStep } from '@/components/forms/newsletter'
import { Field, PhoneInput, PillPick, SelectField, TextInput } from '@/components/forms/fields'
import { FormSteps } from '@/components/forms/form-steps'
import { FORM_STEPS, errorsOnStep, stepFields, type StepField } from '@/lib/forms/form-steps'
import { ANGLER_COUNTRIES } from '@/lib/angler-countries'
import { firstTouchInquiryFields } from '@/lib/first-touch'
import { getStoredGclid } from '@/lib/gclid'
import { trackSubmitLeadForm } from '@/lib/gtag'
import { useLandingMeasure } from '@/components/analytics/landing-measure'
import { estimateLeadValue } from '@/lib/leadValue'
import { getStoredUtm } from '@/lib/utm'
import { TRIP_LENGTH_OPTIONS as DAY_OPTIONS, tripLengthOf } from '@fa/core/inquiries/trip-length'
import { MAX_BRIEF_DAYS } from '@fa/core/inquiries/brief'
import { LANDING_MIN_DAYS } from '@fa/db/shared/landing/form-rules'
import { DatesPicker, datesText, type DatesValue } from '@/components/inquiry-wizard/wizard-fields'
import { usePlanPick } from './plan-pick'
import { SpeciesQuestion, WadingQuestion } from '@/components/forms/wading-species-fields'
import { wadingSpeciesLines } from '@fa/core/inquiries/brief'
import type { FormTexts, WadingLevel } from '@fa/db/shared/forms/form-texts'

const EXPERIENCE_OPTIONS = ['New to fly fishing', 'Some experience', 'Experienced'] as const
const STAY_OPTIONS = ['Lodge, arranged by the guide', 'Own base (hotel, campervan)', 'Not sure yet'] as const

export type PlanFormValues = PhoneAnswer & {
  name: string
  email: string
  country: string
  dateWindow: string
  /** A `trip_length` bucket ('2-3', '4-7', '7+'). */
  days: string
  anglers: string
  nonAnglers: string
  experience: string
  /** "How do you feel about wading and walking?" — optional. */
  wading: WadingLevel | null
  wadingNote: string
  /** "What would you like to catch?" — the species picked, or "No preference". */
  species: string[]
  speciesAny: boolean
  stay: string
  /** The newsletter checkbox (FA-7.21): never required. */
  newsletter: boolean
}

/** The answers typed as text, each a field of its own (the fields `text` / `choose` draw). */
type TextKey = { [K in StepField<'plan_form'>]: PlanFormValues[K] extends string ? K : never }[StepField<'plan_form'>]

type Errors = Partial<Record<keyof PlanFormValues, string>>

/** The calendar's answer; the form sends it as the "Date window" line (`datesText`), as before. */
const NO_DATES: DatesValue = { mode: 'flexible', dateFrom: '', days: 1, dates: [], flexMonth: '' }

const EMPTY: PlanFormValues = {
  name: '', email: '', country: '', dateWindow: '', days: '', anglers: '', nonAnglers: '', experience: '',
  wading: null, wadingNote: '', species: [], speciesAny: false, stay: '', ...NO_PHONE, newsletter: false,
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_PEOPLE = 20

function wholeNumber(value: string): number | null {
  return /^\d{1,3}$/.test(value.trim()) ? Number(value.trim()) : null
}

/** What the form refuses before it sends (the API checks again). */
function validatePlanForm(v: PlanFormValues): Errors {
  const e: Errors = {}
  if (v.name.trim() === '') e.name = 'Your name.'
  else if (v.name.trim().length > 100) e.name = 'At most 100 characters.'
  if (!EMAIL_RE.test(v.email.trim())) e.email = 'An address we can reply to.'
  if (v.dateWindow.trim() === '') e.dateWindow = 'Pick your dates, or a month.'
  else if (v.dateWindow.trim().length > 120) e.dateWindow = 'At most 120 characters.'
  if (tripLengthOf(v.days) == null) e.days = 'How many days of fishing.'
  const anglers = wholeNumber(v.anglers)
  if (anglers == null || anglers < 1 || anglers > MAX_PEOPLE) e.anglers = `How many anglers (1–${MAX_PEOPLE}).`
  if (v.nonAnglers.trim() !== '') {
    const n = wholeNumber(v.nonAnglers)
    if (n == null || n > MAX_PEOPLE) e.nonAnglers = `0–${MAX_PEOPLE}.`
  }
  if (v.wadingNote.trim().length > 500) e.wading = 'At most 500 characters in the note.'
  const phone = phoneError(v.phone)
  if (phone != null) e.phone = phone
  else if (v.phone.trim().length > 50) e.phone = 'At most 50 characters.'
  return e
}

/** Decision 6: one labelled message — the plan first, then every answer that is not a column. */
function planFormMessage(v: PlanFormValues, plan: { title: string; guideFirstName: string } | null): string {
  const lines: string[] = []
  if (plan != null) lines.push(`Plan: ${plan.title} (planned by ${plan.guideFirstName})`)
  lines.push(`Date window: ${v.dateWindow.trim()}`)
  const days = DAY_OPTIONS.find(o => o.value === v.days)
  if (days != null) lines.push(`Days of fishing: ${days.label}`)
  if (v.nonAnglers.trim() !== '') lines.push(`Not fishing: ${v.nonAnglers.trim()}`)
  if (v.experience !== '') lines.push(`Experience: ${v.experience}`)
  lines.push(...wadingSpeciesLines({ wading: v.wading, wading_note: v.wadingNote, species: v.species, species_any: v.speciesAny }))
  if (v.stay !== '') lines.push(`Where to stay: ${v.stay}`)
  return lines.join('\n')
}

/**
 * The request body for `POST /api/inquiries` from the answers (attribution and the trap field are
 * added by the form): no `brief` (decision 6), the plan's offer when it has one, `page_slug` always.
 */
export function planFormBody(v: PlanFormValues, plan: { title: string; guideFirstName: string; offerId: string | null } | null, pageSlug: string) {
  return {
    experience_page_id: plan?.offerId ?? null,
    angler_name: v.name.trim(),
    angler_email: v.email.trim(),
    angler_country: v.country === '' ? null : v.country,
    ...phoneFields(v, v.country),
    newsletter: v.newsletter,
    party_size: wholeNumber(v.anglers) ?? 1,
    requested_dates: [] as string[],
    message: planFormMessage(v, plan),
    trip_length: tripLengthOf(v.days),
    page_slug: pageSlug,
    form_type: 'plan_form' as const,
  }
}

/** The field of the step map's key, focused when it is the first with an error. */
function focusField(form: string, key: string) {
  const host = document.querySelector(`[data-testid="${form}"] [data-field="${key}"]`)
  host?.querySelector<HTMLElement>(key === 'phone' ? 'input' : 'input:not([type=hidden]), select, textarea')?.focus()
}

const PEOPLE_HINT = `1–${MAX_PEOPLE}`

export function PlanForm({ pageSlug, country, note, species, texts }: {
  pageSlug: string
  country: string | null
  note: string | null
  /** The page's species ("What you fish for"), in order — what "What would you like to catch?" offers. */
  species: readonly string[]
  /** The section's question texts (`form_texts`). */
  texts: FormTexts
}) {
  const { picked, clear } = usePlanPick()
  const [values, setValues] = useState<PlanFormValues>(EMPTY)
  const [dates, setDates] = useState<DatesValue>(NO_DATES)
  const [errors, setErrors] = useState<Errors>({})
  const [current, setCurrent] = useState(0)
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const trapRef = useRef<HTMLInputElement | null>(null)
  const shownAt = useRef<number | null>(null)
  const sending = useRef(false)
  // The answers are cleared once sent; the thank-you still has to know.
  const [newsletterAsked, setNewsletterAsked] = useState(false)
  const landing = useLandingMeasure()

  useEffect(() => { shownAt.current = performance.now() }, [])

  /** An edited field's error goes at once, not at the next "Continue" (as in the offer's form). */
  const clearError = (field: StepField<'plan_form'>) => setErrors(e => (e[field] == null ? e : { ...e, [field]: undefined }))
  const edit = (field: StepField<'plan_form'>, patch: Partial<PlanFormValues>) => {
    setValues(v => ({ ...v, ...patch }))
    clearError(field)
  }
  const setValue = (key: TextKey) => (value: string) => edit(key, { [key]: value })

  async function send() {
    if (sending.current) return
    // Every step was checked on the way; a field left wrong on an earlier one sends the angler back to it.
    const all = validatePlanForm(values)
    const back = FORM_STEPS.plan_form.findIndex((_, i) => Object.keys(errorsOnStep('plan_form', i, all)).length > 0)
    if (back >= 0) {
      setErrors(errorsOnStep('plan_form', back, all))
      setCurrent(back)
      return
    }
    sending.current = true
    setState('sending')
    const body = planFormBody(values, picked, pageSlug)
    const anglers = body.party_size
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
      setNewsletterAsked(values.newsletter)
      setState('done')
      // Same Ads/GA call as the v2 form; the trip name is the plan's title or the page — never a guide's name.
      // Not on the admin preview (landing-measure): its test sends are not leads.
      if (landing?.measure !== false) {
        trackSubmitLeadForm({
          value: estimateLeadValue({ tripLength: body.trip_length ?? '4-7', groupSize: anglers, location: country ?? undefined }),
          trip_name: picked?.title ?? pageSlug,
        })
      }
      landing?.formSubmit('plan_form')
      setValues(EMPTY)
      setDates(NO_DATES)
      clear()
    } catch (err) {
      console.error('[plan-form] submit failed:', err instanceof Error ? err.message : 'unknown error')
      setState('error')
      sending.current = false
    }
  }

  /** "Continue": only this step's fields (the step map); the last step sends. */
  const onContinue = (): boolean => {
    const found = errorsOnStep('plan_form', current, validatePlanForm(values))
    setErrors(found)
    const first = stepFields('plan_form', current).find(key => found[key] != null)
    if (first != null) {
      focusField('plan-form', first)
      return false
    }
    if (current === FORM_STEPS.plan_form.length - 1) void send()
    else setCurrent(c => c + 1)
    return true
  }

  if (state === 'done') {
    return (
      <div role="status" className="b3d f-body flex flex-col gap-2 rounded-[20px] p-6" style={{ background: PAGE_BG, color: NAVY }} data-testid="plan-form-done">
        <p className="f-display m-0 text-[22px] font-bold">Thank you — your inquiry is in.</p>
        <p className="m-0 text-[15.5px]" style={{ color: MUTED }}>We will write back by e-mail, usually within a working day. Nothing to pay until your guide confirms the dates.</p>
        {newsletterAsked && <p className="m-0 text-[15.5px]" style={{ color: MUTED }}><NewsletterNextStep /></p>}
      </div>
    )
  }

  const err = (key: TextKey) => ({ invalid: errors[key] != null, describedBy: errors[key] != null ? `plan-${key}-error` : undefined })
  const text = (key: TextKey, placeholder: string, extra: { autoComplete?: string; inputMode?: 'numeric' | 'email' | 'text'; type?: string } = {}) => (
    <TextInput id={`plan-${key}`} name={key} value={values[key]} onChange={e => setValue(key)(e.target.value)} placeholder={placeholder} {...extra} {...err(key)} />
  )
  const choose = (key: TextKey, options: readonly string[]) => (
    <SelectField id={`plan-${key}`} name={key} value={values[key]} onChange={setValue(key)} options={options.map(o => ({ value: o, label: o }))} {...err(key)} />
  )

  const FIELDS: Record<StepField<'plan_form'>, ReactNode> = {
    dateWindow: (
      <Field id="plan-dateWindow" field="dateWindow" group label="Date window" required error={errors.dateWindow}>
        <DatesPicker
          modeName="plan-dates-mode"
          monthName="plan-month"
          exact="range"
          minDays={LANDING_MIN_DAYS}
          maxDays={MAX_BRIEF_DAYS}
          value={dates}
          onChange={patch => {
            const next = { ...dates, ...patch }
            setDates(next)
            setValue('dateWindow')(datesText(next))
          }}
        />
      </Field>
    ),
    days: (
      <Field id="plan-days" field="days" group label="Days of fishing" required error={errors.days}>
        <PillPick name="days" value={values.days === '' ? null : values.days} onChange={setValue('days')} options={DAY_OPTIONS} invalid={errors.days != null} describedBy={errors.days != null ? 'plan-days-error' : undefined} />
      </Field>
    ),
    anglers: <Field id="plan-anglers" field="anglers" label="Anglers" required hint={PEOPLE_HINT} error={errors.anglers}>{text('anglers', '2', { inputMode: 'numeric' })}</Field>,
    nonAnglers: <Field id="plan-nonAnglers" field="nonAnglers" label="Not fishing" optional error={errors.nonAnglers}>{text('nonAnglers', '0', { inputMode: 'numeric' })}</Field>,
    experience: <Field id="plan-experience" field="experience" label="Experience" optional error={errors.experience}>{choose('experience', EXPERIENCE_OPTIONS)}</Field>,
    wading: (
      <WadingQuestion
        name="plan-wading"
        field="wading"
        texts={texts}
        value={values.wading}
        note={values.wadingNote}
        onChange={wading => edit('wading', { wading })}
        onNote={wadingNote => edit('wading', { wadingNote })}
      />
    ),
    species: (
      <SpeciesQuestion
        name="plan-species"
        field="species"
        texts={texts}
        species={species}
        value={{ species: values.species, any: values.speciesAny }}
        onChange={next => edit('species', { species: [...next.species], speciesAny: next.any })}
      />
    ),
    stay: <Field id="plan-stay" field="stay" label="Where to stay" optional error={errors.stay}>{choose('stay', STAY_OPTIONS)}</Field>,
    name: <Field id="plan-name" field="name" label="Your name" required error={errors.name}>{text('name', 'First and last name', { autoComplete: 'name' })}</Field>,
    email: <Field id="plan-email" field="email" label="E-mail" required error={errors.email}>{text('email', 'you@example.com', { autoComplete: 'email', inputMode: 'email', type: 'email' })}</Field>,
    phone: (
      <Field id="plan-phone" field="phone" label="Phone" optional error={errors.phone}>
        <PhoneInput id="plan-phone" name="phone" answer={values} travellingFrom={values.country} onAnswer={patch => setValues(v => ({ ...v, ...patch }))} onEdit={() => clearError('phone')} {...err('phone')} />
      </Field>
    ),
    country: (
      <Field id="plan-country" field="country" label="Travelling from" optional>
        <SelectField id="plan-country" name="country" value={values.country} onChange={setValue('country')} options={ANGLER_COUNTRIES.map(c => ({ value: c.code, label: c.name }))} autoComplete="country" />
      </Field>
    ),
    newsletter: <NewsletterCheck checked={values.newsletter} onChange={newsletter => edit('newsletter', { newsletter })} />,
  }

  return (
    <FormSteps
      formType="plan_form"
      current={current}
      onContinue={onContinue}
      onBack={() => { setErrors({}); setCurrent(c => Math.max(0, c - 1)) }}
      sending={state === 'sending'}
      error={state === 'error' ? 'We could not send that. Please try again, or write to us directly.' : null}
      className="b3d relative rounded-[20px] p-5 sm:p-7"
      style={{ background: PAGE_BG, color: NAVY }}
      testId="plan-form"
      head={(
        <>
          <InquiryTrapField inputRef={trapRef} />
          {picked != null && (
            <div className="f-body flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-[15px]" style={{ background: CREAM }} data-testid="plan-form-picked">
              <span>Plan: <b>{picked.title}</b> <span style={{ color: MUTED }}>· planned by {picked.guideFirstName}</span></span>
              <button type="button" onClick={clear} className="text-[14px] font-semibold underline" style={{ color: NAVY }}>Remove</button>
            </div>
          )}
        </>
      )}
      footer={note != null ? <p className="f-body m-0 text-[14px]" style={{ lineHeight: 1.5, color: INK }}>{note}</p> : null}
      renderStep={i => (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {stepFields('plan_form', i).map(key => (
            <div key={key} className={key === 'days' || key === 'dateWindow' || key === 'wading' || key === 'species' || key === 'newsletter' ? 'sm:col-span-2' : ''}>{FIELDS[key]}</div>
          ))}
        </div>
      )}
    />
  )
}
