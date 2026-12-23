'use client'

/**
 * The v2 inquiry form (FA-1.55): one set of answers, two frames.
 *
 * S14 shows step 1 inline on the page (`InquiryInline`); every CTA — the sticky widget, the
 * mobile bottom bar, the top bar — opens the same form as a full-screen wizard
 * (`InquiryWizardOverlay`). Both read and write the one state this provider holds, so moving
 * between them never costs an answer, and going back from step 2 to step 1 shows what was
 * typed.
 *
 * It POSTs to `/api/inquiries` — the one inquiry-creation path (FA-0.05) — with the same trap
 * field and elapsed-time signal the v1 widget sends (FA-1.43), plus `brief`. The rate limiter,
 * the honeypot and the minimum fill time therefore apply to this form exactly as they do to
 * the old one; nothing here asks for an exception, and the server would not grant one.
 *
 * The v1 widget (`src/components/inquiry/InquiryWidget.tsx`) is untouched: the only things
 * shared with it are the trap field and the stored UTM/gclid/first-touch readers.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { InquiryTrapField, TRAP_FIELD_NAME, elapsedSinceShown } from '@/components/inquiry/InquiryTrapField'
import { focusTargetOf, scrollToField } from '@/components/inquiry/scroll-to-field'
import { useExperienceFunnel } from '@/components/analytics/experience-funnel'
import { useLandingMeasure } from '@/components/analytics/landing-measure'
import { trackSubmitLeadForm } from '@/lib/gtag'
import { estimateLeadValue } from '@/lib/leadValue'
import { partySizeFromBrief, tripLengthFromBrief } from '@fa/core/inquiries/brief'
import { getStoredGclid } from '@/lib/gclid'
import { getStoredUtm } from '@/lib/utm'
import { firstTouchInquiryFields } from '@/lib/first-touch'
import { safeHttpUrl } from '@fa/db/shared/safe-http-url'
import {
  briefFromAnswers,
  clearAnswers,
  firstInvalidField,
  initialAnswers,
  loadAnswers,
  saveAnswers,
  validateStep,
  type WizardAnswers,
  type WizardErrors,
  type WizardPageRules,
  type WizardStep,
} from './wizard-state'
import { StepAngler, StepContact, StepTrip, WizardStepFields, type WizardPageInfo } from './wizard-steps'
import { FormSteps } from '@/components/forms/form-steps'
import { NewsletterNextStep } from '@/components/forms/newsletter'
import { FORM_STEPS } from '@/lib/forms/form-steps'
import { loadPhoneField, phoneFields } from '@/lib/forms/phone'
import { Progress, mutedText, rangeLabel } from './wizard-fields'
import WhatsAppLine from '@/components/experience-v2/whatsapp-line'
import { cardShadow } from '@/components/experience-v2/offer-box'
import { CREAM, LINE, PAGE_BG, NAVY, SAND, buttonClass, primaryButtonStyle } from '@/components/site/ui'

const TOTAL_STEPS = 3

/** Each step's name in the GA4 funnel (FA-1.60) — the step components' own names. */
const FUNNEL_STEP_NAMES: Record<WizardStep, string> = {
  1: 'trip',
  2: 'angler',
  3: 'contact',
}

export interface InquiryWizardPage extends WizardPageInfo {
  /**
   * The canonical page the inquiry is filed against — an alias slug has already resolved. Null on
   * a page built from sections whose picked option has no offer (design pass 2): the inquiry then
   * goes in with `page_slug` alone and FA assigns the offer in /admin/inquiries.
   */
  experiencePageId: string | null
  experienceName:   string
  /** `experience_pages.country` — the region of the lead value sent to Ads, as on v1. */
  country:          string
  responseSlaHours: number
  /** The licence's first `http(s)` link (`license_info.links`, legacy `buy_url`), or null. */
  licenseUrl:       string | null
  /**
   * The page's WhatsApp link, or null. A phone has no calculator card, so step 1 of the form
   * carries the card's "Write to us on WhatsApp" line under "Next" (FA-1.99, D5).
   */
  whatsappUrl?:     string | null
  /**
   * FA-7.04 — the page the form sits on when it is not an offer page (a page built from sections,
   * `iceland/day-trips`), sent as `page_slug`. On an offer page the funnel provider supplies it
   * (with `page_version`) and this stays unset.
   */
  pageSlug?:        string | null
  /** The option the visitor picked on a page built from sections ("Classic"), sent as `selected_option`. */
  selectedOption?:  string | null
  /**
   * Design pass 2: the form the inquiry comes from on a page built from sections, sent as
   * `form_type` — with no offer, the API checks the page carries a visible form of that type.
   */
  formType?:        'inquiry_form'
}

