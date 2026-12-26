/**
 * The conversation archive in the database and in storage (FA-A.13).
 *
 * SERVER-ONLY and guarded by the caller: requireStaff() first, then these functions with that person's
 * id. The tables and the bucket are closed to every browser role.
 */
import { COUNTED, PAGE, readAll } from '../read-all'
import { createServiceClient } from '../server'
import type { Json } from '../database.types'

const ARCHIVE_BUCKET = 'archive-uploads'
/** After this long an upload that nobody processed, or an import that never finished, is given up. */
const ABANDONED_MS = 15 * 60_000

export class ArchiveError extends Error {
  constructor(readonly code: 'not_found' | 'failed' | 'copied', message: string) {
    super(message)
    this.name = 'ArchiveError'
  }
}

const archiveError = (error: { code?: string; message: string }) =>
  // P0002: raised by our functions; 23503: the chosen guide or inquiry is gone.
  new ArchiveError(error.code === 'P0002' || error.code === '23503' ? 'not_found' : 'failed', `${error.code ?? ''} ${error.message}`.trim())

// ─── Upload ─────────────────────────────────────────────────────────────────────────────────────

/** A place for one file: its import row and a signed URL that can create exactly that object. */
export async function openUpload(fileName: string, actorId: string): Promise<{ importId: string; path: string; token: string }> {
  await clearAbandonedUploads()
  const db = createServiceClient()
  const importId = crypto.randomUUID()
  const path = `${importId}.zip`
  const { error } = await db.from('archive_imports').insert({ id: importId, file_name: fileName, imported_by: actorId, storage_path: path })
  if (error != null) throw archiveError(error)
  const signed = await db.storage.from(ARCHIVE_BUCKET).createSignedUploadUrl(path, { upsert: false })
  if (signed.error != null) {
    await discardImport(importId)
    throw archiveError(signed.error)
  }
  return { importId, path, token: signed.data.token }
}

/** Only the person who uploaded the file processes it, and only once. */
export async function claimUpload(importId: string, actorId: string): Promise<{ path: string; fileName: string } | null> {
  const { data, error } = await createServiceClient().from('archive_imports')
    .update({ status: 'processing' }).eq('id', importId).eq('imported_by', actorId).eq('status', 'uploading')
    .select('storage_path, file_name').maybeSingle()
  if (error != null) throw archiveError(error)
  return data?.storage_path == null ? null : { path: data.storage_path, fileName: data.file_name }
}

async function removeUploads(paths: string[]): Promise<void> {
  const { error } = await createServiceClient().storage.from(ARCHIVE_BUCKET).remove(paths)
  if (error != null) throw archiveError(error)
}

/** Reads the file and deletes it from storage at once. Null = it never arrived. */
export async function takeUpload(importId: string, path: string): Promise<Uint8Array | null> {
  const db = createServiceClient()
  const { data, error } = await db.storage.from(ARCHIVE_BUCKET).download(path)
  const bytes = error != null ? null : new Uint8Array(await data.arrayBuffer())
  await removeUploads([path])
  const { error: failed } = await db.from('archive_imports').update({ storage_path: null }).eq('id', importId)
  if (failed != null) throw archiveError(failed)
  return bytes
}

/** An upload that came to nothing leaves no row and no file. */
export async function discardImport(importId: string): Promise<void> {
  const { data, error } = await createServiceClient().from('archive_imports').delete().eq('id', importId).select('storage_path')
  if (error != null) throw archiveError(error)
  const path = data[0]?.storage_path
  if (path != null) await removeUploads([path])
}

/** The browser gave up before processing; an import that has started is not touched. */
export async function abandonUpload(importId: string, actorId: string): Promise<void> {
  if (await claimUpload(importId, actorId) != null) await discardImport(importId)
}

