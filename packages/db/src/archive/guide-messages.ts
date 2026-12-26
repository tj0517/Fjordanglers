/**
 * Archive messages as the guide's facts use them (FA-A.15): the messages the AI reads and quotes, where
 * a quoted message came from, and the whole conversation around one.
 *
 * SERVER-ONLY and guarded by the caller (`requireStaff()` in the panel, the panel request on the site).
 * Every read takes the guide and returns only messages of conversations assigned to that guide now:
 * a message of another guide, or of a conversation since reassigned, is simply not there. For a location
 * (FA-A.17) the guide is `ANY_GUIDE`: conversations of whichever guide, never a client's or an unassigned one.
 */
import { COUNTED, PAGE, readAll } from '../read-all'
import { createServiceClient } from '../server'

class GuideMessagesError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GuideMessagesError'
  }
}
// Never the database's message text: it may quote the row.
const failed = (error: { code?: string; message: string }) => new GuideMessagesError(`database error ${error.code ?? ''}`.trim())

export interface GuideMessage {
  id:             string
  conversationId: string
  channel:        string
  author:         string
  direction:      'inbound' | 'outbound' | null
  occurredAt:     string
  body:           string
}

const IDS_PER_READ = 100
/** Instead of a guide's id: any conversation assigned to a guide. */
export const ANY_GUIDE = Symbol('any guide')
type GuideScope = string | typeof ANY_GUIDE
/** A source's ref is text: one that is not an archive message id (older data, a test) is simply not found. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Row = {
  id: string; conversation_id: string; author: string; direction: string | null; occurred_at: string; body: string
  archive_conversations: { channel: string; guide_id: string | null }
}
const message = (r: Row): GuideMessage => ({
  id: r.id, conversationId: r.conversation_id, channel: r.archive_conversations.channel, author: r.author,
  direction: r.direction as GuideMessage['direction'], occurredAt: r.occurred_at, body: r.body,
})

/** The order of a conversation: by time, then by the place in the file for messages of the same minute. */
const inOrder = (a: { id: string; occurred_at: string; position: number }, b: typeof a) =>
  a.occurred_at.localeCompare(b.occurred_at) || a.position - b.position || a.id.localeCompare(b.id)

/** Those of `ids` that are messages of this guide's conversations, oldest first. Unknown and foreign ids are left out. */
export async function readGuideMessages(guide: GuideScope, ids: string[]): Promise<GuideMessage[]> {
  const unique = [...new Set(ids)].filter(id => UUID.test(id))
  const db = createServiceClient()
  const out: GuideMessage[] = []
  for (let i = 0; i < unique.length; i += IDS_PER_READ) {
    const read = db.from('archive_messages')
      .select('id, conversation_id, author, direction, occurred_at, body, archive_conversations!inner(channel, guide_id)')
      .in('id', unique.slice(i, i + IDS_PER_READ))
    const { data, error } = await (guide === ANY_GUIDE
      ? read.not('archive_conversations.guide_id', 'is', null)
      : read.eq('archive_conversations.guide_id', guide))
    if (error != null) throw failed(error)
    out.push(...(data as Row[]).map(message))
  }
  return out.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id))
}

/** Conversations with guides where a message, whoever wrote it, or its subject holds one of these words; case is ignored, accents are not (FA-A.17). */
export async function findTalksWith(words: string[]): Promise<string[]> {
  const patterns = words.map(word => `%${word.replace(/[\\%_]/g, '\\$&')}%`)
  const db = createServiceClient()
  const holding = (column: 'body' | 'subject') => readAll(after => db.from('archive_messages')
    .select('id, conversation_id, archive_conversations!inner(guide_id)', COUNTED).not('archive_conversations.guide_id', 'is', null)
    .ilikeAnyOf(column, patterns).gt('id', after).order('id').limit(PAGE), failed)
  const rows = await Promise.all([holding('body'), holding('subject')])
  return [...new Set(rows.flat().map(r => r.conversation_id))]
}

export interface TalkMessage extends GuideMessage { subject: string | null }

/** Every message of these conversations, each conversation in its order; only those assigned to a guide now. */
export async function readTalks(conversationIds: string[]): Promise<TalkMessage[]> {
  const db = createServiceClient()
  const rows = []
  for (let i = 0; i < conversationIds.length; i += IDS_PER_READ) {
    rows.push(...await readAll(after => db.from('archive_messages')
      .select('id, conversation_id, author, direction, occurred_at, position, subject, body, archive_conversations!inner(channel, guide_id)', COUNTED)
      .in('conversation_id', conversationIds.slice(i, i + IDS_PER_READ)).not('archive_conversations.guide_id', 'is', null)
      .gt('id', after).order('id').limit(PAGE), failed))
  }
  return rows.sort((a, b) => a.conversation_id.localeCompare(b.conversation_id) || inOrder(a, b)).map(r => ({ ...message(r), subject: r.subject }))
}

export interface MessageSource { channel: string; occurredAt: string }

/** Channel and date of each quoted message that still belongs to the guide, by message id. */
export async function readMessageSources(guide: GuideScope, ids: string[]): Promise<Record<string, MessageSource>> {
  const messages = await readGuideMessages(guide, ids)
  return Object.fromEntries(messages.map(m => [m.id, { channel: m.channel, occurredAt: m.occurredAt }]))
}

export interface ConversationView {
  id:         string
  channel:    string
  title:      string
  importedAt: string
  messages:   { id: string; author: string; direction: 'inbound' | 'outbound' | null; occurredAt: string; body: string }[]
}

/** The whole conversation that holds this message, when it is the guide's; null otherwise. */
export async function readGuideConversation(guide: GuideScope, messageId: string): Promise<ConversationView | null> {
  const [quoted] = await readGuideMessages(guide, [messageId])
  if (quoted == null) return null
  const db = createServiceClient()
  const { data: conversation, error } = await db.from('archive_conversations')
    .select('id, channel, title, created_at').eq('id', quoted.conversationId).not('guide_id', 'is', null).maybeSingle()
  if (error != null) throw failed(error)
  if (conversation == null) return null

  const rows = await readAll(after => db.from('archive_messages')
    .select('id, author, direction, occurred_at, position, body', COUNTED)
    .eq('conversation_id', conversation.id).gt('id', after).order('id').limit(PAGE), failed)
  rows.sort(inOrder)
  return {
    id: conversation.id, channel: conversation.channel, title: conversation.title, importedAt: conversation.created_at,
    messages: rows.map(r => ({
      id: r.id, author: r.author, direction: r.direction as 'inbound' | 'outbound' | null, occurredAt: r.occurred_at, body: r.body,
    })),
  }
}
