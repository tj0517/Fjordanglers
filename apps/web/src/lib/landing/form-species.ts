/**
 * Design pass 2, batch 10 (tj 2026-12-09) — the species "What would you like to catch?" offers on
 * a page built from sections: the names of its "What you fish for" cards (`species_cards`), in the
 * panel's order; a page with no such section of its own offers the species of its hub's season
 * calendar (tj 2026-12-13), else every species of its hub's pages (the order is in landing-queries'
 * formSpecies). Hidden sections do not count. Names repeat once (case ignored).
 */

import { MAX_SPECIES } from '@/lib/forms/form-texts'

/** The names in a list of `{ name }` items (raw JSON) — `species_cards` cards or calendar species — in order. */
export function speciesNamesOf(items: unknown): string[] {
  if (!Array.isArray(items)) return []
  const out: string[] = []
  for (const item of items) {
    if (item == null || typeof item !== 'object' || Array.isArray(item)) continue
    const name = (item as Record<string, unknown>).name
    if (typeof name === 'string' && name.trim() !== '') out.push(name.trim())
  }
  return out
}

/** Several sections' names as one list: first occurrence wins, at most MAX_SPECIES. */
export function mergeSpecies(lists: readonly (readonly string[])[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const name of lists.flat()) {
    const key = name.toLocaleLowerCase('en')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out.slice(0, MAX_SPECIES)
}

/** The section types that ask "What would you like to catch?". */
export const FORM_SECTION_TYPES: readonly string[] = ['inquiry_form', 'plan_form', 'suggestion']