/** Files left by a closed browser tab or a server that stopped half way; an import that stopped shows as failed. */
export async function clearAbandonedUploads(now = new Date()): Promise<void> {
  const db = createServiceClient()
  const before = new Date(now.getTime() - ABANDONED_MS).toISOString()
  const { data, error } = await db.storage.from(ARCHIVE_BUCKET).list('', { limit: 1000 })
  if (error != null) throw archiveError(error)
  const old = data.filter(o => o.created_at == null || new Date(o.created_at).toISOString() < before).map(o => o.name)
  if (old.length > 0) await removeUploads(old)
  const gone = await db.from('archive_imports').delete().eq('status', 'uploading').lt('created_at', before)
  if (gone.error != null) throw archiveError(gone.error)
  const stopped = await db.from('archive_imports').update({ status: 'failed', storage_path: null, finished_at: now.toISOString() })
    .eq('status', 'processing').lt('created_at', before)
  if (stopped.error != null) throw archiveError(stopped.error)
}

// ─── Import ─────────────────────────────────────────────────────────────────────────────────────

export interface ArchiveMessageInput {
  author: string
  direction: string | null
  occurred_at: string
  position: number
  subject: string | null
  body: string
  media: string[]
  external_id: string | null
  dedup_key: string
}

export async function saveConversation(input: {
  importId: string
  conversationId: string | null
  channel: string
  matchKey: string
  title: string
  isGroup: boolean
  participants: string[]
  guideId: string | null
  inquiryId: string | null
  matchedBy: string | null
  inFile: number
  messages: ArchiveMessageInput[]
  document: { body: string; content_hash: string } | null
  known: { id: string; external_id: string }[]
}): Promise<{ conversationId: string | null; added: number }> {
  const { data, error } = await createServiceClient().rpc('archive_save_conversation', {
    p_import_id:       input.importId,
    // The generated types do not know that these arguments may be NULL; left out, the function would not be found.
    ...nullable({
      p_conversation_id: input.conversationId, p_guide_id: input.guideId, p_inquiry_id: input.inquiryId,
      p_matched_by: input.matchedBy,
    }),
    p_channel:         input.channel,
    p_match_key:       input.matchKey,
    p_title:           input.title,
    p_is_group:        input.isGroup,
    p_participants:    input.participants,
    p_in_file:         input.inFile,
    p_messages:        input.messages as unknown as Json,
    p_document:        input.document,
    p_known:           input.known,
  }).single()
  if (error != null) throw archiveError(error)
  return { conversationId: data.conversation_id, added: data.added }
}

const nullable = <K extends string>(args: Record<K, string | null>) => args as Record<K, string>

/** Conversations of the channel that hold some of these messages, most shared first. */
export async function sharedConversations(channel: string, dedupKeys: string[]): Promise<{ id: string; title: string; shared: number }[]> {
  const { data, error } = await createServiceClient().rpc('archive_shared_conversations', { p_channel: channel, p_dedup_keys: dedupKeys })
  if (error != null) throw archiveError(error)
  return data.map(row => ({ id: row.conversation_id, title: row.title, shared: row.shared }))
}

/** Archived e-mails without a Message-ID, with the address of their conversation. */
export async function emailsWithoutId() {
  const db = createServiceClient()
  const rows = await readAll(after => db.from('archive_messages')
    .select('id, direction, occurred_at, subject, body, archive_conversations!inner(match_key, channel)', COUNTED)
    .eq('archive_conversations.channel', 'email').is('external_id', null).gt('id', after).order('id').limit(PAGE), archiveError)
  return rows.map(r => ({
    id: r.id, address: r.archive_conversations.match_key, direction: r.direction, at: new Date(r.occurred_at), subject: r.subject, body: r.body,
  }))
}

export async function finishImport(importId: string, result: {
  channel: string; status: 'done' | 'partial' | 'failed'; conversations: number; messages: number; newMessages: number; failures: string[]
}): Promise<void> {
  const { error } = await createServiceClient().from('archive_imports').update({
    channel: result.channel, status: result.status, conversations: result.conversations, messages: result.messages,
    new_messages: result.newMessages, failures: result.failures, finished_at: new Date().toISOString(),
  }).eq('id', importId)
  if (error != null) throw archiveError(error)
}

// ─── People ─────────────────────────────────────────────────────────────────────────────────────