/**
 * Where the form's answers are kept between reloads: per page (tj 2026-12-13). A page built from
 * sections keys by its own slug, whichever option is picked — keying by the option's offer shared
 * the answers with that offer's own page (a month picked on /iceland/day-trips showed up on the NZ
 * offer). A v2 offer page has no `pageSlug` and keys by its offer id, which no landing key matches.
 */
function answersKey(page: Pick<InquiryWizardPage, 'experiencePageId' | 'pageSlug'>): string {
  return page.pageSlug != null ? `page:${page.pageSlug}` : (page.experiencePageId ?? 'page:')
}

type SubmitState = 'idle' | 'sending' | 'done' | 'error'

/** The step-1 answers the widget collects on its own. */
export type WidgetTrip = Partial<Pick<WizardAnswers, 'datesMode' | 'dateFrom' | 'flexMonth' | 'days' | 'anglers'>>

interface WizardValue {
  page:    InquiryWizardPage
  answers: WizardAnswers
  errors:  WizardErrors
  step:    WizardStep
  isOpen:  boolean
  submitState: SubmitState
  errorMessage: string | null
  set:     <K extends keyof WizardAnswers>(key: K, value: WizardAnswers[K]) => void
  /**
   * The visitor started on the form from outside it — a field of the sticky widget. Counts
   * as `form_open` and step 1 in the funnel (FA-1.60); does nothing else.
   */
  started: () => void
  /** Opens the full-screen wizard at `step`, keeping every answer given so far. */
  openAt:  (step: WizardStep) => void
  /**
   * What the sticky widget's CTA does: hand over the trip answers the visitor already gave
   * up there (FA-1.53 kept them in local state for exactly this), then open at step 2 — or
   * at step 1, when what they picked is not enough to leave it (an "exact dates" choice with
   * no date, say).
   */
  startFromWidget: (trip: WidgetTrip) => void
  /**
   * What the inline form's "Continue" does: validate step 1 — always step 1, whatever step
   * the overlay was closed on — and open at step 2. `next()` would validate the remembered
   * step instead and, after a closed overlay on step 2, silently refuse to open.
   */
  continueFromInline: () => void
  close:   () => void
  /**
   * The card on a page built from sections (design pass 2, batch 8): checks the current step (the
   * step map) and moves on inside the card — it never opens the full-screen form; on the last step
   * it sends. `field` is the first question with an error (null when the page's own guard stopped it).
   */
  cardContinue: () => { ok: true } | { ok: false; field: keyof WizardAnswers | null }
  /** Validates the current step; advances, or shows what is missing. */
  next:    () => void
  back:    () => void
  submit:  () => void
}

const WizardContext = createContext<WizardValue | null>(null)

function useInquiryWizard(): WizardValue {
  const value = useContext(WizardContext)
  if (value == null) throw new Error('useInquiryWizard must be used inside <InquiryWizardProvider>')
  return value
}

/**
 * For components that may or may not sit inside the provider — the widget's CTA is the same
 * component on a v2 page (where it opens the wizard) and in the preview (where it does too),
 * but it must not throw if it is ever rendered without one.
 */
export function useInquiryWizardOptional(): WizardValue | null {
  return useContext(WizardContext)
}

/**
 * `guard` (FA-7.04): asked before the form moves on from step 1, opens, or sends. It returns false
 * when the page has something still to answer outside the form — on a page built from sections, the
 * offer the inquiry is pinned to — and shows that itself; the form then stays where it is.
 */
