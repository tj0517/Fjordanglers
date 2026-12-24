/**
 * The client's own offer file and the files of a reply (FA-A.35), against the real local Auth and
 * database: who may call the actions, and what a member of the team gets. Everything that moves a real
 * file needs `storage-api`, which CI's stack does not run; those cases skip there. The refusals by
 * content are proven without it in packages/core (offers/client-offer.test.ts).
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { officeFile, pdfFile, plainZip } from '@fa/core/testing/office-files'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { sha256 } from '@fa/db/testing/memory-storage'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import { storageUp } from '@fa/db/testing/archive-storage'
import { seedSessionClient } from '@fa/db/testing/seed-session'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { readClientOffer } from '@fa/core/offers/client-offer'
import { signIn } from '@/actions/auth'
import * as offerActions from '@/actions/client-offer'
import { openMessageFile, prepareReplyFile, removeReplyFile } from '@/actions/reply'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const actions = { ...offerActions, prepareReplyFile, removeReplyFile, openMessageFile }

const db = createServiceClient()
let guide: RoleTestUser
let cleanUp: (() => Promise<void>)[] = []
beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => { await guide.remove() })
beforeEach(() => { jar.clear() })
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
async function make(): Promise<string> {
  const { ids, remove } = await createTestInquiries([{}])
  cleanUp.push(remove)
  return ids[0]
}
const offerOf = async (id: string) => (await readClientOffer(db, id))!
const eventsOf = async (id: string) => (await db.from('inquiry_events').select('type').eq('inquiry_id', id)).data!.map(e => e.type).sort()

/** One valid call of every action; a new offer action without a line here fails the type check. */
const calls: Record<keyof typeof actions, (inquiryId: string) => Promise<unknown>> = {
  setClientOffer:   inquiryId => actions.setClientOffer({ inquiryId, on: true }),
  prepareOfferFile: inquiryId => actions.prepareOfferFile({ inquiryId, name: 'offer.pdf', size: 10 }),
  finishOfferFile:  inquiryId => actions.finishOfferFile({ inquiryId, path: `${inquiryId}/${randomUUID()}/offer.pdf`, expectedFileId: null }),
  removeOfferFile:  inquiryId => actions.removeOfferFile({ inquiryId, fileId: randomUUID() }),
  openOfferFile:    inquiryId => actions.openOfferFile({ inquiryId, fileId: randomUUID() }),
  prepareReplyFile: inquiryId => actions.prepareReplyFile({ inquiryId, name: 'cabin.jpg', size: 10, alreadyAttachedBytes: 0 }),
  removeReplyFile:  inquiryId => actions.removeReplyFile({ inquiryId, path: `${inquiryId}/${randomUUID()}/cabin.jpg` }),
  openMessageFile:  inquiryId => actions.openMessageFile({ inquiryId, messageId: randomUUID(), path: `${inquiryId}/${randomUUID()}/cabin.jpg` }),
}
const NAMES = Object.keys(calls) as (keyof typeof calls)[]

it.each(NAMES)('RED: %s is refused without a session, to a guide and to an angler, and writes nothing', async name => {
  const id = await make()
  await expect(calls[name](id)).rejects.toThrow('Not authenticated')
  for (const outsider of [guide, ANGLER]) {
    jar.clear()
    await signInAs(outsider)
    await expect(calls[name](id)).rejects.toThrow()
  }
  expect(await offerOf(id)).toEqual({ on: false, current: null, previous: [] })
  expect(await eventsOf(id)).toEqual([])
})

describe('a member of the team', () => {
  beforeEach(() => signInAs(STAFF))

  it('turns the marker on and off; the same change twice is stale, with one event for each real one', async () => {
    const id = await make()
    expect(await actions.setClientOffer({ inquiryId: id, on: true })).toEqual({ ok: true })
    expect(await actions.setClientOffer({ inquiryId: id, on: true })).toMatchObject({ ok: false, reason: 'stale' })
    expect(await actions.setClientOffer({ inquiryId: id, on: false })).toEqual({ ok: true })
    expect(await eventsOf(id)).toEqual(['offer.custom_set', 'offer.custom_set'])
  })

  it('RED: a wrong type, a file over 25 MB and a malformed request get no upload', async () => {
    const id = await make()
    expect(await actions.prepareOfferFile({ inquiryId: id, name: 'offer.md', size: 10 })).toMatchObject({ ok: false, message: 'Only PDF or Word (.docx) files.' })
    expect(await actions.prepareOfferFile({ inquiryId: id, name: 'offer.pdf', size: 25 * 1024 * 1024 + 1 })).toMatchObject({ ok: false, message: 'The file can be at most 25 MB.' })
    expect(await actions.prepareReplyFile({ inquiryId: id, name: 'run.exe', size: 10, alreadyAttachedBytes: 0 })).toMatchObject({ ok: false })
    for (const name of NAMES.filter(n => n !== 'removeReplyFile')) expect(await actions[name]({ inquiryId: 'x' })).toMatchObject({ ok: false })
    expect(await eventsOf(id)).toEqual([])
  })
})

