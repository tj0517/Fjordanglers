/**
 * Admin access checks: the proxy, requireAdminPage() and every /admin page.
 *
 * No database: `@fa/db/server` is mocked. The signed-in session client answers the role read
 * from `role` below, and the service client records every table it is asked for — so a test
 * can prove that a page did not read anything for a session without the admin role.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NextRequest } from 'next/server'

// ── Mocks ─────────────────────────────────────────────────────────────────────

type Session = { user: { id: string } | null; role: string | null; roleReadFails?: boolean }

const state = vi.hoisted(() => ({
  session: { user: null, role: null } as { user: { id: string } | null; role: string | null; roleReadFails?: boolean },
  serviceTables: [] as string[],
  serviceClients: 0,
}))

function sessionClient() {
  const builder: Record<string, unknown> = {}
  for (const m of ['select', 'eq']) builder[m] = () => builder
  const answer = async () => {
    if (state.session.roleReadFails) throw new Error('profiles read failed')
    return { data: state.session.role == null ? null : { role: state.session.role }, error: null }
  }
  builder.single = answer
  builder.maybeSingle = answer
  return {
    auth: { getUser: async () => ({ data: { user: state.session.user }, error: null }) },
    from: () => builder,
  }
}

/** Service client that records reads and answers with a row carrying an e-mail address. */
function serviceClient() {
  state.serviceClients += 1
  const row = { id: 'x', angler_email: 'customer@example.com', email: 'customer@example.com' }
  const builder: Record<string, unknown> = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (resolve: (v: unknown) => void) => resolve({ data: [row], error: null, count: 1 })
      if (prop === 'single' || prop === 'maybeSingle') return async () => ({ data: row, error: null })
      return () => builder
    },
  })
  return {
    from: (table: string) => { state.serviceTables.push(table); return builder },
    rpc: (fn: string) => { state.serviceTables.push(`rpc:${fn}`); return builder },
    storage: { from: (b: string) => { state.serviceTables.push(`storage:${b}`); return builder } },
  }
}

vi.mock('@fa/db/server', () => ({
  createClient: async () => sessionClient(),
  createServiceClient: () => serviceClient(),
}))

