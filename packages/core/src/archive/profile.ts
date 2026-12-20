import { comparable, fileTitle } from './text'
import type { ParsedConversation } from './types'

/** A guide profile (.md): a source document, kept whole. Its name is in the file name or the first heading. */
export function parseProfile(text: string, fileName: string): ParsedConversation {
  const name = fileTitle(fileName)
  const heading = /^#\s+(.+)$/m.exec(text)?.[1].trim()
  return {
    matchKey: comparable(name), title: heading ?? name, isGroup: false, participants: [], messages: [], document: text,
    hints: { phones: [], emails: [], instagram: [], names: [...new Set([name, heading].filter(n => n != null))] },
  }
}
