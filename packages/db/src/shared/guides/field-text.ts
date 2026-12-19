/**
 * Guide field values as a person reads and types them (FA-A.11) — pure, no I/O. The card shows and
 * edits every value as text; the server turns the text back into the value with the same function.
 */
import { GUIDE_FIELDS, checkFieldValue, type GuideField, type GuideFieldKey, type GuideFieldValue } from './fields'

/** The text a field's editor starts with. Lists: one item per line. */
export function fieldValueToText(value: GuideFieldValue): string {
  return Array.isArray(value) ? value.join('\n') : String(value)
}

const EXPECTED: Record<GuideField['type'], string> = {
  text:   'Enter a value.',
  number: 'Enter a whole number, 1 or more.',
  choice: 'Choose one of the options.',
  date:   'Enter a real date.',
  list:   'Enter at least one item, one per line.',
  file:   'Files cannot be typed in.',
}

export type FieldTextCheck = { ok: true; value: GuideFieldValue } | { ok: false; message: string }

export function fieldValueFromText(key: GuideFieldKey, text: string): FieldTextCheck {
  const field: GuideField = GUIDE_FIELDS[key]
  let value: unknown = text
  if (field.type === 'list') value = text.split('\n')
  if (field.type === 'number') value = /^\d+$/.test(text.trim()) ? Number(text.trim()) : null

  const check = field.type === 'file' ? null : checkFieldValue(key, value)
  return check?.ok === true ? check : { ok: false, message: EXPECTED[field.type] }
}
