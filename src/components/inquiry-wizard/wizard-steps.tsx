'use client'

/**
 * The three steps of the inquiry form (FA-1.55; trimmed 2026-12-13, tj):
 *
 *   1 the trip   — dates (exact or flexible), days, how many anglers
 *   2 the angler — skill (three answers), species and wading (both optional); no priority, no budget
 *   3 contact    — first name, last name (optional), e-mail, country, phone (required), anything else
 *
 * Step 1 is also what S14 shows inline on the page, so it is a component of its own rather
 * than a branch of the wizard: the same fields, the same state, whichever frame they sit in.
 *
 * Nothing here submits or stores anything — they render `answers` and report changes up.
 * The wizard owns the POST, so there is one place where an inquiry is sent.
 */

import { MAX_BRIEF_DAYS, SKILL_CHOICES } from '@/lib/inquiries/brief'
import { ANGLER_COUNTRIES } from '@/lib/angler-countries'
import { type InquiryQuestion, type WizardAnswers, type WizardErrors, type WizardStep } from './wizard-state'
import { FORM_STEPS } from '@/lib/forms/form-steps'
import { Field, SelectField } from '@/components/forms/fields'
import { ChoiceRows, Counter, DatesPicker, Question, TextField, mutedText } from './wizard-fields'
import { SpeciesQuestion, WadingQuestion } from '@/components/forms/wading-species-fields'
import { formTexts, type FormTexts } from '@/lib/forms/form-texts'

const DEFAULT_TEXTS = formTexts(null)
import type { ReactNode } from 'react'

/** Everything the questions need to know about the page they are asked on. */
export interface WizardPageInfo {
  minDays:            number
  maxDays:            number | null
  maxAnglersPerGuide: number
  /**
   * Design pass 2 (tj 2026-12-09): a day-trip page — the calendar picks one day or several
   * separate days, and their count is the days of fishing. Unset on an offer page (a range).
   */
  pickDays?:          boolean
  /**
   * Design pass 2, batch 10: the species "What would you like to catch?" offers — the page's, in
   * order (the offer's species on an offer page, "What you fish for" on a page built from sections).
   * None → the question is not asked.
   */
  species?:           readonly string[]
  /** The form's texts from /admin (`form_texts`); unset → the defaults. */
  texts?:             FormTexts
}

export type StepProps = {
  answers: WizardAnswers
  errors:  WizardErrors
  page:    WizardPageInfo
  set:     <K extends keyof WizardAnswers>(key: K, value: WizardAnswers[K]) => void
}

/** "Usually 1–3 days" — what the page itself is built for; anything longer is on request. */
function usualDays(page: WizardPageInfo): string | undefined {
  if (page.maxDays == null) return undefined
  const range = page.minDays === page.maxDays ? `${page.maxDays}` : `${page.minDays}–${page.maxDays}`
  return `Usually ${range} days — longer trips are priced on request.`
}

// ─── Step 1 — the trip ────────────────────────────────────────────────────────

