'use client'

/**
 * "Get my suggestion" (FA-7.07) — the block's button and the short form it opens. O-58 (tj,
 * 2026-12-08): four questions — when, how many days, which fish or style, experience — plus how many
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
 * when, fish / style and experience → `message`.
 *
 * Required, as on FA-7.08's plan form: when, days, anglers, name, e-mail. Fish / style and experience
 * may stay empty. The form's fields and messages are code (PAGES.md: forms stay in code); the block's
 * heading, text, button, benefits and the note are the panel's.
 */

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type Ref, type RefObject } from 'react'
import { InquiryTrapField, TRAP_FIELD_NAME, elapsedSinceShown } from '@/components/inquiry/InquiryTrapField'
import { CREAM, INK, LINE, MUTED, NAVY, SALMON_ON_DARK, buttonClass, primaryButtonStyle } from '@/components/site/ui'
import { ANGLER_COUNTRIES } from '@/lib/angler-countries'
import { firstTouchInquiryFields } from '@/lib/first-touch'
import { getStoredGclid } from '@/lib/gclid'
import { trackSubmitLeadForm } from '@/lib/gtag'
import { estimateLeadValue } from '@/lib/leadValue'
import { getStoredUtm } from '@/lib/utm'

/** The section's anchor: the CTA band's "Suggest a trip" points at it, and opens the form. */
export const SUGGESTION_ANCHOR = 'suggest'

/** `inquiries.trip_length` takes exactly these values (CHECK inquiries_trip_length_check). */
const DAY_OPTIONS = [
  { value: '1', label: '1 day' },
  { value: '2-3', label: '2–3 days' },
  { value: '4-7', label: '4–7 days' },
  { value: '7+', label: 'More than 7 days' },
] as const
type TripLength = (typeof DAY_OPTIONS)[number]['value']

const EXPERIENCE_OPTIONS = ['New to fly fishing', 'Some experience', 'Experienced'] as const

export type SuggestionValues = {
  when: string
  days: string
  fish: string
  experience: string
  anglers: string
  name: string
  email: string
  country: string
}

type Errors = Partial<Record<keyof SuggestionValues, string>>

const EMPTY: SuggestionValues = { when: '', days: '', fish: '', experience: '', anglers: '', name: '', email: '', country: '' }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_ANGLERS = 20

function wholeNumber(value: string): number | null {
  return /^\d{1,3}$/.test(value.trim()) ? Number(value.trim()) : null
}

function tripLength(value: string): TripLength | null {
  return DAY_OPTIONS.find(o => o.value === value)?.value ?? null
}

/** What the form refuses before it sends (the API checks again). */
export function validateSuggestion(v: SuggestionValues): Errors {
  const e: Errors = {}
  if (v.when.trim() === '') e.when = 'A month or rough dates.'
  else if (v.when.trim().length > 120) e.when = 'At most 120 characters.'
  if (tripLength(v.days) == null) e.days = 'How many days of fishing.'
  if (v.fish.trim().length > 200) e.fish = 'At most 200 characters.'
  const anglers = wholeNumber(v.anglers)
  if (anglers == null || anglers < 1 || anglers > MAX_ANGLERS) e.anglers = `How many anglers (1–${MAX_ANGLERS}).`
  if (v.name.trim() === '') e.name = 'Your name.'
  else if (v.name.trim().length > 100) e.name = 'At most 100 characters.'
  if (!EMAIL_RE.test(v.email.trim())) e.email = 'An address we can reply to.'
  return e
}

/** One labelled message: every answer that has no column of its own. */
function suggestionMessage(v: SuggestionValues): string {
  const lines = ['Get my suggestion', `When: ${v.when.trim()}`]
  if (v.fish.trim() !== '') lines.push(`Fish / style: ${v.fish.trim()}`)
  if (v.experience !== '') lines.push(`Experience: ${v.experience}`)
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
    party_size: wholeNumber(v.anglers) ?? 0,
    trip_length: tripLength(v.days),
    requested_dates: [] as string[],
    message: suggestionMessage(v),
    page_slug: pageSlug,
  }
}

const inputClass = 'f-body w-full rounded-xl px-3.5 py-3 text-[15.5px] outline-none focus-visible:ring-2 focus-visible:ring-[#E67E50]'
const inputStyle = (bad: boolean) => ({ background: '#FFFFFF', border: `1.5px solid ${bad ? '#B42318' : LINE}`, color: NAVY, minHeight: 48 })

