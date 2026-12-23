/** The import against the real local database and storage (FA-A.13). Invented people and texts only. */
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assignConversation, clearAbandonedUploads, openUpload, skipConversation } from '@fa/db/archive/store'
import { createServiceClient } from '@fa/db/server'
import { createArchiveFixtures, uploadForTest } from '@fa/db/testing/archive'
import { sql } from '@fa/db/testing/guide-facts'
import { storageUp } from '@fa/db/testing/archive-storage'
import { importArchiveFile } from './import'
import { readIndexView } from './indexing'
import { packExport } from './pack'
import { fakeEmbedder, type FakeEmbedder } from './testing-embedder'

vi.mock('@fa/db/archive/store', async (original) => {
  const { storeForTests } = await import('@fa/db/testing/archive-storage')
  return storeForTests(await original<typeof import('@fa/db/archive/store')>())
})

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
/** This file's own model: other files' runs never write what is asserted here (FA-A.14). */
const MODEL = 'fake-import-test'
let fx: ReturnType<typeof createArchiveFixtures>
let embedder: FakeEmbedder
/** Names nobody else in the database has: letters only, so each is one word. */
let word: (stem: string) => string
beforeEach(() => {
  fx = createArchiveFixtures()
  embedder = fakeEmbedder(MODEL)
  const run = Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')
  word = stem => `${stem}${run}`
})
afterEach(() => { fx.remove(); vi.restoreAllMocks() })

async function send(name: string, content: string | Record<string, string>) {
  const bytes = typeof content === 'string' ? strToU8(content) : zipSync(Object.fromEntries(Object.entries(content).map(([k, v]) => [k, strToU8(v)])))
  const { importId, path } = await uploadForTest(name, await packExport(new File([new Uint8Array(bytes)], name)), STAFF)
  fx.imports.push(importId)
  const result = await importArchiveFile({ importId, actorId: STAFF }, { embedder })
  return { importId, path, result }
}
async function sent(name: string, content: string | Record<string, string>) {
  const { importId, result } = await send(name, content)
  if (!result.ok) throw new Error(result.code)
  return { importId, ...result, saved: await fx.conversationsOf(importId) }
}
const wa = (lines: [string, string, string][]) => lines.map(([time, who, text]) => `13.09.2026, ${time} - ${who}: ${text}`).join('\n')
/** Nothing to list where the stack has no Storage. */
const storedFiles = async () => (!storageUp ? [] : (await createServiceClient().storage.from('archive-uploads').list()).data?.map(f => f.name) ?? [])

