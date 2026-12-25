/**
 * Who may see Numbers (FA-A.28), against the real local Auth and database. The fakes are Next's request
 * scope; the data layer (readNumbers and the service-role client) is spied, not replaced.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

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
  usePathname: () => '/numbers',
}))
vi.mock('@fa/core/numbers/read', async (original) => {
  const real = await original<typeof import('@fa/core/numbers/read')>()
  return { ...real, readNumbers: vi.fn(real.readNumbers) }
})
vi.mock('@fa/db/server', async (original) => {
  const real = await original<typeof import('@fa/db/server')>()
  return { ...real, createServiceClient: vi.fn(real.createServiceClient) }
})

import { readNumbers } from '@fa/core/numbers/read'
import { createServiceClient } from '@fa/db/server'
import { signIn } from '@/actions/auth'
import PanelLayout from '@/app/(panel)/layout'
import NumbersPage from '@/app/(panel)/numbers/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const QUERY = { searchParams: Promise.resolve({ period: 'all_time' }) }

beforeEach(() => { jar.clear(); vi.clearAllMocks() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
  vi.clearAllMocks()
}

describe('RED: staff@seed.test', () => {
  beforeEach(() => signInAs(STAFF))

  it('on /numbers sees "No access", and the data layer is called zero times', async () => {
    const page = await NumbersPage(QUERY)
    // Before the layout is drawn: its menu reads the number beside "Today" for everyone of the team (FA-A.42).
    expect(createServiceClient).not.toHaveBeenCalled()
    const screen = renderToStaticMarkup(await PanelLayout({ children: page }))
    expect(renderToStaticMarkup(page)).toContain('No access')
    expect(screen).not.toContain('Funnel')
    expect(readNumbers).not.toHaveBeenCalled()
  })

  it('calling readNumbers itself is refused before any query', async () => {
    await expect(readNumbers({ period: 'all_time' })).rejects.toThrow('admin role required')
    expect(createServiceClient).not.toHaveBeenCalled()
  })
})

describe('RED: no owner', () => {
  it('without a session readNumbers is refused, and nothing is read', async () => {
    await expect(readNumbers({ period: 'all_time' })).rejects.toThrow('Not authenticated')
    expect(createServiceClient).not.toHaveBeenCalled()
  })

  it('an angler gets nothing from the page, and readNumbers is refused', async () => {
    await signInAs(ANGLER)
    expect(renderToStaticMarkup(await NumbersPage(QUERY))).toBe('')
    await expect(readNumbers({ period: 'all_time' })).rejects.toThrow('admin role required')
    expect(createServiceClient).not.toHaveBeenCalled()
  })
})

describe('admin@seed.test (the owner)', () => {
  it('sees the funnel', async () => {
    await signInAs(ADMIN)
    const html = renderToStaticMarkup(await NumbersPage(QUERY))
    expect(html).toContain('Conversion from previous stage')
    expect(html).not.toContain('No access')
    expect(readNumbers).toHaveBeenCalledTimes(1)
    expect(createServiceClient).toHaveBeenCalled()
  })
})
