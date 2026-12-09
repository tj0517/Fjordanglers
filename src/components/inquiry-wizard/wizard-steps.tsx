'use client'

/**
 * The three steps of the inquiry form (FA-1.55), in the order the proposal fixes (§7 step 3):
 *
 *   1 the trip   — dates (exact or flexible), days, who is coming
 *   2 the angler — skill level, priority, fitness, wading, budget
 *   3 contact    — name, e-mail, country, phone, anything else
 *
 * Step 1 is also what S14 shows inline on the page, so it is a component of its own rather
 * than a branch of the wizard: the same fields, the same state, whichever frame they sit in.
 *
 * Nothing here submits or stores anything — they render `answers` and report changes up.
 * The wizard owns the POST, so there is one place where an inquiry is sent.
 */

import {
  MAX_BRIEF_DAYS,
  FITNESS,
  FITNESS_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  SKILL_LEVELS,
  budgetBandOptions,
} from '@/lib/inquiries/brief'
import { formatCents } from '@/lib/format-price'
import { ANGLER_COUNTRIES } from '@/lib/angler-countries'
import { nextMonths, type InquiryQuestion, type WizardAnswers, type WizardErrors, type WizardStep } from './wizard-state'
import { FORM_STEPS } from '@/lib/forms/form-steps'
import { CheckboxField, Field, SelectField, fieldCss } from '@/components/forms/fields'
import { ChoiceRows, Counter, DateRangeCalendar, DayPickCalendar, MonthGrid, PillRow, Question, SegmentedControl, TextField, mutedText } from './wizard-fields'
import type { ReactNode } from 'react'

/** Everything the questions need to know about the page they are asked on. */
export interface WizardPageInfo {
  offerMode:          'fixed' | 'custom'
  currency:           string
  /** The "from" total the page shows, FA fee included — the number `budget_ack` confirms. */
  fromTotalCents:     number | null
  /** `custom` pages: the indicative range the bands are cut out of. */
  priceFromCents:     number | null
  priceToCents:       number | null
  minDays:            number
  maxDays:            number | null
  maxAnglersPerGuide: number
  /**
   * Design pass 2 (tj 2026-12-09): a day-trip page — the calendar picks one day or several
   * separate days, and their count is the days of fishing. Unset on an offer page (a range).
   */
  pickDays?:          boolean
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

/** Whether step 2 has a price to anchor the budget question to. */
export function asksBudget(page: WizardPageInfo): boolean {
  return page.offerMode === 'fixed'
    ? page.fromTotalCents != null
    : budgetBandOptions(page.priceFromCents, page.priceToCents, page.currency).length > 0
}

// ─── Step 1 — the trip ────────────────────────────────────────────────────────

/** One question of the inquiry form, by its key in the step map. Null when the page does not ask it. */
function question(key: InquiryQuestion, { answers, errors, page, set }: StepProps): ReactNode {
  switch (key) {
    // The page's "Pick your trip" — drawn by the page (OfferChoice), handed in as `option`.
    case 'option':
      return null

    case 'when': {
      const months = nextMonths(12)
      return (
        <Question
          key={key}
          label="When do you want to fish?"
          hint="Flexible dates let us pick the days with the best water."
          error={errors.dateFrom ?? errors.flexMonth}
          field={answers.datesMode === 'exact' ? 'dateFrom' : 'flexMonth'}
        >
          {/* The switch first, then one field slot of a fixed height: switching modes swaps
              the field, it never moves the questions below. */}
          <div className="flex flex-col gap-3">
            <SegmentedControl
              name="dates-mode"
              options={[{ value: 'exact', label: 'I have exact dates' }, { value: 'flexible', label: 'Flexible — any month' }]}
              value={answers.datesMode}
              onChange={value => set('datesMode', value === 'exact' ? 'exact' : 'flexible')}
            />
            <div className={fieldCss.calBox} style={{ minHeight: 300 }}>
              {answers.datesMode === 'exact' && page.pickDays === true ? (
                <div className="mx-auto max-w-[360px]">
                  <DayPickCalendar
                    dates={answers.dates}
                    onChange={dates => { set('dates', dates); set('dateFrom', dates[0] ?? ''); set('days', Math.max(1, dates.length)) }}
                  />
                </div>
              ) : answers.datesMode === 'exact' ? (
                <div className="mx-auto max-w-[360px]">
                  <DateRangeCalendar
                    dateFrom={answers.dateFrom}
                    days={answers.days}
                    minDays={page.minDays}
                    maxDays={MAX_BRIEF_DAYS}
                    onChange={(dateFrom, days) => { set('dateFrom', dateFrom); set('days', days) }}
                  />
                </div>
              ) : (
                <MonthGrid name="flex-month" options={months} value={answers.flexMonth} onChange={value => set('flexMonth', value)} />
              )}
            </div>
          </div>
        </Question>
      )
    }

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
        <Question key={key} label="Who is coming?" hint={`More than ${page.maxAnglersPerGuide} anglers — we add a second guide.`} error={errors.anglers} field="anglers">
          <div className="flex flex-wrap gap-3">
            <Counter label="Anglers" value={answers.anglers} min={1} max={maxAnglers} onChange={value => set('anglers', value)} />
            <Counter label="Non-anglers" hint="(optional)" value={answers.nonAnglers} min={0} max={maxAnglers} onChange={value => set('nonAnglers', value)} />
          </div>
        </Question>
      )
    }

