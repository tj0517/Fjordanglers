/**
 * One field of a catalogue and the value it can hold — pure, no I/O. Shared by the guides' catalogue
 * (FA-A.10) and the locations' one (FA-A.17), so both check, type in and print a value the same way.
 */
export type FactField = { kind: 'hard' | 'descriptive' } & (
  | { type: 'text' }
  /** A whole number, 1 or more. */
  | { type: 'number' }
  | { type: 'choice'; options: readonly string[] }
  /** `day` = YYYY-MM-DD; `month-day` = MM-DD, a date that comes back every year. */
  | { type: 'date'; precision: 'day' | 'month-day' }
  /** Texts, in the order given, no repeats. */
  | { type: 'list' }
  /** Path of a stored file (FA-A.16 brings the files). */
  | { type: 'file' }
)

export type FactValue = string | number | string[]

export type FactCheck = { ok: true; value: FactValue } | { ok: false; error: string }

/** A real calendar day. 29 February counts for a yearly date: 2024 is a leap year. */
function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text)
}

/**
 * Is this a value the field can hold? Returns it tidied (texts trimmed, list without blanks and
 * repeats), so the same fact always has one form and the database can tell it is already known.
 */
export function checkFactValue(key: string, field: FactField, value: unknown): FactCheck {
  if (field.type === 'number') {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
      ? { ok: true, value }
      : { ok: false, error: `${key}: expected a whole number, 1 or more` }
  }

  if (field.type === 'list') {
    if (!Array.isArray(value) || !value.every(v => typeof v === 'string')) {
      return { ok: false, error: `${key}: expected a list of texts` }
    }
    const items = [...new Set(value.map(v => v.trim()).filter(v => v !== ''))]
    return items.length > 0 ? { ok: true, value: items } : { ok: false, error: `${key}: the list is empty` }
  }

  const text = typeof value === 'string' ? value.trim() : ''
  if (text === '') return { ok: false, error: `${key}: expected a text` }

  if (field.type === 'choice' && !field.options.includes(text)) {
    return { ok: false, error: `${key}: expected one of ${field.options.join(', ')}` }
  }
  if (field.type === 'date') {
    const yearly = field.precision === 'month-day'
    if (!isDay(yearly ? `2024-${text}` : text)) {
      return { ok: false, error: `${key}: expected ${yearly ? 'MM-DD' : 'YYYY-MM-DD'}` }
    }
  }
  return { ok: true, value: text }
}

/** The text a field's editor starts with. Lists: one item per line. */
export function factValueToText(value: FactValue): string {
  return Array.isArray(value) ? value.join('\n') : String(value)
}

const EXPECTED: Record<FactField['type'], string> = {
  text:   'Enter a value.',
  number: 'Enter a whole number, 1 or more.',
  choice: 'Choose one of the options.',
  date:   'Enter a real date.',
  list:   'Enter at least one item, one per line.',
  file:   'Files cannot be typed in.',
}

export type FactTextCheck = { ok: true; value: FactValue } | { ok: false; message: string }

/** What a person typed, back as the field's value (FA-A.11). */
export function factValueFromText(key: string, field: FactField, text: string): FactTextCheck {
  let value: unknown = text
  if (field.type === 'list') value = text.split('\n')
  if (field.type === 'number') value = /^\d+$/.test(text.trim()) ? Number(text.trim()) : null

  const check = field.type === 'file' ? null : checkFactValue(key, field, value)
  return check?.ok === true ? check : { ok: false, message: EXPECTED[field.type] }
}
