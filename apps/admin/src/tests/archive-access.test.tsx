/**
 * Who may open the Import page and use its actions (FA-A.13), against the real local Auth, database and
 * storage. The fakes are Next's request scope; the data layer is spied, not replaced.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { packExport } from '@fa/core/archive/pack'
import { createArchiveFixtures } from '@fa/db/testing/archive'
import { sql } from '@fa/db/testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
/** Draws every "Assign to…" / "Change" of the page opened, as after a click on it. */
const controls = vi.hoisted(() => ({ opened: false }))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/bot-settings/import' }))
vi.mock('@fa/db/archive/store', async (original) => {
  const { storeForTests } = await import('@fa/db/testing/archive-storage')
  return storeForTests(await original<typeof import('@fa/db/archive/store')>())
})
vi.mock('@/components/archive/assign-control', async (original) => {
  const real = await original<typeof import('@/components/archive/assign-control')>()
  const { AssignForm } = await import('@/components/archive/assign-form')
  const save = { run: () => {}, error: null, setError: () => {}, pending: false }
  return {
    ...real,
    AssignControl: (props: Parameters<typeof real.AssignControl>[0]) => (
      controls.opened ? <AssignForm {...props} save={save} onClose={() => {}} /> : <real.AssignControl {...props} />
    ),
  }
})
// Never the real provider: a counting fake under this file's own model (FA-A.14).
vi.mock('@/lib/core-deps', async (original) => {
  const { fakeEmbedder } = await import('@fa/core/archive/testing-embedder')
  return { ...await original<typeof import('@/lib/core-deps')>(), archiveDeps: { embedder: fakeEmbedder('fake-admin-test') } }
})
vi.mock('@fa/db/archive/screen', async (original) => {
  const real = await original<typeof import('@fa/db/archive/screen')>()
  return { ...real, listImports: vi.fn(real.listImports), listUnassigned: vi.fn(real.listUnassigned) }
})

import type { FakeEmbedder } from '@fa/core/archive/testing-embedder'
import { listImports, listUnassigned } from '@fa/db/archive/screen'
import { sendFile } from '@fa/db/testing/archive-storage'
import * as actions from '@/actions/archive'
import { signIn } from '@/actions/auth'
import PanelLayout from '@/app/(panel)/layout'
import ImportPage from '@/app/(panel)/bot-settings/import/page'
import { archiveDeps } from '@/lib/core-deps'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const NOBODY = 'a1300000-0000-4000-8000-0000000000ff'

