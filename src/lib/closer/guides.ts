/**
 * Closer — guide names in a Destination entry. FA-S.01 (tj 2026-12-13).
 *
 * The bot follows the entry exactly: a guide is named only where the entry allows it (New Zealand:
 * once the client has used the name; Iceland: never). The hard rules (rules.ts) and the replay audit
 * read the names from here, so both check the same list.
 *
 * Names come from the entry's "Who covers what" table (columns "first choice" and "backup").
 * A one-word name ("Kristina") is matched as a first name; a longer one ("Natales Fly Fishing")
 * only as the whole name, so "Puerto Natales" is not a guide.
 */

const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export function guideNamesIn(destinationBody: string): string[] {
  const names = new Set<string>()
  let columns: number[] | null = null
  for (const line of destinationBody.split('\n')) {
    const t = line.trim()
    if (!t.startsWith('|')) { columns = null; continue }
    const cells = t.slice(1, t.endsWith('|') ? -1 : undefined).split('|').map(c => c.trim())
    if (columns == null) {
      const found = cells.flatMap((c, i) => (/^(first choice|backup)$/i.test(c) ? [i] : []))
      columns = found.length > 0 ? found : null
      continue
    }
    if (cells.every(c => /^:?-+:?$/.test(c))) continue
    for (const i of columns) {
      const name = (cells[i] ?? '').replace(/\*/g, '').trim()
      if (name !== '' && !/^[—–-]+$/.test(name)) names.add(name)
    }
  }
  return [...names]
}

/** The entry forbids naming guides at all ("Never name the guides, not even by first name"). */
export function entryForbidsGuideNames(destinationBody: string): boolean {
  return /never name the guides?\b/i.test(destinationBody)
}

/** `text` mentions the guide `name` (accent- and case-insensitive, whole words). */
export function mentionsName(text: string, name: string): boolean {
  const n = plain(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
  return new RegExp(`(^|[^\\p{L}])${n}($|[^\\p{L}])`, 'u').test(plain(text))
}
