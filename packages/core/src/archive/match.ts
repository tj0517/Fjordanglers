/**
 * Who is this conversation with? Phone, then e-mail, then Instagram account, then name. The first of them
 * that points at anybody decides: at one person — that is them; at several — a human chooses.
 */
import { normalisePhoneForStorage } from '../inquiries/create'
import { nameFits } from './text'
import type { ParsedConversation } from './types'

export interface ArchivePerson {
  kind: 'guide' | 'client'
  /** Guide id, or the id of the client's oldest inquiry. */
  id: string
  names: string[]
  phones: string[]
  emails: string[]
  instagram: string[]
}

export type MatchedBy = 'phone' | 'email' | 'instagram' | 'name'

/** Meta and chat.db may leave out the "+"; a local number without a country is never guessed. */
export function phoneKey(raw: string): string | null {
  const trimmed = raw.trim()
  const phone = normalisePhoneForStorage(trimmed)
  return phone != null && /^\+[1-9]\d{6,14}$/.test(phone) ? phone : null
}

/** "https://instagram.com/Torvald.Quillfeather/?hl=en", "@torvald.quillfeather" → "torvaldquillfeather": the export's folder names drop dots and underscores. */
export function instagramKey(raw: string): string {
  const path = /instagram\.com\/([^/?#]+)/i.exec(raw)?.[1] ?? raw
  return path.trim().replace(/^@/, '').toLowerCase().replace(/[._]/g, '')
}

export function matchPerson(
  conversation: Pick<ParsedConversation, 'isGroup' | 'hints'>, people: ArchivePerson[],
): { person: ArchivePerson; by: MatchedBy } | null {
  if (conversation.isGroup) return null
  const { phones, emails, instagram, names } = conversation.hints
  const wantedPhones = phones.map(phoneKey).filter(p => p != null)
  const wantedEmails = emails.map(e => e.trim().toLowerCase())
  const wantedAccounts = instagram.map(instagramKey).filter(a => a !== '')

  const steps: [MatchedBy, (p: ArchivePerson) => boolean][] = [
    ['phone', p => p.phones.some(x => wantedPhones.includes(x))],
    ['email', p => p.emails.some(x => wantedEmails.includes(x))],
    ['instagram', p => p.instagram.some(x => wantedAccounts.includes(x))],
    ['name', p => p.names.some(mine => names.some(n => nameFits(n, mine)))],
  ]
  for (const [by, fits] of steps) {
    const found = people.filter(fits)
    if (found.length === 1) return { person: found[0], by }
    if (found.length > 1) return null
  }
  return null
}