vi.mock('next/navigation', async (orig) => ({
  ...(await orig<typeof import('next/navigation')>()),
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`) },
  notFound: () => { throw new Error('NOT_FOUND') },
}))

vi.mock('@fa/db/middleware', () => ({
  updateSession: async () => {
    const { NextResponse } = await import('next/server')
    return { supabaseResponse: NextResponse.next(), user: state.session.user, supabase: sessionClient() }
  },
}))

function signIn(session: Session) {
  state.session = session
}

const ANGLER: Session = { user: { id: 'angler-1' }, role: 'angler' }
const GUIDE: Session = { user: { id: 'guide-1' }, role: 'guide' }
const STAFF: Session = { user: { id: 'staff-1' }, role: 'staff' }
const ADMIN: Session = { user: { id: 'admin-1' }, role: 'admin' }
const ANON: Session = { user: null, role: null }

beforeEach(() => {
  state.serviceTables = []
  state.serviceClients = 0
  signIn(ANON)
})

// ── requireAdminPage ──────────────────────────────────────────────────────────

describe('requireAdminPage', () => {
  it('no session → /login', async () => {
    const { requireAdminPage } = await import('../admin-page')
    await expect(requireAdminPage()).rejects.toThrow('REDIRECT:/login?next=/admin')
  })

  it.each([['angler', ANGLER], ['guide', GUIDE], ['staff', STAFF], ['no profile row', { user: { id: 'u' }, role: null }]])(
    '%s → /',
    async (_label, session) => {
      signIn(session)
      const { requireAdminPage } = await import('../admin-page')
      await expect(requireAdminPage()).rejects.toThrow('REDIRECT:/')
    },
  )

  it('role read fails → / (fails closed)', async () => {
    signIn({ user: { id: 'u' }, role: 'admin', roleReadFails: true })
    const { requireAdminPage } = await import('../admin-page')
    await expect(requireAdminPage()).rejects.toThrow('REDIRECT:/')
  })

  it('admin → passes with the user id', async () => {
    signIn(ADMIN)
    const { requireAdminPage } = await import('../admin-page')
    await expect(requireAdminPage()).resolves.toEqual({ userId: 'admin-1' })
  })
})

// ── proxy ─────────────────────────────────────────────────────────────────────

describe('proxy — /admin', () => {
  const req = (path: string, headers: Record<string, string> = {}) =>
    new NextRequest(new URL(path, 'https://fjordanglers.test'), { headers })

  it.each(['/admin', '/admin/inquiries', '/admin/finances', '/admin/guides/abc/edit'])(
    'angler on %s → redirect to /',
    async (path) => {
      signIn(ANGLER)
      const { proxy } = await import('@/proxy')
      const res = await proxy(req(path))
      expect(res.status).toBe(307)
      expect(new URL(res.headers.get('location')!).pathname).toBe('/')
    },
  )

  it('angler with an RSC request header → still redirected', async () => {
    signIn(ANGLER)
    const { proxy } = await import('@/proxy')
    const res = await proxy(req('/admin/inquiries', { RSC: '1', 'Next-Router-State-Tree': '%5B%5D' }))
    expect(res.status).toBe(307)
    expect(new URL(res.headers.get('location')!).pathname).toBe('/')
  })

  it.each([['guide', GUIDE], ['staff', STAFF]])('%s → redirect to /', async (_label, session) => {
    signIn(session)
    const { proxy } = await import('@/proxy')
    const res = await proxy(req('/admin/inquiries'))
    expect(new URL(res.headers.get('location')!).pathname).toBe('/')
  })

  it('role read fails → redirect to / (fails closed)', async () => {
    signIn({ user: { id: 'u' }, role: 'admin', roleReadFails: true })
    const { proxy } = await import('@/proxy')
    const res = await proxy(req('/admin/inquiries'))
    expect(new URL(res.headers.get('location')!).pathname).toBe('/')
  })

  it('no session → /login?next=<path>', async () => {
    const { proxy } = await import('@/proxy')
    const res = await proxy(req('/admin/finances'))
    const loc = new URL(res.headers.get('location')!)
    expect(loc.pathname).toBe('/login')
    expect(loc.searchParams.get('next')).toBe('/admin/finances')
  })

  it('admin → passes through', async () => {
    signIn(ADMIN)
    const { proxy } = await import('@/proxy')
    const res = await proxy(req('/admin/inquiries'))
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.get('x-middleware-next')).toBe('1')
  })

  it('angler on a public page → untouched', async () => {
    signIn(ANGLER)
    const { proxy } = await import('@/proxy')
    const res = await proxy(req('/trips'))
    expect(res.headers.get('location')).toBeNull()
  })

  it('Supabase env missing → /admin answers 404, public pages pass through', async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    try {
      const { proxy } = await import('@/proxy')
      expect((await proxy(req('/admin/inquiries'))).status).toBe(404)
      expect((await proxy(req('/'))).headers.get('x-middleware-next')).toBe('1')
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = url
    }
  })
})

// ── Every /admin page ─────────────────────────────────────────────────────────

const ADMIN_DIR = resolve(__dirname, '../../../app/admin')

function adminPages(dir = ADMIN_DIR): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return adminPages(p)
    return name === 'page.tsx' ? [p] : []
  })
}

/** Body of `export ... function <name>` from its opening brace on, comments and blank lines dropped. */
function firstStatement(src: string, header: RegExp): string | null {
  const m = header.exec(src)
  if (m == null) return null
  let i = src.indexOf('(', m.index)
  for (let depth = 0; ; i++) {
    if (src[i] === '(') depth++
    else if (src[i] === ')' && --depth === 0) break
  }
  const open = src.indexOf('{', i)
  const rest = src.slice(open + 1).split('\n').map(l => l.trim()).filter(l => l !== '' && !l.startsWith('//'))
  return rest[0] ?? null
}

const PAGES = adminPages().map(p => relative(ADMIN_DIR, p)).sort()

const params = {
  params: Promise.resolve({ id: '00000000-0000-0000-0000-000000000000', slug: 'iceland', sectionId: 's', waterId: 'w' }),
  searchParams: Promise.resolve({}),
}

describe('every /admin page checks the role first', () => {
  it('finds the admin pages', () => {
    expect(PAGES.length).toBeGreaterThanOrEqual(43)
  })

  it.each(PAGES)('%s — first statement of the page (and of generateMetadata) is the check', (page) => {
    const src = readFileSync(join(ADMIN_DIR, page), 'utf-8')
    expect(firstStatement(src, /export default (async )?function/)).toBe('await requireAdminPage()')
    if (/export async function generateMetadata/.test(src)) {
      expect(firstStatement(src, /export async function generateMetadata/)).toBe('await requireAdminPage()')
    }
  })

  it('the layout checks too', () => {
    const src = readFileSync(join(ADMIN_DIR, 'layout.tsx'), 'utf-8')
    expect(firstStatement(src, /export default (async )?function/)).toBe('await requireAdminPage()')
  })

  it.each(['inquiries/page.tsx', 'finances/page.tsx', 'guides/page.tsx', 'page.tsx', 'guides/[id]/edit/page.tsx'])(
    '%s — angler and staff sessions: redirected, no service-role read',
    async (page) => {
      const mod = await import(/* @vite-ignore */ join(ADMIN_DIR, page)) as {
        default: (p: typeof params) => Promise<unknown>
        generateMetadata?: (p: typeof params) => Promise<unknown>
      }
      for (const session of [ANGLER, STAFF]) {
        signIn(session)
        await expect(mod.default(params)).rejects.toThrow('REDIRECT:/')
        if (mod.generateMetadata) await expect(mod.generateMetadata(params)).rejects.toThrow('REDIRECT:/')
      }
      expect(state.serviceClients).toBe(0)
      expect(state.serviceTables).toEqual([])
    },
  )

  it('inquiries/page.tsx — harness check: an admin session does reach the service client', async () => {
    // Sanity check of the harness itself: an admin session reaches the service client, so the
    // zero above is the guard's doing, not a mock that never answers.
    signIn(ADMIN)
    const mod = await import(/* @vite-ignore */ join(ADMIN_DIR, 'inquiries/page.tsx')) as {
      default: (p: typeof params) => Promise<unknown>
    }
    await mod.default(params).catch(() => undefined)
    expect(state.serviceTables).toContain('inquiries')
  })
})
