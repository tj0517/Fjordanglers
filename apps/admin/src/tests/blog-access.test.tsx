/**
 * The blog in the new panel (FA-A.39): who gets in, what the server refuses and what the site is told,
 * against the real local Auth, database and storage. The fakes are Next's request scope and the site.
 */
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { env } from '@fa/db/env'
import { createServiceClient } from '@fa/db/server'
import { createAnonTestClient } from '@fa/db/testing/anon-client'
import { storageUp } from '@fa/db/testing/archive-storage'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}))

import { signIn } from '@/actions/auth'
import * as actions from '@/actions/blog'
import * as photos from '@/actions/photos'
import PostPage from '@/app/(panel)/blog/[id]/page'
import NewPostPage from '@/app/(panel)/blog/new/page'
import BlogPage from '@/app/(panel)/blog/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const SITE = 'http://localhost:3998'
const PREFIX = `fa-a39-${Date.now()}`
const db = createServiceClient()
const realFetch = globalThis.fetch
let guide: RoleTestUser
let told: unknown[] = []
let made = 0

const post = (over: Record<string, unknown> = {}) => ({
  title: 'Trout in May', slug: `${PREFIX}-${++made}`, seo_title: 'Trout in May', description: 'When the river wakes up.', body_md: '## May\n\nCold and high.',
  image_url: '/iceland.jpg', image_alt: 'A river', category: 'Planning', country: null, guide_id: null, status: 'draft', ...over,
})
const rowOf = async (slug: string) => (await db.from('blog_posts').select('*').eq('slug', slug).maybeSingle()).data
async function create(over: Record<string, unknown> = {}) {
  const sent = post(over)
  const result = await actions.savePost({ id: null, post: sent })
  if (!result.success) throw new Error(result.error)
  return { id: result.id, sent }
}
async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => {
  const { data } = await db.from('blog_posts').delete().like('slug', `${PREFIX}%`).select('id')
  await db.from('audit_log').delete().in('record_id', (data ?? []).map(row => row.id))
  await guide.remove()
})
beforeEach(() => {
  jar.clear()
  told = []
  env.PANEL_SITE_SECRET = 'test-secret-for-the-blog-in-the-panel-01'
  env.PUBLIC_SITE_URL = SITE
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(SITE)) return realFetch(input, init)
    told.push(JSON.parse(String(init?.body)))
    return Response.json({ ok: true })
  }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('who gets in', () => {
  it.each<[string, (() => { email: string; password: string }) | null]>([
    ['nobody signed in', null], ['angler@seed.test', () => ANGLER], ['an account with the role guide', () => guide],
  ])('RED: %s → no page and not one action', async (_who, account) => {
    await signInAs(STAFF)
    const { id, sent } = await create()
    const before = await rowOf(sent.slug)
    jar.clear()
    if (account != null) await signInAs(account())

    for (const page of [await BlogPage({}), await NewPostPage({}), await PostPage({ params: Promise.resolve({ id }) })]) expect(page).toBeNull()
    const path = 'blog/upload/11111111-1111-4111-8111-111111111111.jpg'
    // One valid call of every action both modules export; a new action without a line here fails the type check.
    const calls: Record<keyof typeof actions | keyof typeof photos, () => Promise<unknown>> = {
      savePost: () => actions.savePost({ id, post: { ...sent, title: 'Changed by a stranger' } }),
      setPostStatus: () => actions.setPostStatus({ id, status: 'published' }),
      openPhotoUpload: () => photos.openPhotoUpload({ folder: 'blog', name: 'a.jpg', size: 1000 }),
      finishPhotoUpload: () => photos.finishPhotoUpload({ path }),
    }
    for (const [name, call] of Object.entries(calls)) await expect(call(), name).rejects.toThrow()
    expect(await rowOf(sent.slug)).toEqual(before)
    expect(told).toEqual([])
  })

  it.each([['staff', STAFF], ['admin', ADMIN]] as const)('%s sees the list and the editor', async (_role, account) => {
    await signInAs(account)
    const { id, sent } = await create({ title: `Seen by ${_role}` })
    const list = renderToStaticMarkup(<>{await BlogPage({})}</>)
    for (const text of ['Title', 'State', 'Category', 'Date', sent.title, 'Draft', 'Published', 'New post']) expect(list).toContain(text)
    const editor = renderToStaticMarkup(<>{await PostPage({ params: Promise.resolve({ id }) })}</>)
    for (const text of [sent.title, 'Save draft', 'Publish', 'Article text', 'Write', 'Preview']) expect(editor).toContain(text)
    await expect(PostPage({ params: Promise.resolve({ id: 'not-an-id' }) })).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })
})

