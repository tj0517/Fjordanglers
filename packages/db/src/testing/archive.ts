/**
 * Throw-away guides and clients, and what the archive holds about them, for the import tests (FA-A.13).
 * Local stack only: the test setup aborts the run on any other database.
 */
import { openUpload } from '../archive/store'
import { createServiceClient } from '../server'
import { sendFile } from './archive-storage'
import { localPsql } from './guide-facts'

export function sql(query: string): string {
  const r = localPsql(query)
  if (!r.ok) throw new Error(r.err)
  return r.out
}

export async function uploadForTest(fileName: string, packed: Blob, actorId: string) {
  const place = await openUpload(fileName, actorId)
  await sendFile(place, packed)
  return { importId: place.importId, path: place.path }
}

export function createArchiveFixtures() {
  const db = createServiceClient()
  const guides: string[] = []
  const inquiries: string[] = []
  const imports: string[] = []
  const copied: string[] = []
  const list = (ids: string[]) => ids.map(id => `'${id}'`).join(',') || 'null'

  return {
    imports,
    async guide(name: string, extra: { phone?: string; instagram?: string } = {}) {
      const { data, error } = await db.from('guides')
        .insert({ full_name: name, country: 'Norway', languages: [], fish_expertise: [], instagram_url: extra.instagram }).select('id').single()
      if (error != null) throw new Error(error.message)
      guides.push(data.id)
      if (extra.phone != null) {
        const { error: failed } = await db.from('guide_contacts').insert({ guide_id: data.id, phone_e164: extra.phone })
        if (failed != null) throw new Error(failed.message)
      }
      return data.id
    },
    async client(name: string, email: string, extra: { phone?: string; at?: string } = {}) {
      const { data, error } = await db.from('inquiries')
        .insert({ angler_name: name, angler_email: email, angler_phone: extra.phone, created_at: extra.at }).select('id').single()
      if (error != null) throw new Error(error.message)
      inquiries.push(data.id)
      return data.id
    },
    async liveMail(inquiryId: string, mail: { direction: 'inbound' | 'outbound'; body: string; subject?: string; threadKey?: string; at: string; draft?: boolean }) {
      const { data, error } = await db.from('messages').insert({
        inquiry_id: inquiryId, channel: 'email', counterpart: 'angler', direction: mail.direction, body: mail.body, subject: mail.subject,
        thread_key: mail.threadKey, occurred_at: mail.at, status: mail.draft ? 'draft' : mail.direction === 'inbound' ? 'received' : 'sent',
      }).select('id').single()
      if (error != null) throw new Error(error.message)
      return data.id
    },
    /**
     * Copies the live e-mails of one address to the archive, the way the migration did it. The copy takes
     * every e-mail in the database, also those of tests running next to this one: the conversations it
     * opens for others are removed in the same transaction. The lock keeps other tests from deleting an
     * inquiry between the copy's read of all inquiries and its insert, which would break the foreign key.
     */
    copyMails(address: string) {
      copied.push(address)
      sql(`do $$ begin
        lock table public.inquiries in share mode;
        perform public.archive_copy_inquiry_emails();
        delete from public.archive_conversations where channel = 'email' and created_at = now() and match_key <> '${address}';
      end $$`)
    },
    async conversation(id: string) {
      const { data, error } = await db.from('archive_conversations').select('*').eq('id', id).maybeSingle()
      if (error != null) throw new Error(error.message)
      return data
    },
    async conversationsOf(importId: string) {
      const { data, error } = await db.from('archive_import_conversations').select('archive_conversations(*)').eq('import_id', importId)
      if (error != null) throw new Error(error.message)
      return data.map(r => r.archive_conversations).sort((a, b) => a.title.localeCompare(b.title))
    },
    async messagesOf(conversationId: string) {
      const { data, error } = await db.from('archive_messages').select('*').eq('conversation_id', conversationId).order('occurred_at').order('position')
      if (error != null) throw new Error(error.message)
      return data
    },
    remove() {
      sql(`
        delete from public.audit_log where table_name = 'archive_conversations' and record_id in (select conversation_id from public.archive_import_conversations where import_id in (${list(imports)}));
        delete from public.archive_conversations where id in (select conversation_id from public.archive_import_conversations where import_id in (${list(imports)}))
          or guide_id in (${list(guides)}) or inquiry_id in (${list(inquiries)})
          or (channel = 'email' and match_key in (${list(copied)}));
        delete from public.archive_imports where id in (${list(imports)});
        delete from public.inquiries where id in (${list(inquiries)});
        delete from public.guides where id in (${list(guides)});
        delete from public.audit_log where table_name = 'guides' and record_id in (${list(guides)})`)
    },
  }
}
