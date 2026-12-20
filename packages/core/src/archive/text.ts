/** Text helpers shared by the parsers, the matcher and the deduplication. */

const DIRECTION_MARKS = /[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g

/** Invisible direction marks out, special spaces to plain ones. */
export const plainSpaces = (s: string): string => s.replace(DIRECTION_MARKS, '').replace(/[\u00a0\u202f\u2009]/g, ' ')

/** What Postgres can store: no NUL, no half of a surrogate pair. */
export const storable = (s: string): string => s.replace(/\0/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd')

/** For comparing: case, spacing and invisible marks do not count. */
export const comparable = (s: string): string => plainSpaces(s).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()

const LETTERS: Record<string, string> = { ł: 'l', ø: 'o', đ: 'd', ð: 'd', þ: 'th', æ: 'ae', œ: 'oe', ß: 'ss', ı: 'i' }

/** "Tórvald  Quillfeather 🎣" → ["torvald", "quillfeather"]. */
function nameTokens(name: string): string[] {
  return plainSpaces(name).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[łøđðþæœßı]/g, c => LETTERS[c] ?? c)
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

/**
 * Does a name from an export fit a person's name? A part of it does ("Torvald" → Torvald Quillfeather), and so does
 * the whole name with something added ("Torvald Quillfeather NZ"). A single letter or a number alone never does.
 */
export function nameFits(exportName: string, personName: string): boolean {
  const given = nameTokens(exportName)
  const person = nameTokens(personName)
  if (!given.some(t => t.length >= 2 && /\p{L}/u.test(t))) return false
  const within = (a: string[], b: string[]) => a.length > 0 && a.every(t => b.includes(t))
  return within(given, person) || (person.length >= 2 && within(person, given))
}

/** A phone number written as a name ("+64 21 123 456"). */
export const looksLikePhone = (s: string): boolean => {
  const plain = plainSpaces(s).trim()
  return /^\+?[\d\s().-]+$/.test(plain) && plain.replace(/\D/g, '').length >= 7
}

export const EMAIL_ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** The name of a file without folders, extension and the "(1)" a browser adds to a second download. */
export const fileTitle = (path: string): string =>
  (path.split(/[\\/]/).pop() ?? '').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/\s*\(\d+\)$/, '').trim()
