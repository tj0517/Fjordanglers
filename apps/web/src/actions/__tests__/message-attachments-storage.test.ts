/**
 * A file on a reply, end to end against the local stack's Storage (FA-7.19): the real actions after
 * the real `requireAdmin()`, a browser-equivalent client (anon key + the admin's session) uploading
 * with the signed URL, and the real send with Resend replaced at HTTP.
 *
 * Needs `storage-api`, which CI's stack does not run — without it the file is skipped, and says so.
 * Every refusal is also covered without Storage in packages/core (messages/attachments.test.ts).
 */
import { vi, describe, it, expect, afterAll, beforeAll } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@fa/db/database.types'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!
const storageUp = await fetch(`${URL_}/storage/v1/status`).then(r => r.ok, () => false)

vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: <T,>(fn: T) => fn }))

type Who = 'admin' | 'angler'
let who: Who = 'admin'
const sessions = new Map<Who, SupabaseClient<Database>>()
async function session(): Promise<SupabaseClient<Database>> {
  const existing = sessions.get(who)
  if (existing != null) return existing
  const client = createSupabase<Database>(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email: `${who}@seed.test`, password: `seed-${who}-password-2026` })
  if (error != null) throw new Error(`seed sign-in failed: ${error.message}`)
  sessions.set(who, client)
  return client
}

vi.mock('@fa/db/server', async importOriginal => {
  const original = await importOriginal<typeof import('@fa/db/server')>()
  return { ...original, createClient: session }
})
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) } }))

import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { getAttachmentUrl, removeAttachment, requestAttachmentUpload, sendMessageFromThread } from '@/actions/messages'

const BUCKET = 'message-attachments'
const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< >>\n%%EOF\n')
const realFetch = globalThis.fetch
const posts: { attachments?: { filename: string; content: string; content_type?: string }[]; text: string; headers?: Record<string, string> }[] = []
const created: string[] = []
let ids: string[]
let remove: () => Promise<void>

beforeAll(async () => {
  const made = await createTestInquiries([{}, {}])
  ids = made.ids
  remove = made.remove
  const db = createServiceClient()
  for (const id of ids) await db.from('inquiries').update({ angler_email: `client-${id}@inquiry.test` }).eq('id', id)
  delete process.env.RESEND_DEV_FAKE
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith('https://api.resend.com/')) return realFetch(input, init)
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)))
      return Response.json({ id: `att-${posts.length}-${ids[0].slice(0, 8)}` })
    }
    return Response.json({ message_id: `<att-${ids[0].slice(0, 8)}@eu-west-1.amazonses.com>` })
  }))
})

afterAll(async () => {
  vi.unstubAllGlobals()
  if (created.length > 0) await createServiceClient().storage.from(BUCKET).remove(created)
  await remove?.()
})

async function upload(inquiryId: string, name: string, body: Buffer) {
  who = 'admin'
  const issued = await requestAttachmentUpload(inquiryId, { fileName: name, size: body.length, alreadyAttachedBytes: 0 })
  if (!issued.success) throw new Error(issued.error)
  created.push(issued.path)
  const browser = await session()
  const { error } = await browser.storage.from(BUCKET).uploadToSignedUrl(issued.path, issued.token, new Blob([body as BlobPart], { type: issued.contentType }), { contentType: issued.contentType })
  if (error != null) throw new Error(error.message)
  return issued
}

