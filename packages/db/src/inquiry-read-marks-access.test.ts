/**
 * FA-A.23 — what each person has read is server-only: no session (anonymous, an angler, a guide, staff,
 * an admin) reads or writes the marks, not even its own. The service key does.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createTestInquiries } from './testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'

type Db = SupabaseClient<Database>
const PERMISSION_DENIED = '42501'
const NOW = '2026-12-20T10:00:00+00:00'

const client = (key: string | undefined): Db => createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, key!, { auth: { autoRefreshToken: false, persistSession: false } },
)
const svc = client(process.env.SUPABASE_SERVICE_ROLE_KEY)
const must = ({ error }: { error: { message: string } | null }) => { if (error != null) throw new Error(error.message) }

let guide: RoleTestUser
let inquiry: Awaited<ReturnType<typeof createTestInquiries>>
beforeAll(async () => {
  guide = await createRoleTestUser('guide')
  inquiry = await createTestInquiries([{}])
})
afterAll(async () => {
  await inquiry.remove()
  await guide.remove()
})

describe('inquiry_read_starts and inquiry_read_marks', () => {
  it.each<[string, () => { email: string; password: string } | null]>([
    ['an anonymous visitor', () => null],
    ['an angler', () => ({ email: 'angler@seed.test', password: 'seed-angler-password-2026' })],
    ['a guide', () => guide],
    ['a staff session', () => ({ email: 'staff@seed.test', password: 'seed-staff-password-2026' })],
    ['an admin session', () => ({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })],
  ])('RED: %s is refused every read and write of its own rows', async (_who, login) => {
    const c = client(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    const account = login()
    let me = '00000000-0000-4000-8000-000000000000'
    if (account != null) {
      const { data, error } = await c.auth.signInWithPassword({ email: account.email, password: account.password })
      if (error != null) throw new Error(`sign-in failed for test account: ${error.message}`)
      me = data.user.id
    }
    const mark = { inquiry_id: inquiry.ids[0], user_id: me, seen_through: NOW }
    const tries = await Promise.all([
      c.from('inquiry_read_starts').select('user_id'),
      c.from('inquiry_read_starts').insert({ user_id: me }),
      c.from('inquiry_read_starts').update({ started_at: NOW }).eq('user_id', me),
      c.from('inquiry_read_starts').delete().eq('user_id', me),
      c.from('inquiry_read_marks').select('user_id'),
      c.from('inquiry_read_marks').insert(mark),
      c.from('inquiry_read_marks').update({ seen_through: NOW }).eq('user_id', me),
      c.from('inquiry_read_marks').delete().eq('user_id', me),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(8).fill(PERMISSION_DENIED))
  })

  it('the service key writes both; they go with the inquiry and with the person', async () => {
    const person = await createRoleTestUser('guide')
    const passing = await createTestInquiries([{}])
    const marks = () => svc.from('inquiry_read_marks').select('inquiry_id').eq('user_id', person.id).order('inquiry_id')
    must(await svc.from('inquiry_read_starts').insert({ user_id: person.id }))
    must(await svc.from('inquiry_read_marks').insert([inquiry.ids[0], passing.ids[0]].map(id => ({
      inquiry_id: id, user_id: person.id, seen_through: NOW,
    }))))
    await passing.remove()
    expect((await marks()).data).toEqual([{ inquiry_id: inquiry.ids[0] }])
    await person.remove()
    expect((await marks()).data).toEqual([])
    expect((await svc.from('inquiry_read_starts').select('user_id').eq('user_id', person.id)).data).toEqual([])
  })
})
