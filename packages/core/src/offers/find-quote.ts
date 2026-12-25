/**
 * Is a passage the model quotes really in the file, and on which page (FA-A.36)? The model's own word for
 * it is never taken.
 *
 * Only what layout does to a text is forgiven: spaces and line breaks, a word split at the end of a line,
 * joined letters (ﬁ), invisible characters. Letters, digits and punctuation have to match, and the passage
 * has to start and end where a word or a number does: "2 days" is not in "12 days". A space between two
 * digits counts: "1 2" is not "12".
 */

/** The text of one page; a Word file is one text without a page. */
export interface FilePage { page: number | null; text: string }

const LIGATURES: Record<string, string> = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' }
/** Joined letters taken apart and invisible characters left out. */
export const tidy = (text: string) => text.normalize('NFC').replace(/[ﬀ-ﬆ]/g, c => LIGATURES[c]).replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '')

const isSpace = (c: string | undefined) => c != null && /\s/u.test(c)
const isDigit = (c: string | undefined) => c != null && /\p{Nd}/u.test(c)
const isWord = (c: string | undefined) => c != null && /[\p{L}\p{M}\p{N}]/u.test(c)

/** The visible characters of a text, with what stood before each. */
interface Glyph { char: string; spaced: boolean; /** A hyphen that ends a line inside a word: it may only be layout. */ breaks: boolean }

function glyphsOf(text: string): Glyph[] {
  const glyphs: Glyph[] = []
  let spaced = false
  const chars = [...tidy(text)]
  for (const [i, char] of chars.entries()) {
    if (isSpace(char)) { spaced = true; continue }
    let breaks = false
    if ((char === '-' || char === '\u2010') && isWord(chars[i - 1]) && !isDigit(chars[i - 1])) {
      let next = i + 1
      let newLine = false
      while (isSpace(chars[next])) { newLine ||= chars[next] === '\n' || chars[next] === '\r'; next++ }
      breaks = newLine && isWord(chars[next]) && !isDigit(chars[next])
    }
    glyphs.push({ char, spaced, breaks })
    spaced = false
  }
  return glyphs
}

/** Does `quote` stand in `text` from position `start`? The position after it, or -1. */
function matchAt(quote: Glyph[], text: Glyph[], start: number): number {
  let t = start
  for (let q = 0; q < quote.length; q++) {
    if (text[t]?.breaks && text[t].char !== quote[q].char) t++
    const [wanted, found] = [quote[q], text[t]]
    if (found == null || wanted.char !== found.char) return -1
    if (q > 0 && isDigit(wanted.char) && isDigit(quote[q - 1].char) && wanted.spaced !== found.spaced) return -1
    t++
  }
  return t
}

/** A word or a number goes on across the edge before position `at`: "12", "1.5", "Ice-\nland". */
function insideWord(text: Glyph[], at: number): boolean {
  const [before, after] = [text[at - 1], text[at]]
  if (before == null || after == null) return false
  if (before.breaks || (after.breaks && isWord(text[at + 1]?.char))) return true
  if (after.spaced) return false
  if (isWord(before.char) && isWord(after.char)) return true
  const decimal = (left: Glyph | undefined, mark: Glyph, right: Glyph | undefined) =>
    /[.,:]/.test(mark.char) && isDigit(left?.char) && isDigit(right?.char) && !mark.spaced && right?.spaced === false
  return decimal(text[at - 2], before, after) || decimal(before, after, text[at + 1])
}

/** Looks quotes up in one file: the page a quote stands on, the first one if several, or null. */
export function quoteFinder(pages: readonly FilePage[]): (quote: string) => FilePage | null {
  const prepared = pages.map(page => ({ page, text: glyphsOf(page.text) }))
  return quote => {
    const wanted = glyphsOf(quote)
    if (!wanted.some(g => isWord(g.char))) return null
    for (const { page, text } of prepared) {
      for (let at = 0; at < text.length; at++) {
        if (text[at].char !== wanted[0].char || insideWord(text, at)) continue
        const end = matchAt(wanted, text, at)
        if (end !== -1 && !insideWord(text, end)) return page
      }
    }
    return null
  }
}