/** One question of the inquiry form, by its key in the step map. Null when the page does not ask it. */
function question(key: InquiryQuestion, { answers, errors, page, set }: StepProps): ReactNode {
  switch (key) {
    // The page's "Pick your trip" — drawn by the page (OfferChoice), handed in as `option`.
    case 'option':
      return null

    case 'when':
      return (
        <Question
          key={key}
          label="When do you want to fish?"
          hint="Flexible dates let us pick the days with the best water."
          error={errors.dateFrom ?? errors.flexMonth}
          field={answers.datesMode === 'exact' ? 'dateFrom' : 'flexMonth'}
        >
          <DatesPicker
            modeName="dates-mode"
            monthName="flex-month"
            exact={page.pickDays === true ? 'days' : 'range'}
            minDays={page.minDays}
            maxDays={MAX_BRIEF_DAYS}
            value={{ mode: answers.datesMode, dateFrom: answers.dateFrom, days: answers.days, dates: answers.dates, flexMonth: answers.flexMonth }}
            onChange={patch => {
              if (patch.mode != null) set('datesMode', patch.mode)
              if (patch.dates != null) set('dates', [...patch.dates])
              if (patch.dateFrom != null) set('dateFrom', patch.dateFrom)
              if (patch.days != null) set('days', patch.days)
              if (patch.flexMonth != null) set('flexMonth', patch.flexMonth)
            }}
          />
        </Question>
      )

    case 'days':
      // Separate days picked on the calendar are counted there; the counter is for a range or a flexible month.
      if (page.pickDays === true && answers.datesMode === 'exact') return null
      return (
        <Question key={key} label="How many days of fishing?" hint={usualDays(page)} error={errors.days} field="days">
          <Counter label="Days" value={answers.days} min={page.minDays} max={MAX_BRIEF_DAYS} onChange={value => set('days', value)} />
        </Question>
      )

    case 'party': {
      // Companions can outnumber the anglers (a family), but not without limit.
      const maxAnglers = Math.max(page.maxAnglersPerGuide * 3, 6)
      return (
        <Question key={key} label="How many anglers?" hint={`More than ${page.maxAnglersPerGuide} anglers — we add a second guide.`} error={errors.anglers} field="anglers">
          <div className="flex flex-wrap gap-3">
            <Counter label="Anglers" value={answers.anglers} min={1} max={maxAnglers} onChange={value => set('anglers', value)} />
          </div>
        </Question>
      )
    }

    case 'skill':
      // Three answers since 2026-12-13 (tj), stored on the old 1–5 scale (1, 3, 5).
      return (
        <Question key={key} label="Your fishing" hint="Nobody is turned away for being a beginner — it decides which water you are taken to." error={errors.skillLevel} field="skillLevel">
          <ChoiceRows
            name="skill-level"
            invalid={errors.skillLevel != null}
            value={answers.skillLevel == null ? null : String(answers.skillLevel)}
            onChange={picked => { const level = SKILL_CHOICES.find(l => String(l.level) === picked); if (level != null) set('skillLevel', level.level) }}
            options={SKILL_CHOICES.map(level => ({ value: String(level.level), title: level.title, description: level.description }))}
          />
        </Question>
      )

    case 'wading':
      return (
        <WadingQuestion
          key={key}
          name="wading"
          field="wading"
          texts={page.texts ?? DEFAULT_TEXTS}
          value={answers.wading}
          note={answers.wadingNote}
          onChange={level => set('wading', level)}
          onNote={note => set('wadingNote', note)}
        />
      )

    case 'species':
      return (
        <SpeciesQuestion
          key={key}
          name="species"
          field="species"
          texts={page.texts ?? DEFAULT_TEXTS}
          species={page.species ?? []}
          value={{ species: answers.species, any: answers.speciesAny }}
          onChange={v => { set('species', [...v.species]); set('speciesAny', v.any) }}
        />
      )

    case 'name':
      return (
        <div key={key} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="First name" value={answers.firstName} onChange={value => set('firstName', value)} error={errors.firstName} field="firstName" autoComplete="given-name" />
          <TextField label="Last name" optional value={answers.lastName} onChange={value => set('lastName', value)} autoComplete="family-name" />
        </div>
      )

    case 'email':
      return <TextField key={key} label="E-mail" type="email" inputMode="email" value={answers.email} onChange={value => set('email', value)} error={errors.email} field="email" autoComplete="email" />

    case 'country':
      return (
        <Field key={key} id="wizard-country" label="Travelling from" error={errors.country} field="country">
          <SelectField
            id="wizard-country"
            value={answers.country}
            onChange={value => set('country', value)}
            options={ANGLER_COUNTRIES.map(country => ({ value: country.code, label: country.name }))}
            placeholder="Pick a country…"
            invalid={errors.country != null}
            describedBy={errors.country != null ? 'wizard-country-error' : undefined}
            autoComplete="country"
            dataField="country"
          />
        </Field>
      )

    case 'phone':
      return <TextField key={key} label="Phone" hint="For quick text updates about your trip — no marketing." type="tel" inputMode="tel" value={answers.phone} onChange={value => set('phone', value)} error={errors.phone} field="phone" autoComplete="tel" />

    case 'extra':
      return <TextField key={key} label="Anything else we should know?" optional rows={4} value={answers.extra} onChange={value => set('extra', value)} />
  }
}

/**
 * The questions of one step, in the step map's order (lib/forms/form-steps, `inquiry_form`) — the
 * pop-up's step and the card's step are the same list. `option` is the page's own trip choice.
 */
export function WizardStepFields({ step, option, ...props }: StepProps & { step: WizardStep; option?: ReactNode }) {
  const keys = FORM_STEPS.inquiry_form[step - 1]?.fields ?? []
  return (
    <div data-testid={`wizard-step-${step}`} className="flex flex-col gap-6">
      {keys.map(key => (key === 'option' ? (option != null ? <div key={key}>{option}</div> : null) : question(key, props)))}
      {step === 3 && (
        <p className="m-0 text-[12px]" style={mutedText}>
          We answer you, not a list: no newsletter, no sharing your address with anyone but the
          guide who makes the offer.
        </p>
      )}
    </div>
  )
}

/** Step 1 — the trip (also the inline step of the offer page, S14). */
export function StepTrip(props: StepProps) {
  return <WizardStepFields step={1} {...props} />
}

/** Step 2 — you as an angler. */
export function StepAngler(props: StepProps) {
  return <WizardStepFields step={2} {...props} />
}

/** Step 3 — contact. */
export function StepContact(props: StepProps) {
  return <WizardStepFields step={3} {...props} />
}
