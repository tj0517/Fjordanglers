/**
 * FA-1.93 / FA-M.08 — self sign-up only ever creates an angler (a "guide" or "admin" in the
 * request is ignored), and the dashboard never creates a guide listing — against the real local
 * stack. Granting guide is now only done by redeeming an invite (guide-accounts.test.ts); the
 * admin's manual linkGuideAccount was removed in FA-M.08 (tj decision D6).
 *
 * Mocked: next/cache (no request store), @/lib/email and @fa/core/stripe/client (their modules
 * need keys we do not have locally and are irrelevant here), and @fa/db/server —
 * createClient() returns a real supabase-js client, createServiceClient() a real service client.
 * Throw-away users live under the `fa193-signup-` prefix and are deleted (with any guides row) in afterAll.
 */

import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@fa/db/database.types'

const h = vi.hoisted(() => ({ sessionClient: null as unknown }))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag:  vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))
vi.mock('@/lib/email', () => ({ sendPasswordResetEmail: vi.fn() }))
vi.mock('@fa/core/stripe/client', () => ({ createStripeClient: () => ({}) }))

vi.mock('@fa/db/server', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  return {
    createClient: vi.fn(async () => h.sessionClient),
    createServiceClient: vi.fn(() =>
      createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
      }),
    ),
  }
})

import { signUp } from '@/actions/auth'

type Db = SupabaseClient<Database>

const PREFIX   = 'fa193-signup-'
const PASSWORD = 'fa193-test-password-2026'

function svc(): Db {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

function anonClient(): Db {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

async function sweep() {
  // A dashboard visit on old code inserts a row for the role-only account; remove it too.
  const { data: users } = await svc().auth.admin.listUsers({ perPage: 1000 })
  const ids = users.users.filter(u => u.email?.startsWith(PREFIX)).map(u => u.id)
  if (ids.length > 0) await svc().from('guides').delete().in('user_id', ids)
  const { data } = await svc().auth.admin.listUsers({ perPage: 1000 })
  for (const u of data.users) {
    if (u.email?.startsWith(PREFIX)) await svc().auth.admin.deleteUser(u.id)
  }
}

async function profileOf(email: string): Promise<{ id: string; role: string } | null> {
  const { data } = await svc().auth.admin.listUsers({ perPage: 1000 })
  const user = data.users.find(u => u.email === email)
  if (user == null) return null
  const { data: row } = await svc().from('profiles').select('id, role').eq('id', user.id).maybeSingle()
  return row
}

beforeAll(sweep)
afterAll(sweep)

/**
 * A server action is a public endpoint: a crafted request can send any arguments, including a
 * fourth "role" the current signature no longer has. This is how such a request looks to the code.
 */
const craftedSignUp = signUp as unknown as (
  fullName: string, email: string, password: string, role: string,
) => ReturnType<typeof signUp>

describe('self sign-up creates only anglers (FA-M.08)', () => {
  it('a sign-up that sends role "guide" → an angler profile and no guides row', async () => {
    h.sessionClient = anonClient()
    const email = `${PREFIX}guide@seed.test`

    const res = await craftedSignUp('FA-M.08 Would-be Guide', email, PASSWORD, 'guide')

    expect(res).toEqual({ success: true })
    const profile = await profileOf(email)
    expect(profile?.role).toBe('angler')
    const { count } = await svc().from('guides').select('id', { count: 'exact', head: true }).eq('user_id', profile!.id)
    expect(count).toBe(0)
  })

  it('signUp with no role → an angler profile', async () => {
    h.sessionClient = anonClient()
    const email = `${PREFIX}angler@seed.test`

    const res = await signUp('FA-1.93 Angler', email, PASSWORD)

    expect(res).toEqual({ success: true })
    expect((await profileOf(email))?.role).toBe('angler')
  })

  it('a crafted request that passes role "admin" → an angler profile (server actions are publicly addressable)', async () => {
    h.sessionClient = anonClient()
    const email = `${PREFIX}hostile@seed.test`
    const hostile: string = 'admin'

    const res = await craftedSignUp('FA-1.93 Hostile', email, PASSWORD, hostile)

    expect(res).toEqual({ success: true })
    expect((await profileOf(email))?.role).toBe('angler')
  })
})

describe('the dashboard never creates a guide listing (FA-M.08)', () => {
  it('a user with role guide and no guides row gets no new row on a dashboard visit', async () => {
    const email = `${PREFIX}roleonly@seed.test`
    const { data: made, error } = await svc().auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
    expect(error).toBeNull()
    const userId = made.user!.id
    // How 6 prod accounts look today: role guide, no listing (audit FA-M.02 §5).
    await svc().from('profiles').update({ role: 'guide' }).eq('id', userId)
    const session = anonClient()
    expect((await session.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull()
    h.sessionClient = session

    const { default: DashboardLayout } = await import('@/app/dashboard/layout')
    await DashboardLayout({ children: null })

    const { count } = await svc().from('guides').select('id', { count: 'exact', head: true }).eq('user_id', userId)
    expect(count).toBe(0)
  })
})
