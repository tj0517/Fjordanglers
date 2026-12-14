'use client'

/**
 * A form in a page's card, in steps (design pass 2, batch 8 — tj 2026-12-09): one frame for every
 * stepped form (the inquiry form of day-trips / salmon-day, "Plan your trip", "Get my suggestion").
 * Which field is on which step is the one map (lib/forms/form-steps); the form owns its answers, its
 * checks and what it sends — this frame only draws:
 *
 *   - the progress bar — "Step 2 of 3", the steps' names, the bars;
 *   - every step stacked in one grid cell, only the current one visible (hidden steps are `inert`):
 *     the card is as tall as its tallest step, so the page does not jump — unless that would leave
 *     more than SLACK of empty card under the step on screen (the inquiry form's Details is twice its
 *     Contact): then the card fits the step, and its buttons stay under its fields. Until the visitor
 *     first moves a step the other steps take no room at all, so the card loads (server-side too) as
 *     tall as step 1 — no empty card on load and no shift after it;
 *   - "Back" and "Continue" ("Send inquiry" on the last step) — Enter in a field is "Continue";
 *   - after a step change: the card scrolls to its top only when that top is off screen (or under
 *     the fixed nav), and the new step takes the focus;
 *   - on a phone: while a field has the keyboard up, the buttons are kept above it;
 *   - the funnel: form_step_view when a step is shown, form_step_complete when "Continue" on it
 *     passes (web_events), once each per step and page load. On a page built from sections, the
 *     first touch of the card (focus or press inside it) is also `form_open`, with the form type
 *     (components/analytics/landing-measure); on that page's admin preview nothing is sent.
 */

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { FORM_STEPS, type SteppedFormType } from '@/lib/forms/form-steps'
import { sendFormStepEvent } from '@/lib/web-events'
import { useLandingMeasure, useMeasures } from '@/components/analytics/landing-measure'
import { LINE, MUTED, NAVY, buttonClass, primaryButtonStyle } from '@/components/site/ui'

/** The most empty card (px) left under a short step before the card fits the step instead. */
const SLACK = 160

/** The fixed nav's height (the sticky sidebar's own variable), when nothing has set it. */
const NAV_OFFSET = 92

export function navOffset(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--nav-offset')
  const n = Number.parseFloat(raw)
  return Number.isFinite(n) ? n : NAV_OFFSET
}

