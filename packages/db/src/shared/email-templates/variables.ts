/**
 * The variables of an e-mail text (FA-7.19) and the one function that fills them in.
 *
 * A text from `email_templates` (or its copy in code) is plain text with names in curly brackets.
 * `fillParts` puts the values in; a variable that has no value for this mail leaves neither a hole
 * nor a bracket: it goes together with the comma or the preposition that led to it
 * ("our guides in {country}." → "our guides."), and the sentence is tidied around it.
 *
 * Pure: no I/O, no React — the site fills with it, the panel checks a text with it before saving.
 */

export const EMAIL_VARIABLES = ['firstName', 'tripTitle', 'replyBy', 'guideName', 'dates', 'ref', 'country', 'reviewLink'] as const
export type EmailVariable = (typeof EMAIL_VARIABLES)[number]
export type EmailVariableValues = Partial<Record<EmailVariable, string | null | undefined>>

/** A text after filling: plain pieces, and the values that came from a variable (so a mail can set one in bold). */
export interface FilledPart {
  text: string
  variable?: EmailVariable
}

const TOKEN = /\{([^{}]*)\}/g

function isVariable(name: string): name is EmailVariable {
  return (EMAIL_VARIABLES as readonly string[]).includes(name)
}

const VARIABLE_LIST = EMAIL_VARIABLES.map(name => `{${name}}`).join(', ')

/**
 * What is wrong with the curly brackets of a text, as a sentence for the person editing it — or null.
 * A name that is not a variable is refused here, on save, so it can never reach a client as "{foo}".
 */
export function variableProblem(text: string): string | null {
  const unknown = [...text.matchAll(TOKEN)].map(m => m[1]).filter(name => !isVariable(name))
  if (unknown.length > 0) {
    return `Unknown variable {${unknown[0]}}. The variables are ${VARIABLE_LIST}.`
  }
  if (/[{}]/.test(text.replace(TOKEN, ''))) {
    return `A curly bracket without a variable. Curly brackets are only for ${VARIABLE_LIST}.`
  }
  return null
}

/** A value is one line: whatever came in (a name from a form, a title) cannot break a subject or a sentence. */
function oneLine(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim()
}

/** The comma, or the preposition, that leads to a variable — it goes when the variable is empty. */
const LEAD_IN = /(?:,[ \t]*|(?:(?<=[ \t\n])|^)(?:in|to|for|with|from|of|on|at|by|near|around|about)[ \t]+)$/i

const startSentence = (piece: string) =>
  piece.replace(/^[\s,.:;!?\-–—]+/, '').replace(/^\p{Ll}/u, letter => letter.toUpperCase())

/**
 * Fill one text. Only the place where an empty variable stood is tidied — the rest of the text is
 * the author's and stays as written. Unknown names are treated like a variable without a value:
 * saving refuses them, so this only matters for a row written past the panel.
 */
export function fillParts(text: string, values: EmailVariableValues): FilledPart[] {
  const parts: FilledPart[] = []
  // An empty variable was just dropped: the next piece of text has to be joined to what is before it.
  let joining = false

  const literal = (raw: string) => {
    let piece = raw.replace(/[{}]/g, '')
    if (piece === '') return
    const last = parts.at(-1)

    if (joining) {
      if (last == null) {
        // Nothing before it: this piece starts the text.
        piece = startSentence(piece)
        if (piece === '') return
      } else if (last.variable != null) {
        piece = piece.replace(/^[ \t]+(?=[.,:;!?])/, '')
      } else if (/^[ \t]*[.,:;!?]/.test(piece)) {
        last.text = last.text.replace(/[ \t]+$/, '')
        piece = piece.replace(/^[ \t]+/, '')
        // "price. , see you" → "price. See you"
        if (/[.!?]$/.test(last.text) && /^[,;:]/.test(piece)) {
          piece = ` ${startSentence(piece)}`
        }
      } else if (/[ \t]$/.test(last.text)) {
        piece = piece.replace(/^[ \t]+/, '')
      }
      joining = false
    }

    const before = parts.at(-1)
    if (before != null && before.variable == null) before.text += piece
    else parts.push({ text: piece })
  }

  let cursor = 0
  for (const match of text.matchAll(TOKEN)) {
    literal(text.slice(cursor, match.index))
    cursor = match.index + match[0].length

    const name = match[1]
    const value = isVariable(name) ? oneLine(values[name]) : ''
    if (value !== '' && isVariable(name)) {
      parts.push({ text: value, variable: name })
      joining = false
      continue
    }

    const last = parts.at(-1)
    if (last != null && last.variable == null) {
      last.text = last.text.replace(LEAD_IN, '')
      if (last.text === '') parts.pop()
    }
    joining = true
  }
  literal(text.slice(cursor))

  const first = parts[0]
  if (first != null && first.variable == null) first.text = first.text.replace(/^\s+/, '')
  const last = parts.at(-1)
  if (last != null && last.variable == null) last.text = last.text.replace(/\s+$/, '')

  return parts.filter(part => part.text !== '')
}

/** `fillParts` as one string. */
export function fillText(text: string, values: EmailVariableValues): string {
  return fillParts(text, values).map(part => part.text).join('')
}

/** A filled text that becomes a mail header or a heading: one line, whatever the stored text holds. */
export function fillLine(text: string, values: EmailVariableValues): string {
  return oneLine(fillText(text, values))
}

/** The paragraphs of a filled text: an empty line separates them; one that ends up empty is left out. */
export function fillParagraphs(text: string, values: EmailVariableValues): FilledPart[][] {
  return text
    .split(/\n[ \t]*\n/)
    .map(paragraph => fillParts(paragraph.trim(), values))
    .filter(parts => parts.length > 0)
}
