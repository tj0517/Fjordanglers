/**
 * One mail thread per inquiry (FA-7.19).
 *
 * Every e-mail to a client about one inquiry is a reply in one thread: it answers the last mail of
 * that thread — the client's or ours — and carries the subject the thread started with. A guide has
 * a thread of their own on the same inquiry; the two never mix.
 *
 * The ids used are the ones a mailbox knows: stored when a mail is sent or received, and for older
 * messages read from Resend when a reply first needs them (no backfill).
 */

import type { DbClient } from '@fa/db/db-client'
import type { EmailConfig } from '../channels/config'
import { normalizeMessageId, parseMessageIds, sameThreadSubject, threadSubjectOf, trimReferences } from '../channels/email-ids'
import { fetchReceivedEmail, fetchSentMessageId } from '../channels/resend-lookup'

export interface EmailThreadOf {
  inquiryId:      string
  counterpart:    'angler' | 'guide'
  /** guides.id — only for a guide's thread. */
  counterpartId?: string | null
}

export interface EmailThread {
  /** The subject the thread is known by, without "Re:". Null: no mail yet — the next one names it. */
  subject:    string | null
  /** True when `subject` is not stored on the inquiry yet (a conversation older than this rule). */
  adopted:    boolean
  /** Message-ID of the last mail of the thread. Null: nothing to answer. */
  inReplyTo:  string | null
  /** Message-IDs of the thread so far, oldest first, the last one being `inReplyTo`. */
  references: string[]
}

export const NO_THREAD: EmailThread = { subject: null, adopted: false, inReplyTo: null, references: [] }

/** A mail that left or arrived — not a draft, not one still queued, not a failed one. */
const IN_THREAD_STATUSES = ['sent', 'delivered', 'read', 'received']
/** How many older messages may be asked about at Resend to find one whose id is known. */
const LOOKUPS_MAX = 3

interface ThreadRow {
  id:               string
  direction:        string
  subject:          string | null
  external_id:      string | null
  email_message_id: string | null
  email_references: string[] | null
}

/** Reads the id of an older message from Resend and keeps it. Null when Resend no longer has the mail. */
async function resolveId(client: DbClient, row: ThreadRow, email: EmailConfig): Promise<string | null> {
  if (row.external_id == null || row.external_id.startsWith('fake-')) return null
  if (row.direction === 'outbound') {
    const id = await fetchSentMessageId(email, row.external_id)
    if (id != null) await client.from('messages').update({ email_message_id: id }).eq('id', row.id)
    return id
  }
  if (email.isFaked()) return null
  const received = await fetchReceivedEmail(email, row.external_id)
  if (received?.messageId == null) return null
  row.email_references = received.references
  await client.from('messages').update({
    email_message_id:  received.messageId,
    email_in_reply_to: received.inReplyTo,
    email_references:  received.references,
  }).eq('id', row.id)
  return received.messageId
}

/**
 * The subject of the client's thread: the one stored on the inquiry, or — for a conversation that
 * was running before threads — the subject of its last mail. `subjects` are those of the mails
 * with the client that left or arrived, oldest first.
 */
export function clientThreadSubject(stored: string | null | undefined, subjects: readonly (string | null)[]): { subject: string | null; adopted: boolean } {
  if (stored != null && threadSubjectOf(stored) !== '') return { subject: stored, adopted: false }
  const last = [...subjects].reverse().find(s => threadSubjectOf(s) !== '')
  return last != null ? { subject: threadSubjectOf(last), adopted: true } : { subject: null, adopted: false }
}

/** Is this a mail that left or arrived (not a draft, not queued, not failed)? */
export function isInEmailThread(status: string): boolean {
  return IN_THREAD_STATUSES.includes(status)
}

/** The thread the next mail to this counterpart joins. */
export async function loadEmailThread(client: DbClient, of: EmailThreadOf, email: EmailConfig): Promise<EmailThread> {
  let query = client
    .from('messages')
    .select('id, direction, subject, external_id, email_message_id, email_references')
    .eq('inquiry_id', of.inquiryId)
    .eq('channel', 'email')
    .eq('counterpart', of.counterpart)
    .in('status', IN_THREAD_STATUSES)
    .order('occurred_at', { ascending: true })
  if (of.counterpart === 'guide' && of.counterpartId != null) query = query.eq('counterpart_id', of.counterpartId)
  const { data, error } = await query
  if (error != null) throw new Error(`[email-thread] messages read failed: ${error.message}`)
  let rows: ThreadRow[] = data ?? []

  let subject: string | null = null
  let adopted = false
  if (of.counterpart === 'angler') {
    const { data: inquiry, error: inquiryErr } = await client
      .from('inquiries').select('email_thread_subject').eq('id', of.inquiryId).maybeSingle()
    if (inquiryErr != null) throw new Error(`[email-thread] inquiry read failed: ${inquiryErr.message}`)
    ;({ subject, adopted } = clientThreadSubject(inquiry?.email_thread_subject, rows.map(row => row.subject)))
    // A mail under another subject is another thread at the client; it is not part of this chain.
    if (subject != null) rows = rows.filter(row => row.subject == null || sameThreadSubject(row.subject, subject))
  }

  let lookups = 0
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]
    let id = normalizeMessageId(row.email_message_id)
    if (id == null && lookups < LOOKUPS_MAX) {
      lookups++
      id = await resolveId(client, row, email)
    }
    if (id == null) continue
    const cited = parseMessageIds(row.email_references ?? [])
    const earlier = cited.length > 0
      ? cited
      : rows.slice(0, i).map(r => normalizeMessageId(r.email_message_id)).filter((x): x is string => x != null)
    return { subject, adopted, inReplyTo: id, references: trimReferences([...earlier.filter(x => x !== id), id]) }
  }
  return { subject, adopted, inReplyTo: null, references: [] }
}

/** Names the client thread of an inquiry. Called with the first mail to the client, and when a new thread is started on purpose. */
export async function setEmailThreadSubject(client: DbClient, inquiryId: string, subject: string): Promise<void> {
  const base = threadSubjectOf(subject)
  if (base === '') return
  const { error } = await client.from('inquiries').update({ email_thread_subject: base }).eq('id', inquiryId)
  if (error != null) console.error('[email-thread] could not store the thread subject:', error.message)
}

export interface EmailMatch {
  inquiryId:     string
  counterpart:   'angler' | 'guide'
  counterpartId: string | null
}

/**
 * The conversation a received mail belongs to, by the ids it cites: the mail it answers first, then
 * its references from the newest. The matched message decides whose thread it is — a reply to a
 * mail we sent a guide is a guide's message, whatever address it came from. Throws when the messages
 * could not be read: that is not "no match".
 */
export async function matchEmailByIds(client: DbClient, inReplyTo: string | null, references: readonly string[]): Promise<EmailMatch | null> {
  const ids = parseMessageIds([inReplyTo, ...[...references].reverse()])
  if (ids.length === 0) return null
  const { data, error } = await client
    .from('messages')
    .select('inquiry_id, counterpart, counterpart_id, email_message_id')
    .eq('channel', 'email')
    .in('email_message_id', ids)
  if (error != null) throw new Error(`[email-thread] match by ids failed: ${error.code}`)
  for (const id of ids) {
    const hit = data.find(row => row.email_message_id === id)
    if (hit != null && (hit.counterpart === 'angler' || hit.counterpart === 'guide')) {
      return { inquiryId: hit.inquiry_id, counterpart: hit.counterpart, counterpartId: hit.counterpart_id }
    }
  }
  return null
}
