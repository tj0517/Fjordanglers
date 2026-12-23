/**
 * Which locations does a text name (FA-A.17)? Pure, no I/O. The rule behind "a fact about Lumsden is
 * never proposed for Taupō": the quoted passage names the location, or the conversation up to there named
 * it, and no other one FA knows stands in the way. When in doubt, no.
 */
import { COUNTRIES } from '../countries'
import { fold } from '../fold'

export interface LocationName {
  name:    string
  /** The country a place is in; null for a country. */
  country: string | null
}

/** How guides also write a country. Not as a currency: "NZ$80" names no place. */
const ALIASES: Record<string, string> = { 'New Zealand': 'nz' }

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Which of these names stand in a text as whole words, ignoring case and accents. A longer name wins: "South Iceland" is not "Iceland". */
function nameFinder(names: readonly string[]): (text: string) => Set<string> {
  const whole = [...new Set(names.map(fold))].filter(name => name !== '').sort((a, b) => b.length - a.length)
    .map(name => ({ name, pattern: new RegExp(`(?<![\\p{L}\\p{N}])${literal(name)}(?![\\p{L}\\p{N}])`, 'gu') }))
  const aliases = Object.entries(ALIASES)
    .map(([country, alias]) => ({ name: fold(country), pattern: new RegExp(`(?<![\\p{L}\\p{N}])${alias}(?![\\p{L}\\p{N}$])(?! ?dollar)`, 'u') }))
  return (text) => {
    const found = new Set<string>()
    let rest = fold(text)
    for (const { name, pattern } of whole) rest = rest.replace(pattern, () => { found.add(name); return ' | ' })
    for (const { name, pattern } of aliases) if (pattern.test(rest)) found.add(name)
    return found
  }
}

/** What a text names, seen from one location. */
export interface Named {
  own:     boolean
  /** For a place: the country it is in. */
  country: boolean
  /** Any other location FA knows. */
  other:   boolean
}
export const NOTHING_NAMED: Named = { own: false, country: false, other: false }
export const bothNamed = (a: Named, b: Named): Named => ({ own: a.own || b.own, country: a.country || b.country, other: a.other || b.other })

/** Reads texts for one location. `known`: every location FA knows, hidden ones too; every country is known as well. */
export function namesFor(location: LocationName, known: readonly LocationName[]): (text: string) => Named {
  const find = nameFinder([location.name, ...known.map(k => k.name), ...COUNTRIES])
  const own = fold(location.name)
  const country = location.country == null ? null : fold(location.country)
  return (text) => {
    const found = find(text)
    return {
      own: found.has(own), country: country != null && found.has(country),
      other: [...found].some(name => name !== own && name !== country),
    }
  }
}

/** Does this name also stand under another country? Then it says which one only with the country beside it. */
export const standsTwice = (location: LocationName, known: readonly LocationName[]) =>
  known.some(k => fold(k.name) === fold(location.name) && k.country !== location.country)

/**
 * Is the passage about this location? It names no other one, and either names this one itself, or the
 * conversation up to and including the passage's message (`soFar`) named this one and no other. A passage
 * that names only the place's country is about the country.
 */
export function isAboutLocation(passage: Named, soFar: Named, twice: boolean): boolean {
  const talk = !soFar.other
  if (passage.other) return false
  if (!passage.own && !(soFar.own && talk && !passage.country)) return false
  return !twice || passage.country || (soFar.country && talk)
}

/** The spellings to look for in stored text, for a search that ignores case but not accents. */
export function spellingsOf(location: LocationName): string[] {
  return [...new Set([location.name.normalize('NFC'), location.name.normalize('NFD'), fold(location.name), ALIASES[location.name] ?? location.name])]
}

/** A place's name as a person typed it. The database has the last word (`locations_name_shape`). */
export function readLocationName(text: string): { ok: true; value: string } | { ok: false; message: string } {
  const name = text.normalize('NFC').replace(/\s+/gu, ' ').trim()
  if (name === '') return { ok: false, message: 'Enter a name for the place, for example "Taupō".' }
  if (name.length > 100) return { ok: false, message: 'This name is too long: 100 characters at most.' }
  return /\p{Cc}/u.test(name) ? { ok: false, message: 'Enter the name in one line of plain text.' } : { ok: true, value: name }
}