let guideAccount: RoleTestUser
let fx: ReturnType<typeof createArchiveFixtures>
let name = ''
beforeAll(async () => { guideAccount = await createRoleTestUser('guide') })
afterAll(async () => { await guideAccount.remove() })
beforeEach(() => {
  jar.clear()
  controls.opened = false
  vi.clearAllMocks()
  fx = createArchiveFixtures()
  name = `Zz${Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')}`
})
afterEach(() => { fx.remove() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
const open = (search: Record<string, string> = {}) => ImportPage({ searchParams: Promise.resolve(search) })
const html = async (search?: Record<string, string>) => renderToStaticMarkup(await open(search))

/** The page's own path: pack, startUpload, signed URL, finishUpload. */
async function importText(fileName: string, text: string) {
  const packed = await packExport(new File([text], fileName))
  const place = await actions.startUpload({ fileName })
  if (place == null) throw new Error('no place')
  fx.imports.push(place.importId)
  await sendFile(place, packed)
  return { importId: place.importId, result: await actions.finishUpload({ importId: place.importId }) }
}
const chat = (body = 'hello') => `13.09.2026, 10:00 - ${name}: ${body}\n13.09.2026, 10:01 - Me: ok`

/** One valid call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  startUpload:  () => actions.startUpload({ fileName: 'x.txt' }),
  finishUpload: () => actions.finishUpload({ importId: NOBODY }),
  cancelUpload: () => actions.cancelUpload({ importId: NOBODY }),
  assign:       () => actions.assign({ conversationId: NOBODY, person: { kind: 'guide', id: NOBODY } }),
  skip:         () => actions.skip({ conversationId: NOBODY }),
  indexNow:     () => actions.indexNow({}),
}

describe('RED: a guide account', () => {
  it('on /bot-settings/import gets "No access", and no data is queried', async () => {
    await signInAs(guideAccount)
    const page = await open()
    expect(renderToStaticMarkup(page)).toBe('')
    expect(renderToStaticMarkup(await PanelLayout({ children: page }))).toContain('No access')
    expect(listImports).not.toHaveBeenCalled()
    expect(listUnassigned).not.toHaveBeenCalled()
  })

  it.each(Object.keys(calls) as (keyof typeof calls)[])('%s is refused and writes nothing; so it is without a session', async (action) => {
    const imports = () => sql(`select count(*) from archive_imports where file_name = 'x.txt'`)
    const before = imports()
    await expect(calls[action]()).rejects.toThrow('Not authenticated')
    await signInAs(guideAccount)
    await expect(calls[action]()).rejects.toThrow('staff role required')
    expect(imports()).toBe(before)
  })
})

describe('staff', () => {
  beforeEach(() => signInAs(STAFF))

  it('imports a file, assigns the conversation, changes the assignment; each step is recorded with the person and without content', async () => {
    const [guide, client] = [await fx.guide('Archive Test Guide'), await fx.client('Archive Test Client', `${name.toLowerCase()}@example.com`)]
    const { importId, result } = await importText(`WhatsApp Chat with ${name}.txt`, chat('a secret'))
    expect(result).toEqual({ ok: true, channel: 'whatsapp', conversations: 1, messages: 2, newMessages: 2, failures: [] })
    const [saved] = await fx.conversationsOf(importId)
    expect(await html({ tab: 'unmatched' })).toContain(`>${name}</p>`)

    expect(await actions.assign({ conversationId: saved.id, person: { kind: 'guide', id: guide } })).toEqual({ ok: true })
    expect(await html({ tab: 'imports', import: importId })).toContain('Archive Test Guide (guide)')
    jar.clear()
    await signInAs(ADMIN)
    expect(await actions.assign({ conversationId: saved.id, person: { kind: 'client', id: client } })).toEqual({ ok: true })
    const now = await fx.conversation(saved.id)
    expect([now?.guide_id, now?.inquiry_id, now?.matched_by, now?.assigned_by]).toEqual([null, client, 'manual', ADMIN.id])

    expect(sql(`select imported_by from archive_imports where id = '${importId}'`)).toBe(STAFF.id)
    expect(sql(`select operation || ' ' || changed_by from audit_log where record_id = '${saved.id}' order by changed_at, operation`).split('\n').sort()).toEqual([`ASSIGN ${ADMIN.id}`, `ASSIGN ${STAFF.id}`].sort())
    expect(sql(`select count(*) from audit_log a where record_id = '${saved.id}' and a::text ~* 'secret|${name}'`)).toBe('0')
  })

  it('skips: the conversation is gone from the page and from the database', async () => {
    const { importId } = await importText(`WhatsApp Chat with ${name}.txt`, chat())
    const [saved] = await fx.conversationsOf(importId)
    expect(await actions.skip({ conversationId: saved.id })).toEqual({ ok: true })
    expect(sql(`select count(*) from archive_messages where conversation_id = '${saved.id}'`)).toBe('0')
    expect(await html({ tab: 'unmatched' })).not.toContain(`>${name}</p>`)
    expect(await actions.skip({ conversationId: saved.id })).toMatchObject({ ok: false, reason: 'stale' })
    sql(`delete from audit_log where record_id = '${saved.id}'`)
  })

  it('imported text is text, never HTML', async () => {
    await importText(`WhatsApp Chat with ${name}.txt`, chat('<img src=x onerror=alert(1)>'))
    const page = await html({ tab: 'unmatched' })
    expect(page).toContain('&lt;img src=x')
    expect(page).not.toMatch(/<img|<script/)
  })

  it('RED: malformed input is refused before the data layer', async () => {
    for (const input of [null, {}, { fileName: '' }, { fileName: 'x'.repeat(300) }]) expect(await actions.startUpload(input)).toBeNull()
    expect(await actions.finishUpload({ importId: '../x' })).toBeNull()
    for (const input of [null, { conversationId: NOBODY, person: { kind: 'staff', id: NOBODY } }, { conversationId: 'x', person: null }]) {
      expect(await actions.assign(input)).toMatchObject({ ok: false, reason: 'refused' })
    }
    expect(await actions.skip({ conversationId: 'x' })).toMatchObject({ ok: false, reason: 'refused' })
  })

  it('the counter, "Index now" for staff and admin, and a provider failure under the counter until a run succeeds (FA-A.14)', async () => {
    const embedder = archiveDeps.embedder as FakeEmbedder
    const counter = (page: string) => page.match(/Conversations indexed: ([\d,]+)\/([\d,]+)/)?.slice(1).map(n => Number(n.replace(/,/g, '')))
    embedder.failWith = 'Voyage is unavailable (503)'
    const { result } = await importText(`WhatsApp Chat with ${name}.txt`, chat('a secret'))
    expect(result).toMatchObject({ ok: true, newMessages: 2 })
    let page = await html()
    const [indexed, total] = counter(page) ?? []
    expect(indexed).toBeLessThan(total)
    expect(page).toContain('Indexing failed: Voyage is unavailable (503) · ')
    expect(page).toContain('>Index now</button>')
    // The failure line names the provider's answer, never the text that was sent.
    expect(page.match(/Indexing failed:[^<]*/)?.[0]).not.toContain('secret')

    embedder.failWith = null
    expect(await actions.indexNow({})).toEqual({ ok: true })
    page = await html()
    expect(page).not.toContain('Indexing failed')
    jar.clear()
    await signInAs(ADMIN)
    expect(await actions.indexNow({})).toEqual({ ok: true })
    expect(await actions.indexNow({ all: true })).toMatchObject({ ok: false, reason: 'refused' })
  })

  it('odd addresses open the page', async () => {
    expect(await html({ page: '-1', import: 'x', part: 'abc' })).toContain('>Import</h1>')
    expect(await html({ page: '9999', import: NOBODY })).toContain('>Import</h1>')
  })
})

