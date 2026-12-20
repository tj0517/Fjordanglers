/**
 * Who sees the Inquiries list (FA-A.22), against the real local Auth and database. The fake is Next's
 * request scope (a cookie jar); the list query is spied, not replaced.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/navigation', async original => ({
  ...await original<typeof import('next/navigation')>(), useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@fa/core/inquiries/list', async (original) => {
  const real = await original<typeof import('@fa/core/inquiries/list')>()
  return { ...real, listInquiries: vi.fn(real.listInquiries) }
})

import { listInquiries } from '@fa/core/inquiries/list'
import { signIn } from '@/actions/auth'
import PanelLayout from '@/app/(panel)/layout'
import InquiriesPage from '@/app/(panel)/inquiries/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const NAME = 'FA-A.22 access client'

let guide: RoleTestUser
let inquiry: Awaited<ReturnType<typeof createTestInquiries>>
beforeAll(async () => {
  guide = await createRoleTestUser('guide')
  inquiry = await createTestInquiries([{ row: { angler_name: NAME } }])
})
afterAll(async () => {
  await guide.remove()
  await inquiry.remove()
})
beforeEach(() => { jar.clear() })
afterEach(() => { vi.mocked(listInquiries).mockClear() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
const page = async () => renderToStaticMarkup(await InquiriesPage({}))

describe('RED: nobody else sees the list, and it is not even queried', () => {
  it.each([['a guide', () => guide], ['an angler', () => ANGLER]])('%s', async (_who, account) => {
    await signInAs(account())
    expect(await page()).toBe('')
    const screen = renderToStaticMarkup(await PanelLayout({ children: await InquiriesPage({}) }))
    expect(screen).toContain('No access')
    expect(screen).not.toContain(NAME)
    expect(listInquiries).not.toHaveBeenCalled()
  })

  it('an anonymous visitor', async () => {
    expect(await page()).toBe('')
    await expect(PanelLayout({ children: null })).rejects.toThrow('NEXT_REDIRECT')
    expect(listInquiries).not.toHaveBeenCalled()
  })
})

it.each([['admin', ADMIN], ['staff', STAFF]])('%s sees the list', async (_role, account) => {
  await signInAs(account)
  expect(await page()).toContain(NAME)
})

it('a failed read is an error, not "No inquiries"', async () => {
  await signInAs(STAFF)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  // The real query against a database that does not answer.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const real = vi.mocked(listInquiries).getMockImplementation()!
  vi.mocked(listInquiries).mockImplementationOnce(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:9'
    try { return await real(STAFF_ID) } finally { process.env.NEXT_PUBLIC_SUPABASE_URL = url }
  })
  const html = await page()
  expect(html).toContain('role="alert"')
  expect(html).toContain('Inquiries could not be loaded')
  expect(html).not.toContain('No inquiries')
  expect(log).toHaveBeenCalled()
  log.mockRestore()
})
