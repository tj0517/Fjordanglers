/**
 * One uploaded file into the archive (FA-A.13). The caller has checked who is asking and passes the id.
 *
 * The raw file is deleted as soon as it has been read into memory, before anything is parsed: whatever
 * happens later, media and skipped conversations do not survive in it.
 */
import { createHash } from 'node:crypto'
import {
  claimUpload, discardImport, emailsWithoutId, finishImport, readPeople, readTeam, saveConversation, sharedConversations,
  takeUpload, type ArchiveMessageInput,
} from '@fa/db/archive/store'
import { COUNTRY_ISO, normalisePhoneForStorage } from '../inquiries/create'
import { dedupKeys, storedMailFinder } from './dedup'
import { indexArchive, type ArchiveIndexDeps } from './indexing'
import { instagramKey, matchPerson, phoneKey, type ArchivePerson } from './match'
import { readExport } from './read-export'
import { EMAIL_ADDRESS, comparable, storable } from './text'
import { ArchiveFormatError, type ArchiveChannel, type ParsedConversation } from './types'

/** Messages per database call: one call is one transaction and has to stay far below its time limit. */
const BATCH = 2000
const PARALLEL = 6

export type ImportResult =
  | { ok: false; code: ArchiveFormatError['code'] | 'gone' }
  | { ok: true; channel: ArchiveChannel; conversations: number; messages: number; newMessages: number; failures: string[] }

/** Guides and clients in one list: a name that fits a guide and a client fits two people. */
export async function listPeople(): Promise<ArchivePerson[]> {
  const { guides, inquiries } = await readPeople()
  const people: ArchivePerson[] = guides.map(g => ({
    kind: 'guide', id: g.id,
    // "Runa Vexholm & Odo Brackwell" are two names of one record.
    names: [...new Set([g.name, ...g.name.split(/\s*&\s*/)])],
    phones: g.phones.map(phoneKey).filter(p => p != null),
    emails: g.emails.map(e => e.trim().toLowerCase()),
    instagram: g.instagram.map(instagramKey).filter(a => a !== ''),
  }))
  const clients = new Map<string, ArchivePerson>()
  // Oldest first, so a client is named by the oldest inquiry, as in archive_copy_inquiry_emails().
  for (const inquiry of inquiries) {
    const email = (inquiry.email ?? '').trim().toLowerCase()
    const key = EMAIL_ADDRESS.test(email) ? email : inquiry.id
    const client = clients.get(key) ?? { kind: 'client', id: inquiry.id, names: [], phones: [], emails: key === email ? [email] : [], instagram: [] }
    clients.set(key, client)
    client.names.push(inquiry.name)
    const phone = normalisePhoneForStorage(inquiry.phone, COUNTRY_ISO[inquiry.country ?? ''])
    const key164 = phone == null ? null : phoneKey(phone)
    if (key164 != null) client.phones.push(key164)
  }
  return [...people, ...clients.values()]
}

/**
 * Saves the file, then indexes what is new for search (FA-A.14). Indexing never fails the import: a
 * provider failure is stored and shown under the counter, and the next run catches up.
 */
export async function importArchiveFile(input: { importId: string; actorId: string }, deps: ArchiveIndexDeps): Promise<ImportResult> {
  const { importId, actorId } = input
  const claimed = await claimUpload(importId, actorId)
  if (claimed == null) return { ok: false, code: 'gone' }

  let parsed
  try {
    const zip = await takeUpload(importId, claimed.path)
    if (zip == null) {
      await discardImport(importId)
      return { ok: false, code: 'gone' }
    }
    const team = await readTeam()
    parsed = await readExport(claimed.fileName, zip, team)
  } catch (error) {
    // Nothing of the file was saved, so there is no import to show.
    await discardImport(importId)
    if (error instanceof ArchiveFormatError) return { ok: false, code: error.code }
    throw error
  }

  const { channel, conversations } = parsed
  const people = await listPeople()
  const findStored = channel === 'email' ? storedMailFinder(await emailsWithoutId()) : null
  const failures = [...parsed.unreadable]
  let messages = 0
  let newMessages = 0

  const queue = [...conversations]
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let next = queue.shift(); next != null; next = queue.shift()) {
      messages += next.messages.length
      try {
        // Not `+= await`: that would read the sum before the other conversations have added to it.
        const added = await saveOne(importId, channel, next, people, findStored)
        newMessages += added
      } catch (error) {
        // The message may quote the row; only the code goes to the log.
        console.error('[archive] a conversation was not saved:', error instanceof Error ? error.name : 'error', (error as { code?: string }).code ?? '')
        failures.push(storable(next.title).slice(0, 200))
      }
    }
  }))

  const saved = conversations.length - (failures.length - parsed.unreadable.length)
  await finishImport(importId, {
    channel, conversations: conversations.length, messages, newMessages, failures,
    status: failures.length === 0 ? 'done' : saved === 0 ? 'failed' : 'partial',
  })
  await indexArchive(deps)
  return { ok: true, channel, conversations: conversations.length, messages, newMessages, failures }
}

async function saveOne(
  importId: string, channel: ArchiveChannel, conversation: ParsedConversation, people: ArchivePerson[],
  findStored: ReturnType<typeof storedMailFinder> | null,
): Promise<number> {
  const title = storable(conversation.title).slice(0, 500)
  const keys = dedupKeys(conversation.messages)
  const known: { id: string; external_id: string }[] = []
  const rows: ArchiveMessageInput[] = []
  conversation.messages.forEach((m, position) => {
    const stored = findStored?.(conversation.matchKey ?? '', m) ?? null
    if (stored != null) {
      if (m.externalId != null) known.push({ id: stored, external_id: storable(m.externalId) })
      return
    }
    rows.push({
      author: storable(m.author), direction: m.direction, occurred_at: m.at.toISOString(), position,
      subject: m.subject == null ? null : storable(m.subject), body: storable(m.text), media: m.media,
      external_id: m.externalId == null ? null : storable(m.externalId), dedup_key: storable(keys[position]),
    })
  })

  let conversationId: string | null = null
  let matchKey = conversation.matchKey
  if (matchKey == null) {
    const shared = await sharedConversations(channel, keys)
    // Under the same name one shared message is enough; under another one it may be a text sent to many.
    conversationId = shared.find(s => comparable(s.title) === comparable(title) || s.shared >= 5)?.id ?? null
    matchKey = `${comparable(title)}#${keys[0]}`
  }

  const match = matchPerson(conversation, people)
  const document = conversation.document == null ? null : storable(conversation.document)
  let added = 0
  for (let at = 0; at === 0 || at < rows.length; at += BATCH) {
    const saved = await saveConversation({
      importId, conversationId, channel, matchKey: storable(matchKey), title,
      isGroup: conversation.isGroup, participants: conversation.participants.map(storable),
      guideId: match?.person.kind === 'guide' ? match.person.id : null,
      inquiryId: match?.person.kind === 'client' ? match.person.id : null,
      matchedBy: match?.by ?? null,
      // Known mails are counted with the first batch, so the sum is what the file held.
      inFile: Math.min(BATCH, rows.length - at) + (at === 0 ? conversation.messages.length - rows.length : 0),
      messages: rows.slice(at, at + BATCH),
      document: at === 0 && document != null ? { body: document, content_hash: createHash('sha256').update(document).digest('hex') } : null,
      known: at === 0 ? known : [],
    })
    conversationId = saved.conversationId ?? conversationId
    added += saved.added
  }
  return added
}