describe('e-mails copied from inquiries', () => {
  beforeEach(() => signInAs(STAFF))

  const address = () => `${name.toLowerCase()}@example.com`
  const mailbox = () => `From x@y Tue Sep 08 08:15:00 2026\nMessage-ID: <${name}@example.com>\nDate: Tue, 8 Sep 2026 10:00:00 +0000\nFrom: ${name} <${address()}>\nTo: hello@fjordanglers.com\nSubject: Trip\n\nA mail only the mailbox has\n\n`

  /** A client with one e-mail in `messages`, copied to the archive the way the migration did it. */
  async function copied() {
    const inquiry = await fx.client(name, address())
    await fx.liveMail(inquiry, { direction: 'inbound', body: 'From the inquiry', at: '2026-09-07T08:00:00Z' })
    fx.copyMails(address())
    return sql(`select id from archive_conversations where channel = 'email' and match_key = '${address()}'`)
  }
  const rowsOf = (id: string) => sql(`select (select count(*) from archive_conversations where id = '${id}') || ' ' || (select count(*) from archive_messages where conversation_id = '${id}') || ' ' || (select count(*) from audit_log where record_id = '${id}' and operation = 'SKIP')`)
  const REFUSED = { ok: false, reason: 'refused', message: 'E-mails copied from inquiries cannot be skipped. You can change the person.' }

  /** The conversation as the page draws it, with its control open: the piece from its title to the next one. */
  async function drawn(search: Record<string, string>, section: string) {
    controls.opened = true
    const page = (await html({ tab: section === IMPORTS ? 'imports' : 'unmatched', ...search })).split(`<section aria-label="${section}"`)[1].split('</section>')[0]
    return page.slice(page.indexOf(`>${name}</p>`)).split('>Cancel</button>')[0]
  }
  const IMPORTS = 'Imports'
  const WAITING = 'Conversations without a person'
  const withoutPerson = (id: string) => sql(`update archive_conversations set guide_id = null, inquiry_id = null, matched_by = null, assigned_by = null, assigned_at = null where id = '${id}'`)
  const COPY = 'a1300000-0000-4000-8000-000000000001'
  /** The copy holds other conversations, too: the page of its list that has ours. */
  const part = (id: string) => sql(`select (n - 1) / 50 + 1 from (select c.id, row_number() over (order by c.title, c.id) n from archive_conversations c join archive_import_conversations l on l.conversation_id = c.id where l.import_id = '${COPY}') x where id = '${id}'`)

  it('RED: skipping a copied conversation is refused and every row stays; there is no "Skip…"', async () => {
    const id = await copied()
    expect(await actions.skip({ conversationId: id })).toEqual(REFUSED)
    expect(rowsOf(id)).toBe('1 1 0')

    const listed = await drawn({ import: COPY, part: part(id) }, IMPORTS)
    expect(listed).toContain('Guide or client')
    expect(listed).not.toContain('Skip…')
    withoutPerson(id)
    const waiting = await drawn({}, WAITING)
    expect(waiting).toContain('Guide or client')
    expect(waiting).not.toContain('Skip…')
  })

  it('RED: the same when a mailbox export has added mail to it; the person can still be changed', async () => {
    const id = await copied()
    const { importId, result } = await importText('box.mbox', mailbox())
    expect(result).toMatchObject({ ok: true, newMessages: 1 })
    expect((await fx.conversationsOf(importId)).map(c => c.id)).toEqual([id])
    expect(await actions.skip({ conversationId: id })).toEqual(REFUSED)
    expect(rowsOf(id)).toBe('1 2 0')
    expect(await drawn({ import: importId }, IMPORTS)).not.toContain('Skip…')

    const guide = await fx.guide('Archive Test Guide')
    expect(await actions.assign({ conversationId: id, person: { kind: 'guide', id: guide } })).toEqual({ ok: true })
    expect((await fx.conversation(id))?.guide_id).toBe(guide)
  })

  it('a conversation that came only from a mailbox export is skipped as before', async () => {
    const { importId } = await importText('box.mbox', mailbox())
    const [{ id }] = await fx.conversationsOf(importId)
    expect(await drawn({ import: importId }, IMPORTS)).toContain('Skip…')
    expect(await drawn({}, WAITING)).toContain('Skip…')
    expect(await actions.skip({ conversationId: id })).toEqual({ ok: true })
    expect(rowsOf(id)).toBe('0 0 1')
    sql(`delete from audit_log where record_id = '${id}'`)
  })
})