describe('deduplication', () => {
  it('RED: the second import adds 0 rows; two identical messages of a minute stay two; a longer export adds only the new ones', async () => {
    const torvald = word('Torvald')
    const file = `WhatsApp Chat with ${torvald}.txt`
    const start: [string, string, string][] = [['10:00', torvald, 'hello'], ['10:01', 'Me', 'ok'], ['10:01', 'Me', 'ok']]
    const first = await sent(file, wa(start))
    const before = await fx.messagesOf(first.saved[0].id)
    expect([first.messages, first.newMessages, before.length]).toEqual([3, 3, 3])

    const again = await sent(file, wa(start))
    expect([again.messages, again.newMessages, again.saved[0].id]).toEqual([3, 0, first.saved[0].id])
    expect(await fx.messagesOf(first.saved[0].id)).toEqual(before)

    const longer = await sent(file, wa([...start, ['10:01', 'Me', 'ok'], ['10:05', torvald, 'new']]))
    expect([longer.messages, longer.newMessages]).toEqual([5, 2])
    expect((await fx.messagesOf(first.saved[0].id)).map(m => m.body)).toEqual(['hello', 'ok', 'ok', 'ok', 'new'])
  })

  it('the same chat from an iPhone with seconds and from an Android without them is one conversation', async () => {
    const torvald = word('Torvald')
    const android = await sent(`WhatsApp Chat with ${torvald}.txt`, wa([['10:00', torvald, 'hello'], ['10:01', torvald, '<Media omitted>']]))
    const iphone = await sent(`WhatsApp Chat - ${torvald}.zip`, { '_chat.txt': `[13.09.2026, 10:00:41] ${torvald}: hello\n[13.09.2026, 10:01:59] ${torvald}: \u200e<attached: 1-PHOTO-1.jpg>\n[13.09.2026, 10:07:00] ${torvald}: bye` })
    expect([iphone.newMessages, iphone.saved[0].id]).toEqual([1, android.saved[0].id])
  })

  it('two people saved under the same name are two conversations', async () => {
    const torvald = word('Torvald')
    const one = await sent(`WhatsApp Chat with ${torvald}.txt`, wa([['10:00', torvald, 'hello from one']]))
    const two = await sent(`WhatsApp Chat with ${torvald}.txt`, wa([['11:00', torvald, 'hello from two']]))
    expect(two.saved[0].id).not.toBe(one.saved[0].id)
  })

  it('a conversation longer than one batch goes in whole', async () => {
    const torvald = word('Torvald')
    const text = wa(Array.from({ length: 4500 }, (_, i): [string, string, string] => ['10:00', torvald, `message ${i}`]))
    const first = await sent(`WhatsApp Chat with ${torvald}.txt`, text)
    expect([first.newMessages, first.saved[0].message_count]).toEqual([4500, 4500])
    expect((await sent(`WhatsApp Chat with ${torvald}.txt`, text)).newMessages).toBe(0)
  })

  it('counts the new messages of many conversations saved side by side', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `${word('many')}${String.fromCharCode(97 + i)}`)
    const thread = (name: string) => JSON.stringify({ participants: [{ name }, { name: 'FA' }], title: name, messages: [{ sender_name: name, timestamp_ms: 1788775200000, content: `hi ${name}` }] })
    const r = await sent('facebook.zip', Object.fromEntries(names.map(n => [`messages/inbox/${n}_1/message_1.json`, thread(n)])))
    expect([r.conversations, r.messages, r.newMessages]).toEqual([12, 12, 12])
    expect(sql(`select new_messages from archive_imports where id = '${r.importId}'`)).toBe('12')
  })

  it('a changed profile is a new version of the same document', async () => {
    const name = word('Profil')
    const one = await sent(`${name}.md`, '# One\ntext')
    expect((await sent(`${name}.md`, '# One\ntext')).saved[0].id).toBe(one.saved[0].id)
    await sent(`${name}.md`, '# One\nnew text')
    expect(sql(`select count(*) from archive_documents where conversation_id = '${one.saved[0].id}'`)).toBe('2')
  })
})

describe('e-mails that are already in `messages`', () => {
  const mail = (id: string | null, date: string, from: string, to: string, body: string) =>
    `From x@y Mon Sep 07 08:15:00 2026\n${id == null ? '' : `Message-ID: ${id}\n`}Date: ${date}\nFrom: ${from}\nTo: ${to}\nSubject: Trip\n\n${body}\n\n`

  it('RED: a copied e-mail and the same one in a mailbox export are one row, with and without a Message-ID', async () => {
    const address = `${word('ana')}@example.com`
    const first = await fx.client(word('Ana'), address, { at: '2026-01-01' })
    const second = await fx.client(word('Anna'), ` ${address.toUpperCase()} `, { at: '2026-02-01' })
    const long = 'Dzień dobry, szukamy wyprawy na łososia dla dwóch osób w maju.'
    await fx.liveMail(first, { direction: 'inbound', subject: 'Trip', body: `**Trip**\n\n${long}\n\nOn Sun, FA wrote:\n> Hi`, at: '2026-09-07T08:16:10Z' })
    await fx.liveMail(second, { direction: 'outbound', subject: 'Trip', body: 'With id', threadKey: `<${word('id')}@mail.fjordanglers.com>`, at: '2026-09-07T09:00:00Z' })
    await fx.liveMail(second, { direction: 'outbound', subject: 'Trip', body: 'Short, no id', at: '2026-09-07T10:00:00Z' })
    await fx.liveMail(second, { direction: 'outbound', subject: 'Trip', body: 'A draft', at: '2026-09-07T10:30:00Z', draft: true })
    const live = () => sql(`select count(*) || ':' || md5(string_agg(m::text, '|' order by id)) from messages m where inquiry_id in ('${first}','${second}')`)
    const before = live()

    fx.copyMails(address)
    const copied = sql(`select id || ' ' || message_count || ' ' || inquiry_id from archive_conversations where channel = 'email' and match_key = '${address}'`).split(' ')
    expect(copied.slice(1)).toEqual(['3', first])
    fx.copyMails(address)
    expect(await fx.messagesOf(copied[0])).toHaveLength(3)
    expect(live()).toBe(before)

    const us = 'FA <hello@fjordanglers.com>'
    const box = mail(`<${word('in')}@example.com>`, 'Mon, 7 Sep 2026 10:15:00 +0200', address, us, `${long}\n\nOn Sun, 6 Sep 2026, FA wrote:\n> Hi`)
      + mail(`<${word('id')}@mail.fjordanglers.com>`, 'Mon, 7 Sep 2026 09:00:00 +0000', us, address, 'With id')
      + mail(null, 'Mon, 7 Sep 2026 10:00:03 +0000', us, address, 'Short,  no id')
      + mail(`<${word('new')}@example.com>`, 'Tue, 8 Sep 2026 10:00:00 +0000', address, us, 'A new one')
    const import1 = await sent('All mail.mbox', box)
    expect([import1.messages, import1.newMessages, import1.saved.map(c => c.id)]).toEqual([4, 1, [copied[0]]])
    expect((await fx.messagesOf(copied[0])).map(m => [m.body.slice(0, 8), m.external_id != null])).toEqual([
      ['**Trip**', true], ['With id', true], ['Short, n', false], ['A new on', true],
    ])
    expect((await sent('All mail.mbox', box)).newMessages).toBe(0)
  })

  it('the same text to two clients stays two e-mails', async () => {
    const [a, b] = [`${word('a')}@example.com`, `${word('b')}@example.com`]
    const text = 'Thank you for your message, we will come back to you within one day.'
    const inquiry = await fx.client(word('Aaa'), a)
    await fx.liveMail(inquiry, { direction: 'outbound', body: text, at: '2026-09-07T10:00:00Z' })
    fx.copyMails(a)
    const box = mail(`<${word('m')}@example.com>`, 'Mon, 7 Sep 2026 10:00:00 +0000', 'hello@fjordanglers.com', b, text)
    expect((await sent('box.mbox', box)).newMessages).toBe(1)
  })
})