describe.skipIf(!storageUp)('a file on a reply (needs storage-api)', () => {
  it('RED: an account without a panel role gets no upload URL and no download link', async () => {
    who = 'angler'
    await expect(requestAttachmentUpload(ids[0], { fileName: 'a.pdf', size: 10, alreadyAttachedBytes: 0 })).rejects.toThrow()
    await expect(getAttachmentUrl(ids[0], ids[0], `${ids[0]}/x/a.pdf`)).rejects.toThrow()
    await expect(removeAttachment(ids[0], `${ids[0]}/x/a.pdf`)).rejects.toThrow()
  })

  it('RED: a signed-in admin cannot write to or read from the bucket without the signed URL', async () => {
    who = 'admin'
    const browser = await session()
    const plain = await browser.storage.from(BUCKET).upload(`${ids[0]}/direct.pdf`, new Blob([PDF as BlobPart], { type: 'application/pdf' }), { contentType: 'application/pdf' })
    expect(plain.error).not.toBeNull()
    const issued = await upload(ids[0], 'private.pdf', PDF)
    expect((await browser.storage.from(BUCKET).download(issued.path)).error).not.toBeNull()
    expect((await realFetch(`${URL_}/storage/v1/object/public/${BUCKET}/${issued.path}`)).ok).toBe(false)
  })

  it('upload → send → the mail carries the file, the message keeps it, the link downloads it', async () => {
    const issued = await upload(ids[0], '../Offer Iceland.PDF', PDF)
    expect(issued.name).toBe('Offer Iceland.pdf')

    posts.length = 0
    expect(await sendMessageFromThread(ids[0], { channel: 'email', counterpart: 'angler', subject: 'Your Iceland trip', body: 'The offer is attached.\n\nBest,\nTymon', attachmentPaths: [issued.path] }))
      .toEqual({ success: true })
    expect(posts).toHaveLength(1)
    expect(posts[0].attachments).toEqual([{ filename: 'Offer Iceland.pdf', content: PDF.toString('base64'), content_type: 'application/pdf' }])
    expect(posts[0].text).toContain('Attached: Offer Iceland.pdf')

    const { data: row } = await createServiceClient().from('messages').select('id, media, status').eq('inquiry_id', ids[0]).eq('direction', 'outbound').single()
    expect(row).toMatchObject({ status: 'sent', media: [{ type: 'file', path: issued.path, name: 'Offer Iceland.pdf', mime: 'application/pdf', size: PDF.length }] })

    const link = await getAttachmentUrl(ids[0], row!.id, issued.path)
    if (!link.success) throw new Error(link.error)
    const file = await realFetch(link.url)
    expect(file.ok).toBe(true)
    expect(Buffer.from(await file.arrayBuffer()).equals(PDF)).toBe(true)
    expect(file.headers.get('content-disposition')).toContain('attachment')
    // Not through another inquiry, and not for a path that is not on the message.
    expect(await getAttachmentUrl(ids[1], row!.id, issued.path)).toEqual({ success: false, error: 'This file is not available.' })

    // A second mail keeps the thread headers next to the file.
    const again = await upload(ids[0], 'map.pdf', PDF)
    posts.length = 0
    expect(await sendMessageFromThread(ids[0], { channel: 'email', counterpart: 'angler', body: 'And the map.', attachmentPaths: [again.path] })).toEqual({ success: true })
    expect(posts[0].headers?.['In-Reply-To']).toMatch(/^<att-/)
    expect(posts[0].attachments).toHaveLength(1)

    // A sent file is not removed by "remove from the reply".
    await removeAttachment(ids[0], issued.path)
    expect((await createServiceClient().storage.from(BUCKET).download(issued.path)).error).toBeNull()
  })

  it('refused before any call to Resend: a file of another inquiry, a renamed file, a guide or WhatsApp message', async () => {
    const foreign = await upload(ids[1], 'theirs.pdf', PDF)
    const fake = await upload(ids[0], 'page.pdf', Buffer.from('<html><script>alert(1)</script></html>'))
    posts.length = 0
    const send = (over: object) => sendMessageFromThread(ids[0], { channel: 'email', counterpart: 'angler', body: 'x', ...over })

    expect(await send({ attachmentPaths: [foreign.path] })).toEqual({ success: false, error: 'One of the files does not belong to this inquiry. Remove it and attach it again.' })
    expect(await send({ attachmentPaths: [fake.path] })).toMatchObject({ success: false, error: expect.stringContaining('"page.pdf" is not a real PDF file') })
    expect(await send({ counterpart: 'guide', attachmentPaths: [fake.path] })).toMatchObject({ success: false })
    expect(await send({ channel: 'whatsapp', attachmentPaths: [fake.path] })).toMatchObject({ success: false })
    expect(posts).toHaveLength(0)
    const { count } = await createServiceClient().from('messages').select('id', { count: 'exact', head: true }).eq('inquiry_id', ids[0]).eq('body', 'x')
    expect(count).toBe(0)
  })

  it('a file taken off the reply before sending is removed from the bucket', async () => {
    const issued = await upload(ids[1], 'draft.pdf', PDF)
    expect(await removeAttachment(ids[1], issued.path)).toEqual({ success: true })
    expect((await createServiceClient().storage.from(BUCKET).download(issued.path)).error).not.toBeNull()
  })

  it('the bucket itself refuses a type that is not on the list, even with a signed URL', async () => {
    who = 'admin'
    const issued = await requestAttachmentUpload(ids[1], { fileName: 'photo.png', size: 20, alreadyAttachedBytes: 0 })
    if (!issued.success) throw new Error(issued.error)
    created.push(issued.path)
    const browser = await session()
    const { error } = await browser.storage.from(BUCKET).uploadToSignedUrl(issued.path, issued.token, new Blob(['<svg/>'], { type: 'image/svg+xml' }), { contentType: 'image/svg+xml' })
    expect(error).not.toBeNull()
  })
})
