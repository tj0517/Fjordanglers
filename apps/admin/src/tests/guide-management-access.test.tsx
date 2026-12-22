/**
 * Who may manage a guide from the card (FA-A.16) — the app links, files, proof and photos — against the
 * real local Auth, database and storage. The fakes are Next's request scope (a cookie jar,
 * `revalidatePath`). Also: the server's own checks of a file's name, type and size, whatever the
 * browser said.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { env } from '@fa/db/env'
import { createServiceClient } from '@fa/db/server'
import { storageUp } from '@fa/db/testing/archive-storage'
import { createTestGuide, localPsql, type TestGuide } from '@fa/db/testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { signIn } from '@/actions/auth'
import * as actions from '@/actions/guide-management'
import GuideCardPage from '@/app/(panel)/guides/[id]/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const PDF = new Blob(['%PDF-1.4 access'], { type: 'application/pdf' })
// The site is a separate deployment that holds the calendar key: its answer is replaced at `fetch`.
const SECRET = 'test-secret-for-the-guide-card-0001'
const SITE = 'http://localhost:3998'
const realFetch = globalThis.fetch
let siteAsked: { url: string; authorization: string | null }[] = []
let siteCalendar: () => Response = () => Response.json({ available: true })

let guideAccount: RoleTestUser
let guide: TestGuide
let fileId = ''
let filePath = ''
let photoId = ''

beforeAll(async () => { guideAccount = await createRoleTestUser('guide') })
afterAll(async () => { await guideAccount.remove() })
beforeEach(async () => {
  jar.clear()
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = SECRET
  env.PUBLIC_SITE_URL = SITE
  siteAsked = []
  siteCalendar = () => Response.json({ available: true })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(SITE)) return realFetch(input, init)
    siteAsked.push({ url, authorization: new Headers(init?.headers).get('authorization') })
    return siteCalendar()
  }))
  guide = await createTestGuide('FA-A.16 access guide')
  const svc = createServiceClient()
  filePath = `${guide.id}/0a0b0c0d-plan.pdf`
  // CI's stack runs without storage-api: the rows and the guards are still the real thing there.
  if (storageUp) await svc.storage.from('guide-files').upload(filePath, PDF, { contentType: 'application/pdf' })
  fileId = (await svc.rpc('guide_file_add', {
    p_guide_id: guide.id, p_path: filePath, p_name: 'plan.pdf', p_mime_type: 'application/pdf', p_size_bytes: PDF.size, p_actor: STAFF.id,
  })).data!
  photoId = (await svc.rpc('guide_photo_add', { p_guide_id: guide.id, p_url: 'https://example.test/x.jpg', p_actor: STAFF.id })).data!
})
afterEach(async () => {
  vi.unstubAllGlobals()
  const svc = createServiceClient()
  for (const bucket of storageUp ? ['guide-files', 'guide-photos'] : []) {
    const { data } = await svc.storage.from(bucket).list(guide.id)
    if (data != null && data.length > 0) await svc.storage.from(bucket).remove(data.map(o => `${guide.id}/${o.name}`))
  }
  localPsql(`delete from public.audit_log where table_name in ('guide_files', 'guide_photos') and coalesce(new_data, old_data)->>'guide_id' = '${guide.id}';`)
  await guide.remove()
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

/** One valid call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  createInviteLink:   () => actions.createInviteLink({ guideId: guide.id, email: 'jan@example.com' }),
  createCalendarLink: () => actions.createCalendarLink({ guideId: guide.id }),
  prepareFileUpload:  () => actions.prepareFileUpload({ guideId: guide.id, name: 'licencja.pdf', size: 100 }),
  finishFileUpload:   () => actions.finishFileUpload({ guideId: guide.id, path: filePath }),
  previewFile:        () => actions.previewFile({ guideId: guide.id, fileId }),
  deleteFile:         () => actions.deleteFile({ guideId: guide.id, fileId }),
  chooseProofFile:    () => actions.chooseProofFile({ guideId: guide.id, fileId }),
  preparePhotoUpload: () => actions.preparePhotoUpload({ guideId: guide.id, name: 'river.jpg', size: 100 }),
  finishPhotoUpload:  () => actions.finishPhotoUpload({ guideId: guide.id, path: `${guide.id}/00000000-0000-4000-8000-000000000000.jpg` }),
  photoUses:          () => actions.photoUses({ guideId: guide.id, photoId }),
  deletePhoto:        () => actions.deletePhoto({ guideId: guide.id, photoId }),
}

const sql = (q: string) => localPsql(q).out
const stored = () => [
  sql(`select string_agg(id::text, ',' order by id) from public.guide_files where guide_id = '${guide.id}'`),
  sql(`select string_agg(id::text, ',' order by id) from public.guide_photos where guide_id = '${guide.id}'`),
  sql(`select count(*) from public.guide_invites where guide_id = '${guide.id}'`),
  sql(`select count(*) from public.guide_calendar_connect_links where guide_id = '${guide.id}'`),
  sql(`select count(*) from public.guide_field_values where guide_id = '${guide.id}' and field_key = 'agreement_proof'`),
  sql(`select string_agg(name, ',' order by name) from storage.objects where bucket_id = 'guide-files' and name like '${guide.id}/%'`),
]

describe.each([['a guide', () => guideAccount], ['an angler', () => ANGLER]])('RED: %s account', (_role, account) => {
  it.each(Object.keys(calls) as (keyof typeof calls)[])('%s is refused and changes nothing; so it is without a session', async (name) => {
    const before = stored()
    await expect(calls[name]()).rejects.toThrow('Not authenticated')
    await signInAs(account())
    await expect(calls[name]()).rejects.toThrow('staff role required')
    expect(stored()).toEqual(before)
    expect(siteAsked).toEqual([])
  })
})

describe.each([['staff', STAFF], ['admin', ADMIN]])('%s', (_role, account) => {
  beforeEach(() => signInAs(account))

  it('sees App, Files with the file, the proof row and Photos on the card', async () => {
    const tabs = await Promise.all(['details', 'files', 'photos'].map(tab =>
      GuideCardPage({ params: Promise.resolve({ id: guide.id }), searchParams: Promise.resolve({ tab }) })))
    const html = tabs.map(page => renderToStaticMarkup(page)).join('')
    for (const text of ['aria-label="App"', 'aria-label="Files"', 'aria-label="Photos"', 'data-testid="agreement-proof"', 'plan.pdf', 'No account.']) {
      expect(html).toContain(text)
    }
  })

  it('makes both links as that person; the plain code is only in the answer', async () => {
    const invite = await actions.createInviteLink({ guideId: guide.id, email: 'Jan@Example.com ' })
    expect(invite).toMatchObject({ ok: true, link: expect.stringMatching(/\/invite\/[A-Za-z0-9_-]{43}$/) })
    expect(sql(`select email || ' ' || created_by from public.guide_invites where guide_id = '${guide.id}'`)).toBe(`jan@example.com ${account.id}`)
    const code = (invite as { link: string }).link.split('/').pop()!
    expect(sql(`select count(*) from public.guide_invites where token_hash = '${code}' or email = '${code}'`)).toBe('0')

    const calendar = await actions.createCalendarLink({ guideId: guide.id })
    expect(calendar).toMatchObject({ ok: true, link: expect.stringMatching(/\/connect-calendar\/[A-Za-z0-9_-]{43}$/) })
    expect(sql(`select created_by from public.guide_calendar_connect_links where guide_id = '${guide.id}'`)).toBe(account.id)
    expect(await actions.createInviteLink({ guideId: guide.id, email: 'not an address' })).toEqual({ ok: false, message: 'Enter a valid e-mail address.' })
  })

  it('asks the site first: available → the link, issued as that person and audited', async () => {
    const auditBefore = Number(sql(`select count(*) from public.audit_log where table_name = 'guide_calendar_connect_links' and new_data->>'guide_id' = '${guide.id}'`))
    expect(await actions.createCalendarLink({ guideId: guide.id })).toMatchObject({ ok: true })
    expect(siteAsked).toEqual([{ url: `${SITE}/api/calendar-connect-status`, authorization: `Bearer ${SECRET}` }])
    expect(sql(`select count(*) from public.audit_log where table_name = 'guide_calendar_connect_links' and new_data->>'guide_id' = '${guide.id}' and changed_by = '${account.id}'`)).toBe(String(auditBefore + 1))
  })

  it.each<[string, () => Response, string]>([
    ['the site says it is not available', () => Response.json({ available: false }), 'The calendar is not available on the site right now, so no link was created.'],
    ['the site refuses the call', () => Response.json({ error: 'Unauthorized' }, { status: 401 }), 'Could not check the calendar on the site. No link was created; please try again.'],
    ['the site answers something else', () => Response.json({ available: 'yes' }), 'Could not check the calendar on the site. No link was created; please try again.'],
    ['the site does not answer', () => { throw new TypeError('fetch failed') }, 'Could not check the calendar on the site. No link was created; please try again.'],
  ])('when %s: a message, no link, no audit row', async (_case, answer, message) => {
    siteCalendar = answer
    expect(await actions.createCalendarLink({ guideId: guide.id })).toEqual({ ok: false, message })
    expect(sql(`select count(*) from public.guide_calendar_connect_links where guide_id = '${guide.id}'`)).toBe('0')
    expect(sql(`select count(*) from public.audit_log where table_name = 'guide_calendar_connect_links' and new_data->>'guide_id' = '${guide.id}'`)).toBe('0')
  })

  it.skipIf(!storageUp)('previews through a signed link that expires; never a public one', async () => {
    const preview = await actions.previewFile({ guideId: guide.id, fileId })
    expect(preview).toMatchObject({ ok: true, url: expect.stringContaining('/storage/v1/object/sign/guide-files/') })
    const url = new URL((preview as { url: string }).url)
    const exp = JSON.parse(Buffer.from(url.searchParams.get('token')!.split('.')[1], 'base64url').toString()).exp
    expect(exp - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(300)
    expect(await actions.previewFile({ guideId: guide.id, fileId: '00000000-0000-4000-8000-000000000000' })).toEqual({ ok: false, message: expect.any(String) })
  })

  it('chooses the proof and deletes the proof file: the field is emptied, as that person', async () => {
    expect(await actions.chooseProofFile({ guideId: guide.id, fileId })).toEqual({ ok: true })
    expect((await guide.fields()).agreement_proof.confirmed).toMatchObject({ value: filePath, decidedBy: account.id })
    expect(await actions.deleteFile({ guideId: guide.id, fileId })).toEqual({ ok: true })
    const proof = (await guide.fields()).agreement_proof
    expect(proof.confirmed).toBeNull()
    expect(proof.history.map(v => v.value)).toEqual([filePath])
    expect(sql(`select count(*) from storage.objects where bucket_id = 'guide-files' and name = '${filePath}'`)).toBe('0')
    expect(sql(`select changed_by from public.audit_log where table_name = 'guide_files' and operation = 'DELETE' and record_id = '${fileId}'`)).toBe(account.id)
  })

  it.each([
    '../other/plan.pdf', '..\\plan.pdf', 'a/plan.pdf', '/etc/passwd.pdf', 'C:\\plan.pdf', '~/plan.pdf', '..pdf', 'plan..pdf',
  ])('RED: the name %s is refused before any path is made', async (name) => {
    const before = stored()
    expect(await actions.prepareFileUpload({ guideId: guide.id, name, size: 100 }))
      .toEqual({ ok: false, message: 'This file name is not allowed. Rename the file and try again.' })
    expect(stored()).toEqual(before)
  })

  it.each([
    ['another guide\'s folder', () => `00000000-0000-4000-8000-000000000000/0a0b0c0d-plan.pdf`],
    ['a climb out',             () => `${guide.id}/0a0b0c0d-../../x.pdf`],
    ['a sub-folder',            () => `${guide.id}/a/0a0b0c0d-plan.pdf`],
  ])('RED: finishing an upload into %s records nothing', async (_case, path) => {
    const before = stored()
    expect(await actions.finishFileUpload({ guideId: guide.id, path: path() })).toMatchObject({ ok: false })
    expect(stored()).toEqual(before)
  })

  it('RED: the server refuses a type outside the list and a file over 25 MB, whatever the browser said', async () => {
    expect(await actions.prepareFileUpload({ guideId: guide.id, name: 'run.exe', size: 100 })).toMatchObject({ ok: false, message: expect.stringContaining('not accepted') })
    expect(await actions.prepareFileUpload({ guideId: guide.id, name: 'big.pdf', size: 25 * 1024 * 1024 + 1 })).toEqual({ ok: false, message: 'This file is larger than 25 MB.' })
    expect(await actions.preparePhotoUpload({ guideId: guide.id, name: 'scan.pdf', size: 100 })).toMatchObject({ ok: false })
  })

  it.skipIf(!storageUp)('RED: a file that arrives as another type than its name says is removed, not recorded', async () => {
    const path = `${guide.id}/0e0e0e0e-sneaky.pdf`
    await createServiceClient().storage.from('guide-files').upload(path, new Blob(['x'], { type: 'image/png' }), { contentType: 'image/png' })
    const before = sql(`select count(*) from public.guide_files where guide_id = '${guide.id}'`)
    expect(await actions.finishFileUpload({ guideId: guide.id, path })).toMatchObject({ ok: false })
    expect(sql(`select count(*) from public.guide_files where guide_id = '${guide.id}'`)).toBe(before)
    expect(sql(`select count(*) from storage.objects where bucket_id = 'guide-files' and name = '${path}'`)).toBe('0')
  })

  it('shows where a photo is used, then deletes it as that person', async () => {
    expect(await actions.photoUses({ guideId: guide.id, photoId })).toEqual({ ok: true, uses: [] })
    expect(await actions.deletePhoto({ guideId: guide.id, photoId })).toEqual({ ok: true })
    expect(sql(`select changed_by from public.audit_log where table_name = 'guide_photos' and operation = 'DELETE' and record_id = '${photoId}'`)).toBe(account.id)
  })
})