export function InquiryWizardProvider({ page, guard, children }: {
  page: InquiryWizardPage
  guard?: () => boolean
  children: ReactNode
}) {
  const rules: WizardPageRules = useMemo(() => ({
    minDays:    page.minDays,
    maxDays:    page.maxDays,
    pickDays:   page.pickDays === true,
  }), [page])

  const [answers, setAnswers] = useState<WizardAnswers>(() => initialAnswers(rules))
  const [step, setStep]       = useState<WizardStep>(1)
  const [isOpen, setIsOpen]   = useState(false)
  const [attempted, setAttempted] = useState<Record<WizardStep, boolean>>({ 1: false, 2: false, 3: false })
  const [submitState, setSubmitState]   = useState<SubmitState>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // The elapsed-time signal (FA-1.43) is measured from the first paint of the form on the
  // page, not from opening the overlay: a visitor who read the page and then opened the
  // wizard has genuinely been here a while, and the server only cares about "too fast".
  const shownAt = useRef<number | null>(null)
  const trapRef = useRef<HTMLInputElement>(null)
  const sending = useRef(false)

  // FA-1.61 — a failed validation sends the angler to the first invalid question of the step
  // (scroll + focus). It is a request, honoured in an effect, so the error text — which the
  // group's `aria-describedby` points at — is already in the DOM when focus lands. `n` makes a
  // second attempt on the same question a new request.
  const bodyRef = useRef<HTMLDivElement>(null)
  const [focusRequest, setFocusRequest] = useState<{ field: keyof WizardAnswers; n: number } | null>(null)

  const sendToFirstError = useCallback((target: WizardStep, errors: WizardErrors) => {
    const field = firstInvalidField(target, errors)
    if (field != null) setFocusRequest(previous => ({ field, n: (previous?.n ?? 0) + 1 }))
  }, [])

  useEffect(() => {
    // Scoped to the overlay's own body: S14 renders step 1 inline too, with the same keys.
    if (focusRequest != null) scrollToField(bodyRef.current, focusRequest.field)
  }, [focusRequest])

  // sessionStorage only after mount — the server render must not depend on it.
  const storeKey = answersKey(page)
  useEffect(() => {
    shownAt.current = performance.now()
    setAnswers(current => loadAnswers(storeKey, current))
  }, [storeKey])

  useEffect(() => {
    if (submitState === 'done') return
    saveAnswers(storeKey, answers)
  }, [answers, storeKey, submitState])

  // FA-1.60 — the funnel. Opening the form in any way, or touching any field of step 1, is
  // `form_open` and entering step 1: step 1 is on the page itself (S14) and the widget's CTA
  // may skip straight to step 2 with the trip answers it collected, so "the overlay showed
  // step 1" would miss most visitors. Steps 2 and 3 count when the form moves onto them.
  // The once-per-page-load guard is the funnel provider's; outside one this is a no-op.
  const funnel = useExperienceFunnel()
  // A page built from sections (/iceland/day-trips): its web_events and, on its admin preview, no
  // measuring at all (landing-measure). Null on an offer page.
  const landing = useLandingMeasure()

  const started = useCallback(() => {
    funnel?.formOpen()
    funnel?.formStep({ step: FUNNEL_STEP_NAMES[1], step_index: 1, total_steps: TOTAL_STEPS })
  }, [funnel])

  useEffect(() => {
    if (step === 1) return
    funnel?.formStep({ step: FUNNEL_STEP_NAMES[step], step_index: step, total_steps: TOTAL_STEPS })
  }, [step, funnel])

  const set = useCallback(<K extends keyof WizardAnswers>(key: K, value: WizardAnswers[K]) => {
    started()
    setAnswers(current => ({ ...current, [key]: value }))
  }, [started])

  const errors = attempted[step] ? validateStep(step, answers, rules) : {}

  const openAt = useCallback((target: WizardStep) => {
    started()
    setStep(target)
    setIsOpen(true)
  }, [started])

  const close = useCallback(() => setIsOpen(false), [])

  // Read in an event handler, never during render — so it is the answers as of the last
  // committed render, which is what a click on the widget's CTA should merge into.
  const answersRef = useRef(answers)
  useEffect(() => { answersRef.current = answers }, [answers])

  const startFromWidget = useCallback((trip: WidgetTrip) => {
    if (guard != null && !guard()) return
    started()
    const merged = { ...answersRef.current, ...trip }
    setAnswers(merged)
    const stepOneDone = Object.keys(validateStep(1, merged, rules)).length === 0
    setAttempted(a => ({ ...a, 1: a[1] || !stepOneDone }))
    setStep(stepOneDone ? 2 : 1)
    setIsOpen(true)
  }, [rules, started, guard])

  const continueFromInline = useCallback(() => {
    if (guard != null && !guard()) return
    started()
    setAttempted(a => ({ ...a, 1: true }))
    const stepOneDone = Object.keys(validateStep(1, answersRef.current, rules)).length === 0
    // Invalid: stay on step 1 so the inline form shows step-1 errors, not a stale step's.
    setStep(stepOneDone ? 2 : 1)
    if (stepOneDone) setIsOpen(true)
  }, [rules, started, guard])

  const submit = useCallback(async () => {
    if (sending.current) return
    if (guard != null && !guard()) return
    setAttempted(a => ({ ...a, 3: true }))
    const errors = validateStep(3, answers, rules)
    if (Object.keys(errors).length > 0) {
      sendToFirstError(3, errors)
      return
    }

    sending.current = true
    setSubmitState('sending')
    setErrorMessage(null)

    const brief = briefFromAnswers(answers, rules)

    try {
      const response = await fetch('/api/inquiries', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          experience_page_id: page.experiencePageId,
          // The last name is optional (tj 2026-12-13): no trailing space when it is left out.
          angler_name:  [answers.firstName.trim(), answers.lastName.trim()].filter(n => n !== '').join(' '),
          angler_email: answers.email.trim(),
          angler_country: answers.country === '' ? null : answers.country,
          ...phoneFields(answers, answers.country),
          newsletter: answers.newsletter,
          // The server derives requested_dates, trip_length and the message summary from the
          // brief; party_size is sent because the schema requires it and is overridden there.
          party_size: answers.anglers,
          message:    answers.extra.trim() === '' ? null : answers.extra.trim(),
          ...(page.selectedOption != null ? { selected_option: page.selectedOption } : {}),
          ...(page.formType != null ? { form_type: page.formType } : {}),
          brief,
          gclid:      getStoredGclid() ?? null,
          utm:        getStoredUtm() ?? null,
          ...firstTouchInquiryFields(),
          ...(funnel != null ? funnel.inquiryFields : page.pageSlug != null ? { page_slug: page.pageSlug } : {}),
          [TRAP_FIELD_NAME]: trapRef.current?.value ?? '',
          form_elapsed_ms:   elapsedSinceShown(shownAt.current, performance.now()),
        }),
      })

      if (!response.ok) {
        const body: unknown = await response.json().catch(() => ({}))
        const detail = typeof body === 'object' && body !== null && 'error' in body
          ? String((body as { error: unknown }).error)
          : `HTTP ${response.status}`
        throw new Error(detail)
      }

      setSubmitState('done')
      // The same call, the same value formula and the same PLN as the v1 widget (FA-1.60, D1):
      // the Ads conversion and SUBMIT_LEAD_FORM. `sending` above keeps it to one per inquiry.
      if (landing?.measure !== false) {
        trackSubmitLeadForm({
          value: estimateLeadValue({
            tripLength: tripLengthFromBrief(brief),
            groupSize:  partySizeFromBrief(brief),
            location:   page.country,
          }),
          trip_name: page.experienceName,
          ...(funnel != null ? { page: funnel.page } : {}),
        })
      }
      if (page.formType != null) landing?.formSubmit(page.formType)
      // Name, e-mail and phone must not outlive the submit in the browser.
      clearAnswers(storeKey)
    } catch (err) {
      // No personal data in the log — the message is the server's, never the form's content.
      console.error('[inquiry-wizard] submit failed:', err instanceof Error ? err.message : 'unknown error')
      setSubmitState('error')
      setErrorMessage('We could not send that. Please try again, or write to us directly.')
      sending.current = false
    }
  }, [answers, page.experiencePageId, page.selectedOption, page.formType, storeKey, page.country, page.experienceName, page.pageSlug, rules, funnel, landing, sendToFirstError, guard])

  const next = useCallback(() => {
    if (guard != null && !guard()) return
    setAttempted(a => ({ ...a, [step]: true }))
    const errors = validateStep(step, answers, rules)
    if (Object.keys(errors).length > 0) {
      sendToFirstError(step, errors)
      return
    }
    if (step === 3) {
      void submit()
      return
    }
    const target = (step + 1) as WizardStep
    setStep(target)
    setIsOpen(true)
  }, [step, answers, rules, submit, sendToFirstError, guard])

  const cardContinue = useCallback((): { ok: true } | { ok: false; field: keyof WizardAnswers | null } => {
    if (guard != null && !guard()) return { ok: false, field: null }
    started()
    setAttempted(a => ({ ...a, [step]: true }))
    const errors = validateStep(step, answers, rules)
    if (Object.keys(errors).length > 0) return { ok: false, field: firstInvalidField(step, errors) }
    if (step === TOTAL_STEPS) void submit()
    else setStep((step + 1) as WizardStep)
    return { ok: true }
  }, [step, answers, rules, submit, guard, started])

  const back = useCallback(() => {
    setStep(current => (current > 1 ? ((current - 1) as WizardStep) : current))
  }, [])

  const value: WizardValue = {
    page, answers, errors, step, isOpen, submitState, errorMessage,
    set, started, openAt, startFromWidget, continueFromInline, close, cardContinue, next, back, submit: () => void submit(),
  }

  return (
    <WizardContext.Provider value={value}>
      {children}
      <InquiryTrapField inputRef={trapRef} />
      <InquiryWizardOverlay bodyRef={bodyRef} />
    </WizardContext.Provider>
  )
}