function SuggestionForm({ pageSlug, country, note, firstFieldRef }: {
  pageSlug: string
  country: string | null
  note: string | null
  firstFieldRef: RefObject<HTMLInputElement | null>
}) {
  const [values, setValues] = useState<SuggestionValues>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const trapRef = useRef<HTMLInputElement | null>(null)
  const shownAt = useRef<number | null>(null)
  const sending = useRef(false)

  // Shown = opened: the minimum fill time counts from here, not from the page load.
  useEffect(() => { shownAt.current = performance.now() }, [])

  const set = (key: keyof SuggestionValues) => (e: { target: { value: string } }) => setValues(v => ({ ...v, [key]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (sending.current) return
    const found = validateSuggestion(values)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      document.getElementById(`suggest-${Object.keys(found)[0]}`)?.focus()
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
    } catch (err) {
      console.error('[suggestion-form] submit failed:', err instanceof Error ? err.message : 'unknown error')
      setState('error')
      sending.current = false
    }
  }

  if (state === 'done') {
    return (
      <div role="status" className="f-body flex flex-col gap-2 rounded-[20px] p-6" style={{ background: CREAM, color: NAVY }} data-testid="suggestion-done">
        <p className="f-display m-0 text-[22px] font-bold">Thank you — your answers are in.</p>
        <p className="m-0 text-[15.5px]" style={{ color: MUTED }}>We will write back by e-mail with one trip that fits. Nothing to pay until a guide confirms your date.</p>
      </div>
    )
  }

  const field = (key: keyof SuggestionValues, label: string, input: ReactNode, required = false) => (
    <label className="flex min-w-0 flex-col gap-1.5" htmlFor={`suggest-${key}`}>
      <span className="f-body text-[14px] font-bold" style={{ color: NAVY }}>{label}{required && <span aria-hidden="true" style={{ color: '#B42318' }}> *</span>}</span>
      {input}
      {errors[key] != null && <span id={`suggest-${key}-error`} className="f-body text-[13.5px] font-semibold" style={{ color: '#B42318' }}>{errors[key]}</span>}
    </label>
  )
  const text = (key: keyof SuggestionValues, type: string, placeholder: string, required = false, autoComplete?: string, ref?: Ref<HTMLInputElement>) => (
    <input
      ref={ref}
      id={`suggest-${key}`}
      name={key}
      type={type}
      value={values[key]}
      onChange={set(key)}
      placeholder={placeholder}
      autoComplete={autoComplete}
      required={required}
      aria-invalid={errors[key] != null || undefined}
      aria-describedby={errors[key] != null ? `suggest-${key}-error` : undefined}
      className={inputClass}
      style={inputStyle(errors[key] != null)}
    />
  )
  const select = (key: keyof SuggestionValues, options: readonly { value: string; label: string }[], required = false, autoComplete?: string) => (
    <select
      id={`suggest-${key}`}
      name={key}
      value={values[key]}
      onChange={set(key)}
      required={required}
      autoComplete={autoComplete}
      aria-invalid={errors[key] != null || undefined}
      aria-describedby={errors[key] != null ? `suggest-${key}-error` : undefined}
      className={inputClass}
      style={inputStyle(errors[key] != null)}
    >
      <option value="">Choose…</option>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )

  return (
    <form onSubmit={submit} noValidate className="relative flex flex-col gap-5 rounded-[20px] p-5 sm:p-7" style={{ background: CREAM, color: NAVY }} data-testid="suggestion-form">
      <InquiryTrapField inputRef={trapRef} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {field('when', 'When are you coming?', text('when', 'text', 'e.g. July, or 10–20 August', true, undefined, firstFieldRef), true)}
        {field('days', 'How many days of fishing?', select('days', DAY_OPTIONS, true), true)}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {field('fish', 'Which fish, or what kind of fishing?', text('fish', 'text', 'e.g. salmon, big brown trout, dry fly'))}
        {field('experience', 'Your experience', select('experience', EXPERIENCE_OPTIONS.map(o => ({ value: o, label: o }))))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {field('anglers', 'How many anglers?', text('anglers', 'text', '2', true), true)}
        {field('name', 'Your name', text('name', 'text', 'First and last name', true, 'name'), true)}
        {field('email', 'E-mail', text('email', 'email', 'you@example.com', true, 'email'), true)}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {field('country', 'Travelling from', select('country', ANGLER_COUNTRIES.map(c => ({ value: c.code, label: c.name })), false, 'country'))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {note != null && <p className="f-body m-0 max-w-[560px] text-[14px]" style={{ lineHeight: 1.5, color: INK }}>{note}</p>}
        <button type="submit" disabled={state === 'sending'} className={`${buttonClass.primary} min-w-[160px]`} style={{ ...primaryButtonStyle, minHeight: 52 }}>
          {state === 'sending' ? 'Sending…' : 'Send'}
        </button>
      </div>
      {state === 'error' && (
        <p role="alert" className="f-body m-0 text-[14.5px] font-semibold" style={{ color: '#B42318' }}>We could not send that. Please try again, or write to us directly.</p>
      )}
    </form>
  )
}

/**
 * The block's interactive part: the button (with its note) under the server-drawn heading, the
 * server-drawn benefits beside it, and the form under both once opened. The form also opens when
 * the page is reached at, or moves to, `#suggest` (the CTA band's link).
 */
export function SuggestionBlock({ head, benefits, buttonLabel, buttonNote, pageSlug, country, note }: {
  head: ReactNode
  benefits: ReactNode
  buttonLabel: string
  buttonNote: string | null
  pageSlug: string
  country: string | null
  note: string | null
}) {
  const [open, setOpen] = useState(false)
  const formId = useId()
  const firstField = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const fromHash = () => { if (window.location.hash === `#${SUGGESTION_ANCHOR}`) setOpen(true) }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [])

  useEffect(() => { if (open) firstField.current?.focus({ preventScroll: true }) }, [open])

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
            {buttonNote != null && <span className="f-body text-[14.5px]" style={{ color: SALMON_ON_DARK }}>{buttonNote}</span>}
          </div>
        </div>
        {benefits}
      </div>
      <div id={formId} hidden={!open}>
        {open && <SuggestionForm pageSlug={pageSlug} country={country} note={note} firstFieldRef={firstField} />}
      </div>
    </div>
  )
}
