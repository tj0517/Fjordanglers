/**
 * What the Import page shows (FA-A.13). SERVER-ONLY and guarded by the caller: staffPage() first.
 */
import { z } from 'zod'
import { createServiceClient } from '../server'
import { copiedFromInquiries } from './store'

export interface ArchivedPerson { kind: 'guide' | 'client'; id: string; name: string }

export interface ArchivedConversation {
  id: string
  title: string
  isGroup: boolean
  messages: number
  /** Null = waits on the list. */
  person: ArchivedPerson | null
  /** How the person was found; "manual" = somebody chose them. */
  matchedBy: string | null
  /** False = holds e-mails copied from inquiries. */
  canSkip: boolean
}

export interface ImportItem {
  id: string
  fileName: string
  channel: string | null
  status: string
  at: string
  conversations: number
  messages: number
  newMessages: number
  failures: string[]
  /** Conversations of the file that are still in the archive: a skipped one is not. */
  present: number
  unassigned: number
  /** The conversation, when the file holds exactly one. */
  only: { id: string; person: ArchivedPerson | null } | null
}

export interface UnassignedConversation {
  id: string
  channel: string
  title: string
  isGroup: boolean
  participants: string[]
  messages: number
  firstAt: string | null
  lastAt: string | null
  canSkip: boolean
  latest: { author: string; at: string; body: string; media: string[] }[]
}

const IMPORTS_SHOWN = 100
export const UNASSIGNED_PAGE = 20
export const CONVERSATIONS_PAGE = 50

const LatestSchema = z.array(z.object({ author: z.string(), at: z.string(), body: z.string(), media: z.array(z.string()) }))

const fail = (error: { code?: string; message: string }) => new Error(`archive: ${error.code ?? ''} ${error.message}`)

async function namesOf(guideIds: string[], inquiryIds: string[]): Promise<(guideId: string | null, inquiryId: string | null) => ArchivedPerson | null> {
  const db = createServiceClient()
  const [guides, inquiries] = await Promise.all([
    db.from('guides').select('id, full_name').in('id', [...new Set(guideIds)]),
    db.from('inquiries').select('id, angler_name').in('id', [...new Set(inquiryIds)]),
  ])
  if (guides.error != null) throw fail(guides.error)
  if (inquiries.error != null) throw fail(inquiries.error)
  return (guideId, inquiryId) => {
    if (guideId != null) return { kind: 'guide', id: guideId, name: guides.data.find(g => g.id === guideId)?.full_name ?? '' }
    if (inquiryId != null) return { kind: 'client', id: inquiryId, name: inquiries.data.find(i => i.id === inquiryId)?.angler_name ?? '' }
    return null
  }
}

const given = (ids: (string | null)[]) => ids.filter(id => id != null)

export async function listImports(): Promise<ImportItem[]> {
  const { data, error } = await createServiceClient().rpc('archive_import_list', { p_limit: IMPORTS_SHOWN })
  if (error != null) throw fail(error)
  const person = await namesOf(given(data.map(i => i.only_guide_id)), given(data.map(i => i.only_inquiry_id)))
  return data.map(i => ({
    id: i.id, fileName: i.file_name, channel: i.channel, status: i.status, at: i.created_at,
    conversations: i.conversations, messages: i.messages, newMessages: i.new_messages, failures: i.failures,
    present: i.present, unassigned: i.unassigned,
    only: i.conversations === 1 && i.only_conversation_id != null
      ? { id: i.only_conversation_id, person: person(i.only_guide_id, i.only_inquiry_id) } : null,
  }))
}

/** The conversations of one import, by name; `total` counts all of them. */
export async function listImportConversations(importId: string, page: number): Promise<{ rows: ArchivedConversation[]; total: number }> {
  const from = page * CONVERSATIONS_PAGE
  const { data, error, count } = await createServiceClient().from('archive_conversations')
    .select('id, title, is_group, message_count, guide_id, inquiry_id, matched_by, archive_import_conversations!inner(import_id)', { count: 'exact' })
    .eq('archive_import_conversations.import_id', importId)
    .order('title').order('id').range(from, from + CONVERSATIONS_PAGE - 1)
  // PGRST103: a page past the end, after conversations were skipped.
  if (error != null && error.code !== 'PGRST103') throw fail(error)
  const rows = data ?? []
  const [person, copied] = await Promise.all([
    namesOf(given(rows.map(c => c.guide_id)), given(rows.map(c => c.inquiry_id))), copiedFromInquiries(rows.map(c => c.id)),
  ])
  return {
    total: count ?? 0,
    rows: rows.map(c => ({
      id: c.id, title: c.title, isGroup: c.is_group, messages: c.message_count, person: person(c.guide_id, c.inquiry_id), matchedBy: c.matched_by,
      canSkip: !copied.has(c.id),
    })),
  }
}

export async function listUnassigned(page: number): Promise<{ rows: UnassignedConversation[]; total: number }> {
  const read = async (at: number) => {
    const { data, error } = await createServiceClient().rpc('archive_unassigned', { p_limit: UNASSIGNED_PAGE, p_offset: at * UNASSIGNED_PAGE })
    if (error != null) throw fail(error)
    return data
  }
  let data = await read(page)
  // The last conversation of the last page was just assigned.
  if (data.length === 0 && page > 0) data = await read(0)
  const copied = await copiedFromInquiries(data.map(c => c.id))
  return {
    total: data[0]?.total ?? 0,
    rows: data.map(c => ({
      id: c.id, channel: c.channel, title: c.title, isGroup: c.is_group, participants: c.participants, messages: c.message_count,
      firstAt: c.first_at, lastAt: c.last_at, canSkip: !copied.has(c.id), latest: LatestSchema.parse(c.latest),
    })),
  }
}