describe('matching', () => {
  const one = async (file: string, text: string) => (await sent(file, text)).saved[0]

  it('a number from guide_contacts reaches the right guide, before any name', async () => {
    const digits = `+6421${String(Math.floor(Math.random() * 1e7)).padStart(7, '1')}`
    const guide = await fx.guide(`${word('Torvald')} Quillfeather`, { phone: digits })
    await fx.guide(word('Other'))
    const spaced = digits.replace(/^(\+64)(21)(\d{3})/, '$1 $2 $3 ')
    const chat = await one(`WhatsApp Chat with ${spaced}.txt`, wa([['10:00', spaced, 'hi']]))
    expect([chat.person_kind, chat.guide_id, chat.matched_by]).toEqual(['guide', guide, 'phone'])
  })

  it('a first name that fits one person attaches; one that fits a guide and a client waits', async () => {
    const [torvald, sam] = [word('Torvald'), word('Sam')]
    const guide = await fx.guide(`${torvald} Quillfeather`)
    await fx.guide(`${sam} Guide`)
    const client = await fx.client(`${word('Eve')} Nowak`, `${word('eve')}@example.com`)
    await fx.client(`${sam} Client`, `${word('sam')}@example.com`)
    const alone = await one(`WhatsApp Chat with ${torvald}.txt`, wa([['10:00', torvald, 'hi']]))
    expect([alone.guide_id, alone.matched_by, alone.assigned_by]).toEqual([guide, 'name', null])
    expect((await one(`WhatsApp Chat with ${word('Eve')}.txt`, wa([['10:00', word('Eve'), 'hi eve']]))).inquiry_id).toBe(client)
    expect((await one(`WhatsApp Chat with ${sam}.txt`, wa([['10:00', sam, 'hi']]))).person_kind).toBe('unknown')
  })

  it('a client with two inquiries is one person', async () => {
    const [name, email] = [word('Ola'), `${word('ola')}@example.com`]
    const oldest = await fx.client(name, email, { at: '2026-01-01' })
    await fx.client(name, email, { at: '2026-02-01' })
    expect((await one(`WhatsApp Chat with ${name}.txt`, wa([['10:00', name, 'hi']]))).inquiry_id).toBe(oldest)
  })

  it('the Instagram account of a guide, whatever the display name says', async () => {
    const account = word('river')
    const guide = await fx.guide(word('Nobody'), { instagram: `https://www.instagram.com/${account}/` })
    const thread = JSON.stringify({ participants: [{ name: 'Fishing NZ' }, { name: 'FA' }], title: 'Fishing NZ', messages: [{ sender_name: 'Fishing NZ', timestamp_ms: 1788775200000, content: 'hi' }] })
    const { saved: [chat] } = await sent('instagram.zip', { [`messages/inbox/${account}_178/message_1.json`]: thread })
    expect([chat.guide_id, chat.matched_by]).toEqual([guide, 'instagram'])
  })

  it('a group waits, also when its name fits a person', async () => {
    const torvald = word('Torvald')
    await fx.guide(`${torvald} Quillfeather`)
    const chat = await one(`WhatsApp Chat with ${torvald}.txt`, `${wa([['10:00', 'A', 'x'], ['10:01', 'B', 'y'], ['10:02', 'C', 'z']])}`)
    expect([chat.is_group, chat.person_kind]).toEqual([true, 'unknown'])
  })

  it('a manual assignment survives a reimport, over the match the panel would make', async () => {
    const torvald = word('Torvald')
    await fx.guide(`${torvald} Quillfeather`)
    const chosen = await fx.guide(word('Chosen'))
    const file = `WhatsApp Chat with ${torvald}.txt`
    const chat = await one(file, wa([['10:00', torvald, 'hi']]))
    await assignConversation(chat.id, { kind: 'guide', id: chosen }, STAFF)
    const after = await one(file, wa([['10:00', torvald, 'hi'], ['10:09', torvald, 'more']]))
    expect([after.id, after.guide_id, after.matched_by, after.assigned_by, after.message_count]).toEqual([chat.id, chosen, 'manual', STAFF, 2])
  })
})