function StepProgress({ formType, current }: { formType: SteppedFormType; current: number }) {
  const steps = FORM_STEPS[formType]
  return (
    <div data-testid="form-steps-progress">
      <p className="f-body m-0 mb-2 text-[12px] font-bold uppercase tracking-[0.12em]" style={{ color: MUTED }}>
        Step {current + 1} of {steps.length} · <span style={{ color: NAVY }}>{steps[current]?.title}</span>
      </p>
      <ol className="m-0 grid list-none gap-1.5 p-0" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((step, i) => (
          <li key={step.id} className="flex min-w-0 flex-col gap-1.5" aria-current={i === current ? 'step' : undefined}>
            <span aria-hidden="true" className="h-1.5 rounded-full" style={{ background: i <= current ? NAVY : LINE }} />
            <span className="f-body truncate text-[12.5px]" style={{ color: i === current ? NAVY : MUTED, fontWeight: i === current ? 700 : 500 }}>
              {i + 1}. {step.title}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function FormSteps({
  formType,
  current,
  renderStep,
  onContinue,
  onBack,
  sending = false,
  sendLabel = 'Send inquiry',
  error,
  footer,
  className = '',
  style,
  testId,
  head,
}: {
  formType: SteppedFormType
  /** The step on screen, 0-based — the form's state. */
  current: number
  renderStep: (index: number) => ReactNode
  /** "Continue" / "Send": check the step; true when it passed (the form moves on, or sends). */
  onContinue: () => boolean
  onBack: () => void
  sending?: boolean
  sendLabel?: string
  /** The send error, over the buttons. */
  error?: string | null
  /** Under the buttons (a note, the promises). */
  footer?: ReactNode
  className?: string
  style?: React.CSSProperties
  testId?: string
  /** Above the progress bar (the card's heading). */
  head?: ReactNode
}) {
  const steps = FORM_STEPS[formType]
  const last = current === steps.length - 1
  const measures = useMeasures()
  const landing = useLandingMeasure()
  const touched = () => landing?.formOpen(formType)
  const cardRef = useRef<HTMLFormElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const stepRefs = useRef<(HTMLDivElement | null)[]>([])
  const seen = useRef({ view: new Set<number>(), complete: new Set<number>() })
  const firstRender = useRef(true)
  // Each step's own height, measured; and whether the visitor has moved a step yet (no fitting on load).
  const [heights, setHeights] = useState<number[]>([])
  const [moved, setMoved] = useState(false)

  useEffect(() => {
    const els = stepRefs.current.filter((el): el is HTMLDivElement => el != null)
    if (typeof ResizeObserver === 'undefined' || els.length === 0) return
    const observer = new ResizeObserver(() => setHeights(els.map(el => el.offsetHeight)))
    for (const el of els) observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const tallest = Math.max(0, ...heights)
  const here = heights[current] ?? 0
  const fit = moved && here > 0 && tallest - here > SLACK

  // The funnel: a step shown, once per page load.
  useEffect(() => {
    if (!measures || seen.current.view.has(current)) return
    seen.current.view.add(current)
    sendFormStepEvent('form_step_view', formType, current + 1)
  }, [current, formType, measures])

  // After a step change: the card's top back on screen when it is not, and the focus on the step.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    const card = cardRef.current
    if (card == null) return
    const top = card.getBoundingClientRect().top
    const offset = navOffset()
    if (top < offset) window.scrollTo({ top: window.scrollY + top - offset - 12, behavior: 'smooth' })
    stepRefs.current[current]?.focus({ preventScroll: true })
  }, [current])

  // A phone's keyboard: keep the buttons above it while a field of this card is being typed in.
  useEffect(() => {
    const vv = window.visualViewport
    if (vv == null) return
    const keep = () => {
      const card = cardRef.current
      const actions = actionsRef.current
      const active = document.activeElement
      if (card == null || actions == null || !(active instanceof HTMLElement) || !card.contains(active)) return
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return
      const visibleBottom = vv.offsetTop + vv.height
      const overflow = actions.getBoundingClientRect().bottom - visibleBottom + 12
      // Never so far that the field being typed in leaves the top.
      const room = active.getBoundingClientRect().top - navOffset() - 8
      const by = Math.min(overflow, room)
      if (by > 0) window.scrollBy({ top: by })
    }
    vv.addEventListener('resize', keep)
    return () => vv.removeEventListener('resize', keep)
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    touched()
    if (sending) return
    if (!onContinue()) return
    setMoved(true)
    if (!measures || seen.current.complete.has(current)) return
    seen.current.complete.add(current)
    sendFormStepEvent('form_step_complete', formType, current + 1)
  }

  return (
    <form
      ref={cardRef}
      noValidate
      onSubmit={submit}
      onFocusCapture={touched}
      onPointerDownCapture={touched}
      className={`flex flex-col gap-6 ${className}`}
      style={{ scrollMarginTop: NAV_OFFSET, ...style }}
      data-testid={testId}
      data-form-type={formType}
      data-step={current + 1}
    >
      {head}
      <StepProgress formType={formType} current={current} />

      {/* Every step in one cell: the tallest sets the height (or the step on screen, see SLACK), only it shows. */}
      <div className="grid" style={fit ? { height: here } : undefined} data-fit={fit || undefined}>
        {steps.map((step, i) => (
          <div
            key={step.id}
            ref={el => { stepRefs.current[i] = el }}
            tabIndex={-1}
            role="group"
            aria-label={`Step ${i + 1} of ${steps.length}: ${step.title}`}
            aria-hidden={i !== current || undefined}
            inert={i !== current}
            className={`min-w-0 self-start outline-none ${i === current ? '' : moved ? 'invisible' : 'hidden'}`}
            style={{ gridArea: '1 / 1' }}
            data-form-step={i + 1}
          >
            {renderStep(i)}
          </div>
        ))}
      </div>

      <div ref={actionsRef} className="flex flex-col gap-2.5">
        {error != null && (
          <p role="alert" className="f-body m-0 text-[14.5px] font-semibold" style={{ color: '#B42318' }}>{error}</p>
        )}
        <div className="flex gap-3">
          {current > 0 && (
            <button
              type="button"
              onClick={() => { setMoved(true); onBack() }}
              disabled={sending}
              className={`${buttonClass.secondary} f-body`}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, padding: '0 20px', borderRadius: 10, fontSize: 16, fontWeight: 700 }}
              data-testid="form-steps-back"
            >
              ← Back
            </button>
          )}
          <button
            type="submit"
            disabled={sending}
            className={`${buttonClass.primary} flex-1 disabled:opacity-60`}
            style={{ ...primaryButtonStyle, minHeight: 52, fontSize: 16.5 }}
            data-testid="form-steps-continue"
          >
            {last ? (sending ? 'Sending…' : sendLabel) : 'Continue →'}
          </button>
        </div>
        {footer}
      </div>
    </form>
  )
}
