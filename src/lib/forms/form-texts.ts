/**
 * Design pass 2, batch 10 (tj 2026-12-09) — the texts of the Details step's two questions
 * ("How do you feel about wading and walking?", "What would you like to catch?"), editable per form
 * in /admin (`landing_sections.form_texts`, schema in lib/landing/section-types). A text left empty
 * there is the default here; a form with no section (the v2 offer page) uses the defaults.
 *
 * What is stored for the answers never depends on these texts: the wading answer is a level
 * (`WADING_LEVELS`), its summary for FA a fixed phrase (`WADING_SUMMARY`).
 */

export const WADING_LEVELS = ['easy', 'some', 'deep'] as const
export type WadingLevel = (typeof WADING_LEVELS)[number]

/** How FA reads the answer (the brief's summary, the message of a form with no brief). */
export const WADING_SUMMARY: Record<WadingLevel, string> = {
  easy: 'easy access',
  some: 'some wading fine',
  deep: 'happy to wade deep and hike',
}

export const FORM_TEXT_DEFAULTS = {
  wading_question: 'How do you feel about wading and walking?',
  wading_easy: 'Easy access, please',
  wading_easy_note: 'Fishing close to the car, gentle banks',
  wading_some: 'Some wading and short walks are fine',
  wading_deep: 'Happy to wade deeper water and hike to the spot',
  wading_note_link: 'Anything your guide should know?',
  wading_note_label: 'Anything your guide should know? (e.g. bad knee, fishing with kids)',
  species_question: 'What would you like to catch?',
  species_any: 'No preference — whatever’s best that week',
} as const

type FormTextKey = keyof typeof FORM_TEXT_DEFAULTS
export type FormTexts = Record<FormTextKey, string>

/** The stored texts over the defaults: a missing, empty or non-text value is the default. */
export function formTexts(stored: unknown): FormTexts {
  const out: Record<string, string> = { ...FORM_TEXT_DEFAULTS }
  if (stored != null && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const [key, value] of Object.entries(stored)) {
      if (key in FORM_TEXT_DEFAULTS && typeof value === 'string' && value.trim() !== '') out[key] = value.trim()
    }
  }
  return out as FormTexts
}

/** The wading options in order, with the form's texts. */
export function wadingOptions(texts: FormTexts): { value: WadingLevel; label: string; description?: string }[] {
  return [
    { value: 'easy', label: texts.wading_easy, description: texts.wading_easy_note },
    { value: 'some', label: texts.wading_some },
    { value: 'deep', label: texts.wading_deep },
  ]
}

/** At most this many species are offered (and accepted by the API). */
export const MAX_SPECIES = 12
