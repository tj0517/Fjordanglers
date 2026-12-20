/**
 * Message ids, reference chains and thread subjects of e-mail (FA-7.19). Pure: no I/O.
 *
 * Everything that becomes a mail header passes through here, so a header can never carry a line
 * break or anything but well-formed ids.
 */

const ID_RE = /^<[^<>\s]+>$/
const ID_MAX = 500

/** `<local@domain>` exactly as a mailbox knows it, or null for anything that is not one id. */
export function normalizeMessageId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  const id = trimmed.startsWith('<') ? trimmed : `<${trimmed}>`
  return id.length <= ID_MAX && ID_RE.test(id) ? id : null
}

/** The ids of a `References` / `In-Reply-To` value — a string of ids or a list — in order, each once. */
export function parseMessageIds(raw: unknown): string[] {
  const pieces = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.match(/<[^<>\s]+>/g) ?? [] : []
  const ids: string[] = []
  for (const piece of pieces) {
    const id = normalizeMessageId(piece)
    if (id != null && !ids.includes(id)) ids.push(id)
  }
  return ids
}

/** Most ids a `References` header of ours carries: the first mail of the thread and the latest ones. */
export const REFERENCES_MAX = 12

/** A long chain keeps its root and its newest ids (RFC 5322 allows trimming the middle). */
export function trimReferences(ids: readonly string[], max = REFERENCES_MAX): string[] {
  const unique = [...new Set(ids)]
  return unique.length <= max ? unique : [unique[0], ...unique.slice(unique.length - (max - 1))]
}

/** One line: line breaks and runs of white space become one space. */
export function headerLine(value: string, max = 300): string {
  return [...value.replace(/\s+/g, ' ').trim()].slice(0, max).join('')
}

/** Reply and forward marks mail programs put before a subject, in the languages our clients write in. */
const PREFIX_RE = /^(?:re|aw|sv|vs|odp|antw|rif|r|fw|fwd|wg|tr|vb|pd)\s*(?:\[\d+\])?\s*[:：]\s*/i

/** The subject a thread is known by: reply and forward marks removed, one line. Empty when nothing is left. */
export function threadSubjectOf(subject: string | null | undefined): string {
  let base = headerLine(subject ?? '')
  for (let previous = ''; previous !== base;) {
    previous = base
    base = base.replace(PREFIX_RE, '')
  }
  return base
}

/** The subject of every mail after the first one of its thread. */
export function replySubject(threadSubject: string): string {
  return `Re: ${threadSubjectOf(threadSubject)}`
}

export function sameThreadSubject(a: string | null | undefined, b: string | null | undefined): boolean {
  return threadSubjectOf(a).toLowerCase() === threadSubjectOf(b).toLowerCase()
}

/** `In-Reply-To` and `References` for a reply. Empty for the first mail of a thread. */
export function replyHeaders(inReplyTo: string | null, references: readonly string[]): Record<string, string> {
  const parent = normalizeMessageId(inReplyTo)
  if (parent == null) return {}
  const chain = trimReferences([...parseMessageIds([...references]).filter(id => id !== parent), parent])
  return { 'In-Reply-To': parent, References: chain.join(' ') }
}