describe.skipIf(!storageUp)('with the real bucket (needs storage-api)', () => {
  beforeEach(() => signInAs(STAFF))
  const objectsOf = async (id: string) => {
    const { data: folders } = await db.storage.from('client-offers').list(id)
    const inside = await Promise.all((folders ?? []).map(async f => (await db.storage.from('client-offers').list(`${id}/${f.name}`)).data!.map(o => `${id}/${f.name}/${o.name}`)))
    return inside.flat()
  }
  /** As the browser does it: the staff session's client and the signed URL for one object. */
  async function upload(id: string, name: string, bytes: Uint8Array, expectedFileId: string | null, size = bytes.length) {
    const prepared = await actions.prepareOfferFile({ inquiryId: id, name, size })
    if (!prepared.ok) throw new Error(prepared.message)
    const browser = await seedSessionClient('staff')
    const sent = await browser.storage.from('client-offers').uploadToSignedUrl(prepared.path, prepared.token, new Blob([bytes as BlobPart], { type: prepared.contentType }), { contentType: prepared.contentType })
    return { sent, result: await actions.finishOfferFile({ inquiryId: id, path: prepared.path, expectedFileId }) }
  }

  it('upload → replace → open both → remove; a link gives exactly the bytes that were uploaded', async () => {
    const id = await make()
    await actions.setClientOffer({ inquiryId: id, on: true })
    const [pdf, word] = [pdfFile(), officeFile('docx')]
    expect((await upload(id, 'Offer.pdf', pdf, null)).result).toEqual({ ok: true })
    const first = (await offerOf(id)).current!
    expect((await upload(id, 'Offer.docx', word, first.id)).result).toEqual({ ok: true })
    const second = (await offerOf(id)).current!
    for (const [file, bytes, disposition] of [[first, pdf, null], [second, word, 'attachment']] as const) {
      const link = await actions.openOfferFile({ inquiryId: id, fileId: file.id })
      if (!link.ok) throw new Error(link.message)
      const answer = await fetch(link.url)
      expect(sha256(new Uint8Array(await answer.arrayBuffer()))).toBe(sha256(bytes))
      expect(answer.headers.get('content-disposition')?.split(';')[0] ?? null).toBe(disposition)
    }
    expect(await actions.removeOfferFile({ inquiryId: id, fileId: second.id })).toEqual({ ok: true })
    expect(await offerOf(id)).toMatchObject({ current: null, previous: [{ name: 'Offer.docx' }, { name: 'Offer.pdf' }] })
    await db.storage.from('client-offers').remove(await objectsOf(id))
  })

  const TYPE = 'Only PDF or Word (.docx) files.'
  const SIZE = 'The file can be at most 25 MB.'
  const large = () => { const bytes = new Uint8Array(26 * 1024 * 1024); bytes.set(pdfFile()); return bytes }
  const nothingKept = async (id: string) => {
    expect(await offerOf(id)).toEqual({ on: true, current: null, previous: [] })
    expect(await objectsOf(id)).toEqual([])
    expect(await eventsOf(id)).toEqual(['offer.custom_set'])
  }

  it.each<[string, () => Uint8Array]>([
    ['an .xlsx renamed to .docx', () => officeFile('xlsx')], ['a plain .zip renamed to .docx', plainZip],
  ])('RED: %s arrives in the bucket, is refused, and leaves no row and no object', async (_what, bytes) => {
    const id = await make()
    await actions.setClientOffer({ inquiryId: id, on: true })
    const { sent, result } = await upload(id, 'Offer.docx', bytes(), null)
    expect(sent.error).toBeNull()
    expect(result).toMatchObject({ ok: false, message: TYPE })
    await nothingKept(id)
  })

  it('RED: an .md file gets no upload, and the bucket itself refuses its type even from the server', async () => {
    const id = await make()
    await actions.setClientOffer({ inquiryId: id, on: true })
    expect(await actions.prepareOfferFile({ inquiryId: id, name: 'offer.md', size: 10 })).toMatchObject({ ok: false, message: TYPE })
    const forced = await db.storage.from('client-offers').upload(`${id}/${randomUUID()}/offer.md`, new TextEncoder().encode('# offer'), { contentType: 'text/markdown' })
    expect(forced.error?.message).toContain('mime type')
    await nothingKept(id)
  })

  it('RED: a file over 25 MB gets no upload', async () => {
    const id = await make()
    await actions.setClientOffer({ inquiryId: id, on: true })
    expect(await actions.prepareOfferFile({ inquiryId: id, name: 'Offer.pdf', size: large().length })).toMatchObject({ ok: false, message: SIZE })
    await nothingKept(id)
  })

  it('RED: 26 MB announced as 1 KB: the bucket stops it, nothing is recorded, no object', async () => {
    const id = await make()
    await actions.setClientOffer({ inquiryId: id, on: true })
    const { sent, result } = await upload(id, 'Offer.pdf', large(), null, 1000)
    expect(sent.error?.message).toContain('maximum allowed size')
    expect(result).toMatchObject({ ok: false })
    await nothingKept(id)
  })
})
