/**
 * Archive messages as the guide's facts use them (FA-A.15): the messages the AI reads and quotes, where
 * a quoted message came from, and the whole conversation around one.
 *
 * SERVER-ONLY and guarded by the caller (`requireStaff()` in the panel, the panel request on the site).
 * Every read takes the guide and returns only messages of conversations assigned to that guide now:
 * a message of another guide, or of a conversation since reassigned, is simply not there.
 */
import { PAGE, readAll } from '../read-all'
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

/** Those of `ids` that are messages of this guide's conversations, oldest first. Unknown and foreign ids are left out. */
export async function readGuideMessages(guideId: string, ids: string[]): Promise<GuideMessage[]> {
  const unique = [...new Set(ids)].filter(id => UUID.test(id))
  const db = createServiceClient()
  const out: GuideMessage[] = []
  for (let i = 0; i < unique.length; i += IDS_PER_READ) {
    const { data, error } = await db.from('archive_messages')
      .select('id, conversation_id, author, direction, occurred_at, body, archive_conversations!inner(channel, guide_id)')
      .in('id', unique.slice(i, i + IDS_PER_READ))
      .eq('archive_conversations.guide_id', guideId)
    if (error != null) throw failed(error)
    out.push(...(data as Row[]).map(message))
  }
  return out.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id))
}

export interface MessageSource { channel: string; occurredAt: string }

/** Channel and date of each quoted message that still belongs to the guide, by message id. */
export async function readMessageSources(guideId: string, ids: string[]): Promise<Record<string, MessageSource>> {
  const messages = await readGuideMessages(guideId, ids)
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
export async function readGuideConversation(guideId: string, messageId: string): Promise<ConversationView | null> {
  const [quoted] = await readGuideMessages(guideId, [messageId])
  if (quoted == null) return null
  const db = createServiceClient()
  const { data: conversation, error } = await db.from('archive_conversations')
    .select('id, channel, title, created_at').eq('id', quoted.conversationId).eq('guide_id', guideId).maybeSingle()
  if (error != null) throw failed(error)
  if (conversation == null) return null

  const rows = await readAll(after => db.from('archive_messages')
    .select('id, author, direction, occurred_at, position, body')
    .eq('conversation_id', conversation.id).gt('id', after).order('id').limit(PAGE), failed)
  rows.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.position - b.position || a.id.localeCompare(b.id))
  return {
    id: conversation.id, channel: conversation.channel, title: conversation.title, importedAt: conversation.created_at,
    messages: rows.map(r => ({
      id: r.id, author: r.author, direction: r.direction as 'inbound' | 'outbound' | null, occurredAt: r.occurred_at, body: r.body,
    })),
  }
}
