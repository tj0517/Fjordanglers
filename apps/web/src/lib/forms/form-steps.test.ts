/**
 * Design pass 2, batch 8 — the one step map (lib/forms/form-steps): every form's fields are on
 * exactly one step, and the inquiry form's checks follow the map (its pop-up and its card alike).
 */
import { describe, it, expect } from 'vitest'
import { FORM_STEPS, STEPPED_FORM_TYPES, errorsOnStep } from './form-steps'
import { QUESTION_KEYS, initialAnswers, validateStep, type WizardAnswers, type WizardPageRules } from '@/components/inquiry-wizard/wizard-state'

describe('the step map', () => {
  it.each(STEPPED_FORM_TYPES)('%s: three steps — Your trip, then the fishing, then Contact — and no field on two of them', type => {
    const steps = FORM_STEPS[type]
    // tj 2026-12-13: the inquiry form's step 2 is "Your fishing"; the other two forms keep "Details".
    expect(steps.map(s => s.title)).toEqual(['Your trip', type === 'inquiry_form' ? 'Your fishing' : 'Details', 'Contact'])
    const all = steps.flatMap(s => [...s.fields])
    expect(new Set(all).size).toBe(all.length)
  })

  it('inquiry_form: the map names every question the form has, and only those', () => {
    expect(FORM_STEPS.inquiry_form.flatMap(s => [...s.fields]).sort()).toEqual(Object.keys(QUESTION_KEYS).sort())
    expect(FORM_STEPS.inquiry_form.map(s => (s.fields as readonly string[]).includes('option'))).toEqual([true, false, false])
    expect(FORM_STEPS.inquiry_form.map(s => (s.fields as readonly string[]).includes('email'))).toEqual([false, false, true])
  })

  it('errorsOnStep keeps only the fields of that step', () => {
    const errors = { dateWindow: 'a', name: 'b', wading: 'c' }
    expect(errorsOnStep('plan_form', 0, errors)).toEqual({ dateWindow: 'a' })
    expect(errorsOnStep('plan_form', 1, errors)).toEqual({ wading: 'c' })
    expect(errorsOnStep('plan_form', 2, errors)).toEqual({ name: 'b' })
  })

  it('red: the inquiry form checks each step against the map — an empty form fails each step only on its own questions', () => {
    const rules: WizardPageRules = { minDays: 1, maxDays: null, pickDays: false }
    const empty: WizardAnswers = { ...initialAnswers(rules), anglers: 0 }
    const keysOf = (step: 1 | 2 | 3) => new Set<string>(FORM_STEPS.inquiry_form[step - 1]!.fields.flatMap(q => [...QUESTION_KEYS[q]]))
    for (const step of [1, 2, 3] as const) {
      const errors = Object.keys(validateStep(step, empty, rules))
      expect(errors.length, `step ${step}`).toBeGreaterThan(0)
      for (const key of errors) expect(keysOf(step).has(key), `${key} on step ${step}`).toBe(true)
    }
    expect(Object.keys(validateStep(1, empty, rules)).sort()).toEqual(['anglers', 'flexMonth'])
    // tj 2026-12-13: only the skill is required on Details; tj 2026-12-23: the phone and the last name on Contact are not.
    expect(Object.keys(validateStep(2, empty, rules)).sort()).toEqual(['skillLevel'])
    expect(Object.keys(validateStep(3, empty, rules)).sort()).toEqual(['country', 'email', 'firstName'])
  })

  it('red: a phone with too few digits fails; none, or a real one with spaces, a plus and dashes passes', () => {
    const rules: WizardPageRules = { minDays: 1, maxDays: null, pickDays: false }
    const filled: WizardAnswers = { ...initialAnswers(rules), firstName: 'Jo', email: 'jo@example.com', country: 'US' }
    expect(validateStep(3, { ...filled, phone: '12 34' }, rules).phone).toBeDefined()
    expect(validateStep(3, { ...filled, phone: '' }, rules)).toEqual({})
    expect(validateStep(3, { ...filled, phone: '+1 (415) 555-0134' }, rules)).toEqual({})
  })
})
