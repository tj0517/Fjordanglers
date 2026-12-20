/** Which messages are the same one. See the comment on `archive_messages.dedup_key` in the migration. */
import { createHash } from 'node:crypto'
import { mailCore } from './mail'
import { comparable } from './text'
import type { ParsedMessage } from './types'

/**
 * A key per message of one conversation, in the order of the file. Minute, text and "has media" only:
 * an iPhone and an Android write the same message with other seconds, other file names and maybe another
 * contact name. The counter keeps two identical messages of one minute apart.
 */
export function dedupKeys(messages: ParsedMessage[]): string[] {
  const seen = new Map<string, number>()
  return messages.map((m) => {
    if (m.externalId != null) return `id:${m.externalId}`
    const minute = Math.floor(m.at.getTime() / 60_000)
    const hash = createHash('sha256').update(`${minute}|${m.media.length > 0}|${comparable(m.text)}`).digest('hex').slice(0, 32)
    const n = (seen.get(hash) ?? 0) + 1
    seen.set(hash, n)
    return `fp:${hash}:${n}`
  })
}

/** An archived e-mail without a Message-ID: a copy from `messages`, where most rows have none. */
export interface StoredMail {
  id: string
  address: string
  direction: string | null
  at: Date
  subject: string | null
  body: string
}

/** Our webhook stores the time of arrival, the mailbox the time of sending. */
const MAIL_WINDOW = 48 * 3_600_000

/**
 * Finds the stored copy of a mail by what it says: same side, same person, at most two days apart. A
 * footer added on the way is allowed for. An incoming mail may be under another address of the same
 * client, then the text has to be long enough to be nobody else's; our own mail may not, because the
 * same text goes to many people. Each copy is found once.
 */
export function storedMailFinder(stored: StoredMail[]): (address: string, message: ParsedMessage) => string | null {
  const byStart = new Map<string, (StoredMail & { core: string })[]>()
  for (const mail of stored) {
    const core = mailCore(mail.body, mail.subject)
    if (core === '') continue
    const start = core.slice(0, 12)
    byStart.set(start, [...(byStart.get(start) ?? []), { ...mail, core }])
  }
  return (address, message) => {
    const core = mailCore(message.text, message.subject)
    const list = byStart.get(core.slice(0, 12)) ?? []
    const gap = (m: StoredMail) => Math.abs(m.at.getTime() - message.at.getTime())
    const found = list.filter((m) => {
      if (m.direction !== message.direction || gap(m) > MAIL_WINDOW) return false
      const shorter = Math.min(m.core.length, core.length)
      if (m.core !== core && !(shorter >= 40 && (m.core.startsWith(core) || core.startsWith(m.core)))) return false
      return m.address === address || (message.direction === 'inbound' && shorter >= 40)
    }).sort((a, b) => gap(a) - gap(b))[0]
    if (found == null) return null
    list.splice(list.indexOf(found), 1)
    return found.id
  }
}