describe('skipping', () => {
  it('RED: no row and no file holds the content afterwards; uploading again brings it back', async () => {
    const [torvald, secret] = [word('Torvald'), word('secret')]
    const file = `WhatsApp Chat with ${word('export')}.txt`
    const text = wa([['10:00', torvald, secret], ['10:01', 'Me', 'ok']])
    const { path, importId } = await send(file, text)
    const [chat] = await fx.conversationsOf(importId)
    // `ownModel`: of the vector store, only this file's chunks. Another file's import or index run indexes
    // every conversation still pending for its own model, this one included, at any moment (CI, 2026-12-21).
    const holding = ({ ownModel }: { ownModel: boolean }) => {
      const tables = sql(`select string_agg(table_name, ',') from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> 'spatial_ref_sys'`).split(',')
      const only = (t: string) => ownModel && t === 'archive_chunks' ? ` and x.model = '${MODEL}'` : ''
      return sql(tables.map(t => `select '${t}' from public.${t} x where (x::text ilike '%${secret}%' or x::text ilike '%${torvald}%')${only(t)}`).join(' union all ')).split('\n').filter(Boolean).sort()
    }
    // The chunks of the vector store hold the text too (FA-A.14), and go with the conversation.
    expect(holding({ ownModel: true })).toEqual(['archive_chunks', 'archive_conversations', 'archive_messages'])
    expect(await skipConversation(chat.id, STAFF)).toBe(2)
    // Afterwards nothing at all, whatever model indexed it.
    expect(holding({ ownModel: false })).toEqual([])
    expect(await storedFiles()).not.toContain(path)
    expect(sql(`select operation, new_data, changed_by from audit_log where record_id = '${chat.id}'`)).toBe(`SKIP|{"channel": "whatsapp", "messages": 2}|${STAFF}`)
    sql(`delete from audit_log where record_id = '${chat.id}'`)

    expect((await sent(file, text)).newMessages).toBe(2)
  })
})

describe('indexing after an import (FA-A.14)', () => {
  const chunks = (conversationId: string) => Number(sql(`select count(*) from public.archive_chunks where conversation_id = '${conversationId}' and model = '${MODEL}'`))

  it('the new messages are indexed at the end of the import, with no click', async () => {
    const torvald = word('Torvald')
    const guide = await fx.guide(torvald)
    const first = await sent(`WhatsApp Chat with ${torvald}.txt`, wa([['10:00', torvald, 'Price for two: 1100 NZD']]))
    expect([first.saved[0].guide_id, chunks(first.saved[0].id), embedder.calls]).toEqual([guide, 1, 1])
    expect(await readIndexView(MODEL, guide)).toMatchObject({ indexed: 1, total: 1 })
  })

  it('RED: the provider is down: the import succeeds, the failure is stored, the counter stays below; the next import catches up and clears it', async () => {
    const torvald = word('Torvald')
    const guide = await fx.guide(torvald)
    const file = `WhatsApp Chat with ${torvald}.txt`
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    embedder.failWith = 'Voyage refused the API key (401)'
    const down = await sent(file, wa([['10:00', torvald, 'secret words of the chat']]))
    expect([down.ok, down.newMessages, chunks(down.saved[0].id)]).toEqual([true, 1, 0])
    const failed = await readIndexView(MODEL, guide)
    expect(failed).toMatchObject({ indexed: 0, total: 1, lastError: 'Voyage refused the API key (401)' })
    expect(failed.failedAt).not.toBeNull()
    expect(JSON.stringify([failed, log.mock.calls])).not.toContain('secret words')

    embedder.failWith = null
    await sent(file, wa([['10:00', torvald, 'secret words of the chat'], ['10:05', 'Me', 'ok']]))
    expect(await readIndexView(MODEL, guide)).toMatchObject({ indexed: 1, total: 1, lastError: null, failedAt: null })
    expect(chunks(down.saved[0].id)).toBe(1)
  })
})

