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
 * Days (design pass 2, tj 2026-12-09): "How many days of fishing?" offers no bucket under the form's
 * minimum (FORM_MIN_DAYS.plan_form = 2) and is required; it goes to `trip_length` with
 * `form_type: 'plan_form'`, and the API refuses fewer days for this form.
 *
 * Decision 6: no `brief`. Anglers → `party_size`, phone and country → their columns, the rest → one
 * labelled `message`. Name and e-mail are added to the mockup's fields (decision, condition 1): the
 * API cannot file an inquiry without them, and FA could not reply.
 *
 * The form's fields and messages are code (PAGES.md "Edytowalność": forms stay in code); the
 * section's heading, subtitle and note are the panel's.
 */

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { InquiryTrapField, TRAP_FIELD_NAME, elapsedSinceShown } from '@/components/inquiry/InquiryTrapField'
import { CREAM, INK, PAGE_BG, LINE, MUTED, NAVY, buttonClass, primaryButtonStyle } from '@/components/site/ui'
import { ANGLER_COUNTRIES } from '@/lib/angler-countries'
import { firstTouchInquiryFields } from '@/lib/first-touch'
import { getStoredGclid } from '@/lib/gclid'
import { trackSubmitLeadForm } from '@/lib/gtag'
import { estimateLeadValue } from '@/lib/leadValue'
import { getStoredUtm } from '@/lib/utm'
import { FORM_MIN_DAYS } from '@/lib/landing/form-rules'
import { tripLengthFromDays, tripLengthOf, tripLengthOptions } from '@/lib/inquiries/trip-length'
import { usePlanPick } from './plan-pick'

const EXPERIENCE_OPTIONS = ['New to fly fishing', 'Some experience', 'Experienced'] as const
const STAY_OPTIONS = ['Lodge, arranged by the guide', 'Own base (hotel, campervan)', 'Not sure yet'] as const
/** The day buckets this form offers: none shorter than its minimum of 2 days. */
const DAY_OPTIONS = tripLengthOptions(FORM_MIN_DAYS.plan_form)

export type PlanFormValues = {
  name: string
  email: string
  country: string
  dateWindow: string
  /** A `trip_length` bucket ('2-3', '4-7', '7+'). */
  days: string
  anglers: string
  nonAnglers: string
  experience: string
  fish: string
  stay: string
  phone: string
}

type Errors = Partial<Record<keyof PlanFormValues, string>>

const EMPTY: PlanFormValues = { name: '', email: '', country: '', dateWindow: '', days: '', anglers: '', nonAnglers: '', experience: '', fish: '', stay: '', phone: '' }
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
  if (v.dateWindow.trim() === '') e.dateWindow = 'Roughly when, and for how long.'
  else if (v.dateWindow.trim().length > 120) e.dateWindow = 'At most 120 characters.'
  const days = tripLengthOf(v.days)
  if (days == null || tripLengthFromDays(days) < FORM_MIN_DAYS.plan_form) e.days = `How many days of fishing (at least ${FORM_MIN_DAYS.plan_form}).`
  const anglers = wholeNumber(v.anglers)
  if (anglers == null || anglers < 1 || anglers > MAX_PEOPLE) e.anglers = `How many anglers (1–${MAX_PEOPLE}).`
  if (v.nonAnglers.trim() !== '') {
    const n = wholeNumber(v.nonAnglers)
    if (n == null || n > MAX_PEOPLE) e.nonAnglers = `0–${MAX_PEOPLE}.`
  }
  if (v.fish.trim().length > 200) e.fish = 'At most 200 characters.'
  if (v.phone.trim().length > 50) e.phone = 'At most 50 characters.'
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
  if (v.fish.trim() !== '') lines.push(`Fish you want: ${v.fish.trim()}`)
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
    angler_phone: v.phone.trim() === '' ? null : v.phone.trim(),
    // 'ZZ' is "somewhere else" — not a dialling region.
    angler_phone_country: v.country === '' || v.country === 'ZZ' ? null : v.country,
    party_size: wholeNumber(v.anglers) ?? 1,
    requested_dates: [] as string[],
    message: planFormMessage(v, plan),
    trip_length: tripLengthOf(v.days),
    page_slug: pageSlug,
    form_type: 'plan_form' as const,
  }
}

const inputClass = 'f-body w-full rounded-xl px-3.5 py-3 text-[15.5px] outline-none focus-visible:ring-2 focus-visible:ring-[#E67E50]'
const inputStyle = (bad: boolean) => ({ background: '#FFFFFF', border: `1.5px solid ${bad ? '#B42318' : LINE}`, color: NAVY, minHeight: 48 })