    case 'skill':
      return (
        <Question key={key} label="Which line describes your fishing best?" hint="Nobody is turned away for being a beginner — it decides which water you are taken to." error={errors.skillLevel} field="skillLevel">
          <ChoiceRows
            name="skill-level"
            invalid={errors.skillLevel != null}
            value={answers.skillLevel == null ? null : String(answers.skillLevel)}
            onChange={picked => { const level = SKILL_LEVELS.find(l => String(l.level) === picked); if (level != null) set('skillLevel', level.level) }}
            options={SKILL_LEVELS.map(level => ({ value: String(level.level), title: level.title, description: level.description }))}
          />
        </Question>
      )

    case 'priority':
      return (
        <Question key={key} label="What matters most on this trip?" error={errors.priority} field="priority">
          <ChoiceRows name="priority" invalid={errors.priority != null} value={answers.priority} onChange={p => set('priority', p)} options={PRIORITIES.map(p => ({ value: p, title: PRIORITY_LABELS[p] }))} />
        </Question>
      )

    case 'fitness':
      return (
        <Question key={key} label="How much walking are you up for?" error={errors.fitness} field="fitness">
          <ChoiceRows name="fitness" invalid={errors.fitness != null} value={answers.fitness} onChange={f => set('fitness', f)} options={FITNESS.map(f => ({ value: f, title: FITNESS_LABELS[f] }))} />
        </Question>
      )

    case 'wading':
      return (
        <Question key={key} label="Is wading in the river fine?" error={errors.wadingOk} field="wadingOk">
          <PillRow
            name="wading"
            invalid={errors.wadingOk != null}
            options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'Rather not' }]}
            value={answers.wadingOk == null ? null : answers.wadingOk ? 'yes' : 'no'}
            onChange={value => set('wadingOk', value === 'yes')}
          />
        </Question>
      )

    case 'price': {
      if (page.offerMode === 'fixed' && page.fromTotalCents != null) {
        return (
          <Question key={key} label="The price" error={errors.budgetAck} field="budgetAck">
            <CheckboxField id="wizard-budget-ack" checked={answers.budgetAck} invalid={errors.budgetAck != null} onChange={checked => set('budgetAck', checked)}>
              I have seen the price — from {formatCents(page.fromTotalCents, page.currency)} — and it works for me.
              <span className="block text-[13px]" style={mutedText}>
                The exact figure comes with the guide&apos;s offer. Nothing is due until you accept it.
              </span>
            </CheckboxField>
          </Question>
        )
      }
      const bands = page.offerMode === 'custom' ? budgetBandOptions(page.priceFromCents, page.priceToCents, page.currency) : []
      if (bands.length === 0) return null
      return (
        <Question key={key} label="Roughly what are you planning for?" hint="Indicative — it tells us which waters and lodges to build the offer from." error={errors.budgetBand} field="budgetBand">
          <ChoiceRows name="budget-band" invalid={errors.budgetBand != null} value={answers.budgetBand} onChange={b => set('budgetBand', b)} options={bands.map(b => ({ value: b.value, title: b.label }))} />
        </Question>
      )
    }

    case 'name':
      return (
        <div key={key} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="First name" value={answers.firstName} onChange={value => set('firstName', value)} error={errors.firstName} field="firstName" autoComplete="given-name" />
          <TextField label="Last name" value={answers.lastName} onChange={value => set('lastName', value)} error={errors.lastName} field="lastName" autoComplete="family-name" />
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
      return <TextField key={key} label="Phone or WhatsApp" type="tel" inputMode="tel" optional value={answers.phone} onChange={value => set('phone', value)} autoComplete="tel" />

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
