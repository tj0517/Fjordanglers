/**
 * Which locations does a text name (FA-A.17)? Pure, no I/O. The rule behind "a fact about Lumsden is
 * never proposed for Taupō": the quoted passage itself has to name the location, and no other one FA
 * knows. When in doubt, no.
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

/** Names standing in the text as whole words, ignoring case and accents. A longer name wins: "South Iceland" is not "Iceland". */
function namedIn(text: string, names: readonly string[]): Set<string> {
  const found = new Set<string>()
  let rest = fold(text)
  for (const name of [...new Set(names.map(fold))].sort((a, b) => b.length - a.length)) {
    if (name === '') continue
    rest = rest.replace(new RegExp(`(?<![\\p{L}\\p{N}])${literal(name)}(?![\\p{L}\\p{N}])`, 'gu'), () => { found.add(name); return ' | ' })
  }
  for (const [country, alias] of Object.entries(ALIASES)) {
    if (new RegExp(`(?<![\\p{L}\\p{N}])${alias}(?![\\p{L}\\p{N}$])(?! ?dollar)`, 'u').test(rest)) found.add(fold(country))
  }
  return found
}

/** Does the text name this location at all? Which messages are worth reading. */
export function namesLocation(text: string, location: LocationName): boolean {
  return namedIn(text, [location.name, ...COUNTRIES]).has(fold(location.name))
}

/** The spellings to look for in stored text, for a search that ignores case but not accents. */
export function spellingsOf(location: LocationName): string[] {
  return [...new Set([location.name.normalize('NFC'), location.name.normalize('NFD'), fold(location.name), ALIASES[location.name] ?? location.name])]
}

/**
 * Is the passage about this location, and only this one? It has to name it, and of all the others FA knows
 * (`known`, hidden ones too, and every country) it may name only the place's own country. A name that stands
 * under two countries counts only with its country beside it.
 */
export function isAboutLocation(passage: string, location: LocationName, known: readonly LocationName[]): boolean {
  const named = namedIn(passage, [location.name, ...known.map(k => k.name), ...COUNTRIES])
  const own = fold(location.name)
  const country = location.country == null ? null : fold(location.country)
  if (!named.has(own)) return false
  if ([...named].some(name => name !== own && name !== country)) return false
  const elsewhere = known.some(k => fold(k.name) === own && k.country !== location.country)
  return !elsewhere || (country != null && named.has(country))
}

/** A place's name as a person typed it. The database has the last word (`locations_name_shape`). */
export function readLocationName(text: string): { ok: true; value: string } | { ok: false; message: string } {
  const name = text.normalize('NFC').replace(/\s+/gu, ' ').trim()
  if (name === '') return { ok: false, message: 'Enter a name for the place, for example "Taupō".' }
  if (name.length > 100) return { ok: false, message: 'This name is too long: 100 characters at most.' }
  return /\p{Cc}/u.test(name) ? { ok: false, message: 'Enter the name in one line of plain text.' } : { ok: true, value: name }
}