/** The form's surfaces and buttons, in the 2026-11 redesign's colours (`site/ui.tsx`, FA-1.99). */
const formSurface = { background: CREAM, border: `1px solid ${LINE}` }
const ctaStyle    = { ...primaryButtonStyle, minHeight: 52, fontSize: 17 }
const backStyle   = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, padding: '0 16px', borderRadius: 10, fontSize: 16, fontWeight: 600 }

// ─── S14, inline on the page ──────────────────────────────────────────────────

/** Step 1 in the page's own flow, with the CTA that opens step 2 full-screen. */
export function InquiryInline({ cream3d = false }: {
  /** Landing pages (design pass, tj 2026-12-08): the page's cream with the navy 3D edge. */
  cream3d?: boolean
} = {}) {
  const surface = cream3d ? { className: 'b3d', style: { background: PAGE_BG } } : { className: '', style: formSurface }
  const { page, answers, errors, set, continueFromInline, submitState } = useInquiryWizard()

  if (submitState === 'done') {
    return (
      <div className={`${surface.className} rounded-[20px] p-6`} style={surface.style}>
        <ThankYou testId="inquiry-inline-done" />
      </div>
    )
  }

  return (
    <div
      className={`${surface.className} rounded-[20px] p-5 sm:p-8`}
      style={surface.style}
      data-testid="inquiry-inline"
    >
      <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1fr)_300px] md:gap-12">
        <div>
          <h3 className="f-display mb-2 text-2xl font-bold leading-tight">
            Check availability — two minutes, non-binding
          </h3>
          <p className="mb-5 text-[15px]" style={mutedText}>
            We answer within {page.responseSlaHours} h; the guide&apos;s offer follows.
          </p>
          <StepTrip answers={answers} errors={errors} page={page} set={set} />

          <button
            type="button"
            onClick={continueFromInline}
            className={`${buttonClass.primary} mt-2 w-full`}
            style={ctaStyle}
            data-testid="inquiry-continue"
          >
            Continue →
          </button>
          <p className="mt-2.5 text-center text-[13px]" style={mutedText}>
            Nothing is sent yet — two short steps follow: your fishing, then where to send the offer.
          </p>
        </div>

        <TripSummary />
      </div>
    </div>
  )
}

