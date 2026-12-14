'use client'

/**
 * Measurement on a page built from sections (/iceland/day-trips…): whether this render counts.
 *
 * The public route counts (`measure: true`); the admin preview (`/<hub>/<page>/preview`) never does —
 * no `web_events` row and no Google Ads / GA4 call — so the admins' own clicks stay out of the funnel
 * and out of the campaign's conversions.
 *
 * Outside a page built from sections there is no provider and `useLandingMeasure()` is null: the
 * forms shared with /experiences/* (the v2 inquiry form, `FormSteps`) then do exactly what they did
 * before. On a landing page they add `form_open` / `form_submit` to `web_events`, with the form type.
 */

import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react'
import { sendFormEvent } from '@/lib/web-events'
import type { SteppedFormType } from '@/lib/forms/form-steps'

export interface LandingMeasure {
  /** False on the admin preview: nothing is sent. */
  measure: boolean
  /** First interaction with a form of this type on this page load → `form_open` (once). */
  formOpen: (formType: SteppedFormType) => void
  /** A form of this type was sent and the inquiry accepted → `form_submit`. */
  formSubmit: (formType: SteppedFormType) => void
}

const LandingMeasureContext = createContext<LandingMeasure | null>(null)

export function useLandingMeasure(): LandingMeasure | null {
  return useContext(LandingMeasureContext)
}

/** False only on a landing page's preview: the shared forms skip their Ads / GA4 and beacon calls. */
export function useMeasures(): boolean {
  return useContext(LandingMeasureContext)?.measure ?? true
}

export function LandingMeasureProvider({ measure, children }: { measure: boolean; children: ReactNode }) {
  const opened = useRef(new Set<SteppedFormType>())
  const value = useMemo<LandingMeasure>(() => ({
    measure,
    formOpen: formType => {
      if (!measure || opened.current.has(formType)) return
      opened.current.add(formType)
      sendFormEvent('form_open', formType)
    },
    formSubmit: formType => {
      if (!measure) return
      sendFormEvent('form_submit', formType)
    },
  }), [measure])
  return <LandingMeasureContext.Provider value={value}>{children}</LandingMeasureContext.Provider>
}
