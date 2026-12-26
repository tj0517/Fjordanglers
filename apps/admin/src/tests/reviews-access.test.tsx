/**
 * Who may read and change client reviews in the new panel (FA-A.39), against the real local Auth. The write
 * itself is replaced: what it stores is tested in apps/web (tests/data-layer/testimonials.test.ts), which
 * empties the table while it runs beside this file.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
const write = vi.hoisted(() => ({ saveTestimonial: vi.fn(async () => ({ success: true })), moveTestimonial: vi.fn(async () => ({ success: true })) }))
vi.mock('@fa/db/testimonials-write', () => write)
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}))

import { signIn } from '@/actions/auth'
import * as actions from '@/actions/reviews'
import ReviewPage from '@/app/(panel)/reviews/[id]/page'
import NewReviewPage from '@/app/(panel)/reviews/new/page'
import ReviewsPage from '@/app/(panel)/reviews/page'
import { ReviewList } from '@/components/reviews/review-list'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const ID = 'f1390000-0000-4000-8000-000000000001'
const NAME = `Zofia${Date.now()}`
let guide: RoleTestUser
let client: Awaited<ReturnType<typeof createTestInquiries>>

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

beforeAll(async () => {
  guide = await createRoleTestUser('guide')
  client = await createTestInquiries([{ row: { angler_name: `${NAME} Example`, angler_email: `${NAME}@inquiry.test`, angler_country: 'PL', trip_country: 'Iceland' } }])
})
afterAll(async () => { await client.remove(); await guide.remove() })
beforeEach(() => { jar.clear(); vi.clearAllMocks() })

/** One valid call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  saveReview:  () => actions.saveReview({ id: null, review: { quote: 'x' } }),
  moveReview:  () => actions.moveReview({ id: ID, direction: 'up' }),
  findClients: () => actions.findClients({ name: NAME }),
}

it.each<[string, (() => { email: string; password: string }) | null]>([
  ['nobody signed in', null], ['angler@seed.test', () => ANGLER], ['an account with the role guide', () => guide],
])('RED: %s → no page, no client found, and the write is never reached', async (_who, account) => {
  if (account != null) await signInAs(account())
  for (const page of [await ReviewsPage({}), await NewReviewPage({}), await ReviewPage({ params: Promise.resolve({ id: ID }) })]) expect(page).toBeNull()
  for (const [name, call] of Object.entries(calls)) await expect(call(), name).rejects.toThrow()
  expect(write.saveTestimonial).not.toHaveBeenCalled()
  expect(write.moveTestimonial).not.toHaveBeenCalled()
})

describe.each([['staff', STAFF], ['admin', ADMIN]] as const)('%s', (_role, account) => {
  beforeEach(async () => { await signInAs(account) })

  it('writes as themselves', async () => {
    expect(await calls.saveReview()).toEqual({ success: true })
    expect(await calls.moveReview()).toEqual({ success: true })
    expect(write.saveTestimonial).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ userId: account.id }), null, { quote: 'x' })
    expect(write.moveTestimonial).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ userId: account.id }), ID, 'up')
  })

  it('finds a client, with no address or phone in the answer', async () => {
    const found = await actions.findClients({ name: NAME })
    expect(found).toEqual({ ok: true, clients: [{ id: client.ids[0], name: `${NAME} Example`, country: 'PL', tripCountry: 'Iceland', since: expect.any(String) }] })
    for (const input of [undefined, { name: 'Z' }, { name: '' }, { name: NAME, all: true }]) expect(await actions.findClients(input)).toEqual({ ok: true, clients: [] })
  })
})

it('RED: a value of the wrong shape is refused before the write', async () => {
  await signInAs(STAFF)
  for (const input of [undefined, {}, { id: '/reviews', review: {} }, { id: ID, direction: 'first' }, { id: ID, direction: 'up', to: 1 }]) {
    expect((await actions.saveReview(input)).success).toBe(false)
    expect((await actions.moveReview(input)).success).toBe(false)
  }
  expect(write.saveTestimonial).not.toHaveBeenCalled()
  expect(write.moveTestimonial).not.toHaveBeenCalled()
})

it('the form asks for what was agreed, in that order, with no layout and no consent note', async () => {
  await signInAs(STAFF)
  const form = renderToStaticMarkup(<>{await NewReviewPage({})}</>)
  const at = ['Where it comes from', 'Trustpilot link', '>Review</label>', '>Name</label>', '>Country</label>', '>Rating</label>', '>Client</label>', '>Photo</span>',
    'The client agreed that we use this photo and text', 'Show on the website'].map(text => form.indexOf(text))
  expect(at).not.toContain(-1)
  expect(at).toEqual([...at].sort((a, b) => a - b))
  expect(form).not.toMatch(/layout|note/i)
})

it('a review without a client says so in the list', () => {
  const item = { id: ID, text: 'Good.', meta: 'Anna', shown: true }
  expect(renderToStaticMarkup(<ReviewList items={[{ ...item, client: null }]} />)).toContain('No client')
  expect(renderToStaticMarkup(<ReviewList items={[{ ...item, client: 'Anna Example' }]} />)).not.toContain('No client')
})
