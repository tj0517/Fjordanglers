'use client'

/**
 * The plan a visitor picked with "A plan like this" (FA-7.08): one provider per page, so a plan in
 * the slider can name itself in the "Plan your trip" form further down. Separate from the offer
 * choice of `inquiry_form` (offer-choice.tsx), which this does not touch.
 *
 * The browser holds what the form shows and sends: the plan's title, its guide's first name and,
 * when the plan points at an active offer, that offer's id — the API checks it again on submit.
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type PickedPlan = {
  title: string
  guideFirstName: string
  offerId: string | null
}

type PlanPickValue = {
  picked: PickedPlan | null
  pick: (plan: PickedPlan) => void
  clear: () => void
}

const Ctx = createContext<PlanPickValue | null>(null)

export function PlanPickProvider({ children }: { children: ReactNode }) {
  const [picked, setPicked] = useState<PickedPlan | null>(null)
  const pick = useCallback((plan: PickedPlan) => setPicked(plan), [])
  const clear = useCallback(() => setPicked(null), [])
  const value = useMemo(() => ({ picked, pick, clear }), [picked, pick, clear])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Outside a provider (a page without one) nothing can be picked: the form simply has no plan. */
export function usePlanPick(): PlanPickValue {
  return useContext(Ctx) ?? { picked: null, pick: () => {}, clear: () => {} }
}