/**
 * The form in a page's card, in steps (design pass 2, batch 8 — a page built from sections: the
 * inquiry form of day-trips / salmon-day). All three steps of the one form in the card — the steps'
 * questions are the step map's (`inquiry_form`), the same the full-screen form asks — with the
 * page's trip choice (`option`) on step 1. The answers are the provider's, shared with the
 * full-screen form the page's other buttons open; what is sent is the same request.
 */
export function InquiryCard({ option }: { option?: ReactNode }) {
  const { page, answers, errors, set, step, back, cardContinue, submitState, errorMessage } = useInquiryWizard()
  const rootRef = useRef<HTMLDivElement>(null)
  const surface = { className: 'b3d', style: { background: PAGE_BG } }

  if (submitState === 'done') {
    return (
      <div className={`${surface.className} rounded-[20px] p-6`} style={surface.style}>
        <ThankYou testId="inquiry-inline-done" />
      </div>
    )
  }

  const onContinue = () => {
    const result = cardContinue()
    if (!result.ok && result.field != null) {
      const field = result.field
      // After the render that shows the error: the first question with one gets the focus.
      // focusTargetOf: a text field's `data-field` is on the input itself — looking inside it
      // found nothing, and the focus stayed on the Send button (tj 2026-12-13).
      requestAnimationFrame(() => {
        const target = rootRef.current?.querySelector<HTMLElement>(`[data-form-step="${step}"] [data-field="${field}"]`)
        if (target != null) focusTargetOf(target).focus()
      })
    }
    return result.ok
  }

  return (
    // The summary is not here: on a page built from sections it sits under the section's heading,
    // in the column left of this card (design pass 2, tj 2026-12-13 — OfferChoiceSummary).
    <div ref={rootRef} data-testid="inquiry-inline">
      <FormSteps
        formType="inquiry_form"
        current={step - 1}
        onContinue={onContinue}
        onBack={back}
        sending={submitState === 'sending'}
        error={errorMessage}
        className={`${surface.className} rounded-[20px] p-5 sm:p-8`}
        style={surface.style}
        testId="inquiry-card"
        head={(
          <div>
            <h3 className="f-display m-0 mb-1.5 text-2xl font-bold leading-tight">Check availability — two minutes, non-binding</h3>
            <p className="m-0 text-[15px]" style={mutedText}>We answer within {page.responseSlaHours} h; the guide&apos;s offer follows.</p>
          </div>
        )}
        footer={(
          <p className="m-0 text-center text-[13px]" style={mutedText}>
            {/* On the last step the button itself sends — the note would contradict it (tj 2026-12-13). */}
            {step < TOTAL_STEPS ? 'Free and non-binding · nothing is sent before the last step' : 'Free and non-binding'}
          </p>
        )}
        renderStep={i => (
          <WizardStepFields
            step={(i + 1) as WizardStep}
            answers={answers}
            // Only the step on screen shows its errors.
            errors={i + 1 === step ? errors : {}}
            page={page}
            set={set}
            option={option}
          />
        )}
      />
    </div>
  )
}