export function PlanForm({ pageSlug, country, note }: { pageSlug: string; country: string | null; note: string | null }) {
  const { picked, clear } = usePlanPick()
  const [values, setValues] = useState<PlanFormValues>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const trapRef = useRef<HTMLInputElement | null>(null)
  const shownAt = useRef<number | null>(null)
  const sending = useRef(false)

  useEffect(() => { shownAt.current = performance.now() }, [])

  const set = (key: keyof PlanFormValues) => (e: { target: { value: string } }) => setValues(v => ({ ...v, [key]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (sending.current) return
    const found = validatePlanForm(values)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      const first = Object.keys(found)[0]
      document.getElementById(`plan-${first}`)?.focus()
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
      setState('done')
      // Same Ads/GA call as the v2 form; the trip name is the plan's title or the page — never a guide's name.
      trackSubmitLeadForm({
        value: estimateLeadValue({ tripLength: body.trip_length ?? '4-7', groupSize: anglers, location: country ?? undefined }),
        trip_name: picked?.title ?? pageSlug,
      })
      setValues(EMPTY)
      clear()
    } catch (err) {
      console.error('[plan-form] submit failed:', err instanceof Error ? err.message : 'unknown error')
      setState('error')
      sending.current = false
    }
  }

  if (state === 'done') {
    return (
      <div role="status" className="b3d f-body flex flex-col gap-2 rounded-[20px] p-6" style={{ background: PAGE_BG, color: NAVY }} data-testid="plan-form-done">
        <p className="f-display m-0 text-[22px] font-bold">Thank you — your inquiry is in.</p>
        <p className="m-0 text-[15.5px]" style={{ color: MUTED }}>We will write back by e-mail, usually within a working day. Nothing to pay until your guide confirms the dates.</p>
      </div>
    )
  }

  const field = (key: keyof PlanFormValues, label: string, input: ReactNode, required = false) => (
    <label className="flex min-w-0 flex-col gap-1.5" htmlFor={`plan-${key}`}>
      <span className="f-body text-[14px] font-bold" style={{ color: NAVY }}>{label}{required && <span aria-hidden="true" style={{ color: '#B42318' }}> *</span>}</span>
      {input}
      {errors[key] != null && <span id={`plan-${key}-error`} className="f-body text-[13.5px] font-semibold" style={{ color: '#B42318' }}>{errors[key]}</span>}
    </label>
  )
  const text = (key: keyof PlanFormValues, type: string, placeholder: string, required = false, autoComplete?: string) => (
    <input
      id={`plan-${key}`}
      name={key}
      type={type}
      value={values[key]}
      onChange={set(key)}
      placeholder={placeholder}
      autoComplete={autoComplete}
      required={required}
      aria-invalid={errors[key] != null || undefined}
      aria-describedby={errors[key] != null ? `plan-${key}-error` : undefined}
      className={inputClass}
      style={inputStyle(errors[key] != null)}
    />
  )
  const select = (key: keyof PlanFormValues, options: readonly (string | { value: string; label: string })[], required = false) => (
    <select
      id={`plan-${key}`}
      name={key}
      value={values[key]}
      onChange={set(key)}
      required={required}
      aria-invalid={errors[key] != null || undefined}
      aria-describedby={errors[key] != null ? `plan-${key}-error` : undefined}
      className={inputClass}
      style={inputStyle(errors[key] != null)}
    >
      <option value="">Choose…</option>
      {options.map(o => typeof o === 'string'
        ? <option key={o} value={o}>{o}</option>
        : <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )

  return (
    <form onSubmit={submit} noValidate className="b3d relative flex flex-col gap-5 rounded-[20px] p-5 sm:p-7" style={{ background: PAGE_BG, color: NAVY }} data-testid="plan-form">
      <InquiryTrapField inputRef={trapRef} />
      {picked != null && (
        <div className="f-body flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-[15px]" style={{ background: CREAM }} data-testid="plan-form-picked">
          <span>Plan: <b>{picked.title}</b> <span style={{ color: MUTED }}>· planned by {picked.guideFirstName}</span></span>
          <button type="button" onClick={clear} className="text-[14px] font-semibold underline" style={{ color: NAVY }}>Remove</button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {field('dateWindow', 'Date window', text('dateWindow', 'text', 'e.g. mid-June', true), true)}
        {field('days', 'Days of fishing', select('days', DAY_OPTIONS, true), true)}
        {field('anglers', 'Anglers', text('anglers', 'text', '2', true), true)}
        {field('nonAnglers', 'Not fishing', text('nonAnglers', 'text', '0'))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {field('experience', 'Experience', select('experience', EXPERIENCE_OPTIONS))}
        {field('fish', 'Fish you want', text('fish', 'text', 'e.g. brown trout, char'))}
        {field('stay', 'Where to stay', select('stay', STAY_OPTIONS))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {field('name', 'Your name', text('name', 'text', 'First and last name', true, 'name'), true)}
        {field('email', 'E-mail', text('email', 'email', 'you@example.com', true, 'email'), true)}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {field('phone', 'Phone, for a short call', text('phone', 'tel', '+1 …', false, 'tel'))}
        {field('country', 'Travelling from', (
          <select id="plan-country" name="country" value={values.country} onChange={set('country')} autoComplete="country" className={inputClass} style={inputStyle(false)}>
            <option value="">Choose…</option>
            {ANGLER_COUNTRIES.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        ))}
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