describe('staff at work', () => {
  beforeEach(async () => { await signInAs(STAFF) })

  it('the site hears of a publication, an edit and a withdrawal, never of a draft; each leaves a row with who made it', async () => {
    const { id, sent } = await create()
    expect(told).toEqual([])
    expect(await actions.setPostStatus({ id, status: 'published' })).toMatchObject({ success: true, status: 'published' })
    expect(await actions.savePost({ id, post: { ...sent, title: 'Trout in June', status: 'published' } })).toMatchObject({ success: true })
    expect(await actions.setPostStatus({ id, status: 'draft' })).toMatchObject({ success: true, status: 'draft' })
    // The id only: which addresses that means is the site's to say.
    expect(told).toEqual(Array.from({ length: 3 }, () => ({ type: 'blog-post', postId: id })))
    const { data } = await db.from('audit_log').select('operation, changed_by').eq('table_name', 'blog_posts').eq('record_id', id).order('operation')
    expect(data).toEqual([['INSERT'], ['UPDATE'], ['UPDATE'], ['UPDATE']].map(([operation]) => ({ operation, changed_by: STAFF.id })))
  })

  it('RED: publishing without what an article needs names every gap and publishes nothing', async () => {
    const { id, sent } = await create({ seo_title: '', image_url: null, image_alt: '' })
    const wanted = { success: false, error: 'SEO title, Hero image and Image alt text are required to publish.', missing: ['seo_title', 'image_url', 'image_alt'] }
    expect(await actions.savePost({ id, post: { ...sent, status: 'published' } })).toEqual(wanted)
    expect(await actions.setPostStatus({ id, status: 'published' })).toEqual(wanted)
    expect((await rowOf(sent.slug))?.status).toBe('draft')
  })

  it('RED: the address of an article that was public once stays, also after it is withdrawn', async () => {
    const { id, sent } = await create({ status: 'published' })
    const moved = { id, post: { ...sent, slug: `${sent.slug}-moved`, status: 'published' } }
    expect(await actions.savePost(moved)).toMatchObject({ success: false, error: expect.stringContaining('cannot be changed') })
    await actions.setPostStatus({ id, status: 'draft' })
    expect((await actions.savePost({ ...moved, post: { ...moved.post, status: 'draft' } })).success).toBe(false)
    expect((await rowOf(sent.slug))?.id).toBe(id)
    expect(await rowOf(`${sent.slug}-moved`)).toBeNull()
  })

  it.each([
    ['nothing', undefined], ['no post', { id: null }], ['an extra field', { id: null, post: post(), force: true }], ['an address for an id', { id: '/blog', post: post() }],
    ['a text for a post', { id: null, post: 'x' }], ['a photo from elsewhere', { id: null, post: post({ image_url: 'https://evil.example/x.jpg' }) }],
  ])('RED: %s is refused, not thrown', async (_what, input) => {
    expect((await actions.savePost(input)).success).toBe(false)
    expect((await actions.setPostStatus(input)).success).toBe(false)
  })
})

describe('a photo', () => {
  beforeEach(async () => { await signInAs(STAFF); vi.spyOn(console, 'error').mockImplementation(() => {}) })

  it('RED: a wrong type, an empty or too large file, another folder and a path of one\'s own get no upload', async () => {
    for (const [name, size, folder] of [['a.gif', 10, 'blog'], ['a.jpg.html', 10, 'blog'], ['../a.jpg', 10, 'blog'], ['a.jpg', 0, 'blog'], ['a.jpg', 26 * 1024 * 1024, 'blog'], ['a.jpg', 10, 'guides']] as const) {
      expect((await photos.openPhotoUpload({ folder, name, size })).ok, name).toBe(false)
    }
    for (const path of ['blog/a.jpg', 'testimonials/upload/../x.jpg', `${guide.id}/11111111-1111-4111-8111-111111111111.jpg`]) expect((await photos.finishPhotoUpload({ path })).ok, path).toBe(false)
  })

  const put = async (file: Buffer, folder: 'blog' | 'testimonials') => {
    const opened = await photos.openPhotoUpload({ folder, name: 'photo.jpg', size: file.length })
    if (!opened.ok) throw new Error(opened.message)
    const { error } = await createAnonTestClient().storage.from('guide-photos').uploadToSignedUrl(opened.path, opened.token, new Blob([new Uint8Array(file)], { type: 'image/jpeg' }), { contentType: 'image/jpeg' })
    expect(error).toBeNull()
    const result = await photos.finishPhotoUpload({ path: opened.path })
    // The file itself is gone either way.
    expect((await db.storage.from('guide-photos').download(opened.path)).data).toBeNull()
    return result
  }

  it.skipIf(!storageUp)('is stored as the server\'s own copy, under a name that says how it stands', async () => {
    const portrait = await sharp({ create: { width: 60, height: 90, channels: 3, background: '#0A2E4D' } }).jpeg().toBuffer()
    const kept = await put(portrait, 'testimonials')
    if (!kept.ok) throw new Error(kept.message)
    expect(kept.url).toMatch(/\/guide-photos\/testimonials\/[0-9a-f-]{36}-tall\.jpg$/)
    await db.storage.from('guide-photos').remove([kept.url.split('/guide-photos/')[1]])
  })

  it.skipIf(!storageUp)('RED: a page named photo.jpg is refused after the server opens it', async () => {
    expect(await put(Buffer.from('<html><script>alert(1)</script></html>'), 'blog')).toEqual({ ok: false, message: expect.stringContaining('not a photo') })
  })
})
