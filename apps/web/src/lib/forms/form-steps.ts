/**
 * Which field goes on which step — the one map for every stepped form of the site (design pass 2,
 * batch 8, tj 2026-12-09). The forms in a page's card run in three steps:
 *
 *   1 Your trip  — the simplest questions: the option, when, how many anglers (and days)
 *   2 Details    — experience and the rest of what the form type asks
 *   3 Contact    — name, e-mail, phone, message, the newsletter checkbox (always last) → send
 *
 * The forms render their fields from this map and check a step against it ("Continue" checks only
 * the fields of the step it is on); nothing about steps is decided inside a form component. The
 * entries are a form's own field / question keys (each form's test checks every field it has is
 * on exactly one step). Only the UI is stepped: what a form sends is unchanged.
 *
 * `inquiry_form` keys are the v2 inquiry form's questions (inquiry-wizard/wizard-steps); its
 * full-screen frame (the pop-up) reads the same map. `option` is the page's "Pick your trip".
 */

export const STEPPED_FORM_TYPES = ['inquiry_form', 'plan_form', 'suggestion'] as const
export type SteppedFormType = (typeof STEPPED_FORM_TYPES)[number]

export type FormStepDef<F extends string = string> = {
  id: 'trip' | 'details' | 'contact'
  title: string
  fields: readonly F[]
}

export const FORM_STEPS = {
  inquiry_form: [
    { id: 'trip', title: 'Your trip', fields: ['option', 'when', 'days', 'party'] },
    // tj 2026-12-13: no "What matters most" and no budget question; skill in three steps.
    // tj 2026-12-13: step 2 is "Your fishing" everywhere — progress bar, pop-up heading, the note.
    { id: 'details', title: 'Your fishing', fields: ['skill', 'species', 'wading'] },
    { id: 'contact', title: 'Contact', fields: ['name', 'email', 'country', 'phone', 'extra', 'newsletter'] },
  ],
  plan_form: [
    { id: 'trip', title: 'Your trip', fields: ['dateWindow', 'days', 'anglers', 'nonAnglers'] },
    { id: 'details', title: 'Details', fields: ['experience', 'wading', 'species', 'stay'] },
    { id: 'contact', title: 'Contact', fields: ['name', 'email', 'phone', 'country', 'newsletter'] },
  ],
  suggestion: [
    { id: 'trip', title: 'Your trip', fields: ['when', 'days', 'anglers'] },
    { id: 'details', title: 'Details', fields: ['experience', 'wading', 'species'] },
    { id: 'contact', title: 'Contact', fields: ['name', 'email', 'phone', 'country', 'newsletter'] },
  ],
} as const satisfies Record<SteppedFormType, readonly FormStepDef[]>

/** A form type's field keys, from the map. */
export type StepField<T extends SteppedFormType> = (typeof FORM_STEPS)[T][number]['fields'][number]

/** The fields of step `index` (0-based) of a form type. */
export function stepFields<T extends SteppedFormType>(type: T, index: number): readonly StepField<T>[] {
  const step: FormStepDef<StepField<T>> | undefined = FORM_STEPS[type][index]
  return step?.fields ?? []
}

/** Only the errors of the fields on step `index` — what "Continue" checks. */
export function errorsOnStep<T extends SteppedFormType, E extends Partial<Record<string, string>>>(type: T, index: number, errors: E): E {
  const on = new Set<string>(stepFields(type, index))
  const out: Partial<Record<string, string>> = {}
  for (const [key, message] of Object.entries(errors)) if (on.has(key) && message != null) out[key] = message
  return out as E
}