/**
 * The right-hand column of S14: what the visitor has picked so far, as they pick it, and
 * the three promises the page already made — so the column says something, instead of
 * holding a lone button. On a page built from sections it sits under the inquiry section's
 * heading instead (OfferChoiceSummary); it reads the one form's answers wherever it is drawn.
 */
export function TripSummary() {
  const { page, answers } = useInquiryWizard()

  const separate = page.pickDays === true && answers.datesMode === 'exact'
  const when = separate
    ? (answers.dates.length === 0 ? 'Exact dates — pick the days' : answers.dates.map(d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })).join(', '))
    : answers.datesMode === 'exact'
    ? (answers.dateFrom === '' ? 'Exact dates — pick the days' : rangeLabel(answers.dateFrom, answers.days))
    : (answers.flexMonth === '' ? 'Flexible — pick a month' : `Flexible · ${new Date(`${answers.flexMonth}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`)

  const who = `${answers.anglers} ${answers.anglers === 1 ? 'angler' : 'anglers'}`

  const rows: [string, string][] = [
    ['Trip',  page.experienceName],
    ['When',  when],
    ['Days',  ((n: number) => `${n} ${n === 1 ? 'day' : 'days'} of fishing`)(separate && answers.dates.length > 0 ? answers.dates.length : answers.days)],
    ['Who',   who],
  ]

  return (
    <aside
      className="self-start rounded-2xl p-5"
      style={{ background: SAND }}
      data-testid="inquiry-summary"
      aria-live="polite"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={mutedText}>Your trip so far</p>
      <dl className="mt-3 space-y-2.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3 text-[14px]">
            <dt className="w-12 flex-none" style={mutedText}>{label}</dt>
            <dd className="min-w-0 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <ul className="mt-5 space-y-2 border-t pt-4 text-[13px]" style={{ borderColor: LINE }}>
        <li>✓ Free and non-binding</li>
        <li>✓ We answer within {page.responseSlaHours} h</li>
        <li>✓ Deposit only after you accept the offer</li>
      </ul>
    </aside>
  )
}

// ─── The full-screen wizard ───────────────────────────────────────────────────

const STEP_TITLES: Record<WizardStep, string> = {
  1: 'The trip',
  2: FORM_STEPS.inquiry_form[1].title,
  3: 'Where we send the offer',
}

function InquiryWizardOverlay({ bodyRef }: { bodyRef: React.RefObject<HTMLDivElement | null> }) {
  const { answers, errors, page, set, step, isOpen, close, next, back, submitState, errorMessage } = useInquiryWizard()
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    // The page behind must not scroll under a full-screen form.
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    headingRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [isOpen, close])

  // One step ahead, so the phone field is there when the contact step opens.
  useEffect(() => { if (isOpen && step > 1) void loadPhoneField() }, [isOpen, step])

  if (!isOpen) return null

  const done = submitState === 'done'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={done ? 'Inquiry sent' : `Inquiry — step ${step} of ${TOTAL_STEPS}`}
      data-testid="inquiry-wizard"
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      style={{ background: 'rgba(10,46,77,0.45)' }}
      // A tap on the dark area is a dismiss — the gesture everyone tries first.
      onClick={event => { if (event.target === event.currentTarget) close() }}
    >
      {/* Mobile: a sheet that fills the screen. Desktop: a centred card, drawn like the calculator card. */}
      <div
        className="flex h-full w-full flex-col sm:h-auto sm:max-h-[90vh] sm:max-w-[560px] sm:rounded-[20px] sm:border"
        style={{ background: CREAM, borderColor: LINE, boxShadow: cardShadow, color: NAVY, paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-4 sm:px-7">
          <div className="min-w-0 flex-1">
            {!done && <Progress step={step} total={TOTAL_STEPS} />}
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="-mr-2 -mt-1 flex items-center justify-center text-[22px]"
            style={{ width: 44, height: 44 }}
          >
            ✕
          </button>
        </div>

        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          {done ? (
            <ThankYou testId="inquiry-thank-you" headingRef={headingRef} />
          ) : (
            <>
              <h2 ref={headingRef} tabIndex={-1} className="f-display mb-4 text-xl font-bold outline-none">
                {STEP_TITLES[step]}
              </h2>
              {step === 1 && <StepTrip answers={answers} errors={errors} page={page} set={set} />}
              {step === 2 && <StepAngler answers={answers} errors={errors} page={page} set={set} />}
              {step === 3 && <StepContact answers={answers} errors={errors} page={page} set={set} />}
            </>
          )}
        </div>

        {!done && (
          <div className="border-t px-5 py-4 sm:px-7" style={{ borderColor: LINE }}>
            {errorMessage != null && (
              <p role="alert" className="mb-2.5 text-[14px] font-medium" style={{ color: '#B23A1C' }}>
                {errorMessage}
              </p>
            )}
            <div className="flex gap-3">
              {step > 1 && (
                <button
                  type="button"
                  onClick={back}
                  className={buttonClass.secondary}
                  style={backStyle}
                >
                  ← Back
                </button>
              )}
              <button
                type="button"
                onClick={next}
                disabled={submitState === 'sending'}
                className={`${buttonClass.primary} flex-1 disabled:opacity-60`}
                style={ctaStyle}
                data-testid="wizard-next"
              >
                {step < TOTAL_STEPS ? 'Next →' : submitState === 'sending' ? 'Sending…' : 'Send the inquiry'}
              </button>
            </div>
            <p className="mt-2.5 text-center text-[12px]" style={mutedText}>
              Free and non-binding · answer within {page.responseSlaHours} h
            </p>
            {/* The card's WhatsApp line, on a phone only: the desktop card still shows its own. */}
            {step === 1 && <WhatsAppLine url={page.whatsappUrl ?? null} className="mt-3 md:hidden" />}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Thank you ────────────────────────────────────────────────────────────────

function ThankYou({
  testId,
  headingRef,
}: {
  /** The inline copy and the overlay copy are two places on one page — distinct markers. */
  testId:      string
  headingRef?: React.Ref<HTMLHeadingElement>
}) {
  const { page, answers } = useInquiryWizard()
  const licenceUrl = safeHttpUrl(page.licenseUrl)

  return (
    <div data-testid={testId}>
      <h2 ref={headingRef} tabIndex={-1} className="f-display mb-2 text-2xl font-bold outline-none">
        Your inquiry is in.
      </h2>
      <p className="mb-4 text-[16px]">
        We answer within <b>{page.responseSlaHours} hours</b> — check your inbox (and the spam
        folder, once).
      </p>
      <ul className="mb-4 list-disc space-y-1.5 pl-5 text-[15px]">
        <li>We read it, then ask the guide for dates and a price.</li>
        <li>You get one offer in the guide&apos;s name, with everything itemised.</li>
        <li>Nothing is due until you accept it.</li>
      </ul>
      {answers.newsletter && <p className="mb-4 text-[15px]"><NewsletterNextStep /></p>}
      {licenceUrl != null && (
        <p className="text-[15px]">
          In the meantime, you can read up on the fishing licence:{' '}
          <a href={licenceUrl} target="_blank" rel="noopener noreferrer" className="underline">
            where to buy it
          </a>.
        </p>
      )}
    </div>
  )
}