describe('what goes wrong', () => {
  it('RED: an unknown format saves nothing: no import, no file', async () => {
    const { importId, path } = await uploadForTest('x.zip', new Blob([new Uint8Array(zipSync({ 'notes.txt': strToU8('just notes') }))], { type: 'application/zip' }), STAFF)
    expect(await importArchiveFile({ importId, actorId: STAFF }, { embedder })).toEqual({ ok: false, code: 'unknown_format' })
    expect(sql(`select count(*) from archive_imports where id = '${importId}'`)).toBe('0')
    expect(await storedFiles()).not.toContain(path)
  })

  it('RED: when one conversation fails, the rest goes in and the report names the one that did not', async () => {
    const [good, bad] = [word('Good'), word('Bad')]
    const fn = `fa_a13_fails_${word('x')}`
    sql(`create function public.${fn}() returns trigger language plpgsql as $$ begin raise exception 'down (test)'; end $$;
      create trigger ${fn} before insert on public.archive_conversations for each row when (new.title = '${bad}') execute function public.${fn}()`)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const thread = (name: string) => JSON.stringify({ participants: [{ name }, { name: 'FA' }], title: name, messages: [{ sender_name: name, timestamp_ms: 1788775200000, content: `hi ${name}` }] })
      const r = await sent('facebook.zip', { [`messages/inbox/${good}_1/message_1.json`]: thread(good), [`messages/inbox/${bad}_2/message_1.json`]: thread(bad) })
      expect([r.failures, r.newMessages, r.saved.map(c => c.title)]).toEqual([[bad], 1, [good]])
      expect(sql(`select status from archive_imports where id = '${r.importId}'`)).toBe('partial')
      expect(JSON.stringify(log.mock.calls)).not.toContain(bad)
    } finally {
      sql(`drop function public.${fn}() cascade`)
    }
  })

  it('a file is processed once, and only by the person who uploaded it', async () => {
    const packed = await packExport(new File([strToU8(wa([['10:00', word('Abc'), 'x']]))], 'x.txt'))
    const { importId } = await uploadForTest('x.txt', packed, STAFF)
    fx.imports.push(importId)
    expect(await importArchiveFile({ importId, actorId: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }, { embedder })).toEqual({ ok: false, code: 'gone' })
    expect((await importArchiveFile({ importId, actorId: STAFF }, { embedder })).ok).toBe(true)
    expect(await importArchiveFile({ importId, actorId: STAFF }, { embedder })).toEqual({ ok: false, code: 'gone' })
  })

  it.skipIf(!storageUp)('an upload nobody processed is cleared away', async () => {
    const { importId, path } = await uploadForTest('x.zip', new Blob(['PK'], { type: 'application/zip' }), STAFF)
    sql(`update archive_imports set created_at = now() - interval '20 minutes' where id = '${importId}'; update storage.objects set created_at = now() - interval '20 minutes' where name = '${path}'`)
    await clearAbandonedUploads()
    expect(await storedFiles()).not.toContain(path)
    expect(sql(`select count(*) from archive_imports where id = '${importId}'`)).toBe('0')
  })

  it.skipIf(!storageUp)('RED: the bucket refuses another type and a file over 50 MiB', async () => {
    const put = async (body: Blob, type: string) => {
      const { importId, path, token } = await openUpload('x.zip', STAFF)
      fx.imports.push(importId)
      return (await createServiceClient().storage.from('archive-uploads').uploadToSignedUrl(path, token, body, { contentType: type })).error?.message
    }
    expect(await put(new Blob(['<html>'], { type: 'text/html' }), 'text/html')).toMatch(/mime type/i)
    expect(await put(new Blob([new Uint8Array(50 * 1024 * 1024 + 1)], { type: 'application/zip' }), 'application/zip')).toMatch(/exceeded|too large/i)
  })
})
