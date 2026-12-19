'use client'

/**
 * Design pass 2, batch 10 (tj 2026-12-09) — the Details step's two questions, one component for
 * every form that asks them (the inquiry form, its pop-up and the v2 offer page; "Plan your trip";
 * "Get my suggestion"):
 *
 *   WadingQuestion  — "How do you feel about wading and walking?": one of three, optional; under it
 *                     a note field ("Anything your guide should know?"), folded until its link is clicked
 *   SpeciesQuestion — "What would you like to catch?": the page's species, several, optional, plus
 *                     "No preference" — picking it clears the species, picking a species clears it
 *
 * The texts are the form's (`form_texts` in /admin, lib/forms/form-texts); the species are the
 * page's ("What you fish for", in the panel's order). Nothing is sent from here: the form reads the
 * value and puts it in its brief or message.
 */

import { useId, useState } from 'react'
import { Field, PillMultiPick, PillPick, TextArea, fieldCss as css } from './fields'
import { wadingOptions, type FormTexts, type WadingLevel } from '@fa/db/shared/forms/form-texts'

export type SpeciesValue = { species: readonly string[]; any: boolean }

/** The `any` option's value — not a species name a page can have (names are trimmed text). */
const ANY = ' any'

/** One pill clicked: "No preference" and the species exclude each other. */
export function toggleSpecies(value: SpeciesValue, option: string, picked: boolean): SpeciesValue {
  if (option === ANY) return picked ? { species: [], any: true } : { species: value.species, any: false }
  const species = picked ? [...value.species.filter(s => s !== option), option] : value.species.filter(s => s !== option)
  return { species, any: false }
}

/** The picked species in the page's order (the panel's), whatever order they were clicked in. */
function inPageOrder(value: SpeciesValue, species: readonly string[]): SpeciesValue {
  return { ...value, species: species.filter(s => value.species.includes(s)) }
}

export function WadingQuestion({
  name,
  texts,
  value,
  note,
  onChange,
  onNote,
  field,
}: {
  name: string
  texts: FormTexts
  value: WadingLevel | null
  note: string
  onChange: (level: WadingLevel) => void
  onNote: (note: string) => void
  /** The form's key of this question (scroll-to-error, the step map). */
  field?: string
}) {
  const id = useId()
  const [open, setOpen] = useState(note.trim() !== '')
  return (
    <Field id={id} group optional label={texts.wading_question} field={field}>
      <PillPick name={name} layout="stack" options={wadingOptions(texts)} value={value} onChange={onChange} testId={`${name}-pick`} />
      {open ? (
        <div className={css.subField}>
          <label htmlFor={`${id}-note`} className={css.label}>{texts.wading_note_label}</label>
          <TextArea id={`${id}-note`} name={`${name}-note`} rows={2} maxLength={500} value={note} onChange={e => onNote(e.target.value)} />
        </div>
      ) : (
        <button type="button" className={css.textLink} onClick={() => setOpen(true)} aria-expanded={false}>
          {texts.wading_note_link}
        </button>
      )}
    </Field>
  )
}

export function SpeciesQuestion({
  name,
  texts,
  species,
  value,
  onChange,
  field,
}: {
  name: string
  texts: FormTexts
  /** The page's species, in order. None → the question is not asked. */
  species: readonly string[]
  value: SpeciesValue
  onChange: (value: SpeciesValue) => void
  field?: string
}) {
  const id = useId()
  if (species.length === 0) return null
  const options = [...species.map(s => ({ value: s, label: s })), { value: ANY, label: texts.species_any }]
  const picked = value.any ? [ANY] : value.species.filter(s => species.includes(s))
  return (
    <Field id={id} group optional label={texts.species_question} field={field}>
      <PillMultiPick name={name} label={texts.species_question} options={options} value={picked} onToggle={(option, on) => onChange(inPageOrder(toggleSpecies(value, option, on), species))} testId={`${name}-pick`} />
    </Field>
  )
}