/** Everything a conversation can be recognised by. Inquiries oldest first. */
export async function readPeople() {
  const db = createServiceClient()
  const [guides, contacts, details, inquiries] = await Promise.all([
    readAll(after => db.from('guides').select('id, full_name, user_id, invite_email, instagram_url', COUNTED).gt('id', after).order('id').limit(PAGE), archiveError),
    db.from('guide_contacts').select('guide_id, phone_e164'),
    db.from('guide_private').select('guide_id, email, invite_email, phone, whatsapp'),
    readAll(after => db.from('inquiries').select('id, angler_name, angler_email, angler_phone, angler_country, created_at', COUNTED).gt('id', after).order('id').limit(PAGE), archiveError),
  ])
  if (contacts.error != null) throw archiveError(contacts.error)
  if (details.error != null) throw archiveError(details.error)
  const accounts = await accountEmails(guides.map(g => g.user_id).filter(id => id != null))
  const given = (values: (string | null | undefined)[]) => values.filter((v): v is string => v != null && v.trim() !== '')

  return {
    guides: guides.map((g) => {
      const own = details.data.find(d => d.guide_id === g.id)
      return {
        id: g.id, name: g.full_name,
        phones: given([contacts.data.find(c => c.guide_id === g.id)?.phone_e164, own?.whatsapp, own?.phone]),
        emails: given([own?.email, own?.invite_email, g.invite_email, g.user_id == null ? null : accounts.get(g.user_id)]),
        instagram: given([g.instagram_url]),
      }
    }),
    inquiries: inquiries
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
      .map(i => ({ id: i.id, name: i.angler_name, email: i.angler_email, phone: i.angler_phone, country: i.angler_country })),
  }
}

async function accountEmails(userIds: string[]): Promise<Map<string, string>> {
  const db = createServiceClient()
  const accounts = await Promise.all(userIds.map(async (id): Promise<[string, string]> => {
    const { data } = await db.auth.admin.getUserById(id)
    return [id, data.user?.email?.toLowerCase() ?? '']
  }))
  return new Map(accounts.filter(([, email]) => email !== ''))
}

/** Names and addresses of the people who use the panel: in an export, they are "we". */
export async function readTeam(): Promise<{ names: string[]; emails: string[] }> {
  const { data, error } = await createServiceClient().from('profiles').select('id, full_name').in('role', ['admin', 'staff'])
  if (error != null) throw archiveError(error)
  return {
    names: data.map(p => p.full_name).filter((n): n is string => n != null && n.trim() !== ''),
    emails: [...(await accountEmails(data.map(p => p.id))).values()],
  }
}

// ─── Decisions ──────────────────────────────────────────────────────────────────────────────────

export async function assignConversation(conversationId: string, person: { kind: 'guide' | 'client'; id: string }, actorId: string): Promise<void> {
  const { error } = await createServiceClient().rpc('archive_assign_conversation', {
    p_conversation_id: conversationId, p_actor: actorId,
    ...nullable({ p_guide_id: person.kind === 'guide' ? person.id : null, p_inquiry_id: person.kind === 'client' ? person.id : null }),
  })
  if (error != null) throw archiveError(error)
}

/**
 * Which of these conversations hold e-mails copied from `messages`. Those are never skipped: no file
 * could bring them back. Only the migration's copy writes such rows, so a conversation does not become
 * one of them between this answer and a skip.
 */
export async function copiedFromInquiries(conversationIds: string[]): Promise<Set<string>> {
  if (conversationIds.length === 0) return new Set()
  const { data, error } = await createServiceClient().from('archive_conversations')
    .select('id, archive_messages!inner(id)')
    .in('id', conversationIds).like('archive_messages.dedup_key', 'src:%')
    .limit(1, { referencedTable: 'archive_messages' })
  if (error != null) throw archiveError(error)
  return new Set(data.map(c => c.id))
}

/** Deletes the conversation with its content; returns how many messages went. */
export async function skipConversation(conversationId: string, actorId: string): Promise<number> {
  if ((await copiedFromInquiries([conversationId])).size > 0) throw new ArchiveError('copied', 'holds e-mails copied from inquiries')
  const { data, error } = await createServiceClient().rpc('archive_skip_conversation', { p_conversation_id: conversationId, p_actor: actorId })
  if (error != null) throw archiveError(error)
  return data
}
