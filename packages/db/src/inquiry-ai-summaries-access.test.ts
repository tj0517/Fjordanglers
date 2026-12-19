/**
 * FA-A.21 — `inquiry_ai_summaries` is server-only: no session (anonymous, the angler who owns the
 * inquiry, the guide assigned to it, an admin) reads, writes or starts a pass. The service key does.
 * Same stack and account rules as inquiry-events-access.test.ts; rows under the `fa21-` prefix.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

type Db = SupabaseClient<Database>

const INQUIRY     = 'fa210000-0000-4000-8000-000000000001'
const GUIDE       = 'fa210000-0000-4000-8000-00000000000a'
const GUIDE_LOGIN = { email: 'fa21-guide@seed.test', password: 'fa21-test-password-2026' }
const PERMISSION_DENIED = '42501'

const client = (key: string | undefined): Db => createSupabaseClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, key!, { auth: { autoRefreshToken: false, persistSession: false } },
)
const svc = client(process.env.SUPABASE_SERVICE_ROLE_KEY)
const anon = () => client(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
async function signedIn(login: { email: string; password: string }): Promise<Db> {
  const c = anon()
  const { error } = await c.auth.signInWithPassword(login)
  if (error != null) throw new Error(`sign-in failed for test account: ${error.message}`)
  return c
}
async function sweep(): Promise<void> {
  await svc.from('inquiries').delete().eq('id', INQUIRY)
  await svc.from('guides').delete().eq('id', GUIDE)
  const { data } = await svc.auth.admin.listUsers({ perPage: 1000 })
  for (const u of data?.users ?? []) if (u.email === GUIDE_LOGIN.email) await svc.auth.admin.deleteUser(u.id)
}
const must = ({ error }: { error: { message: string } | null }) => { if (error != null) throw new Error(error.message) }

beforeAll(async () => {
  await sweep()
  const { data, error } = await svc.auth.admin.createUser({ ...GUIDE_LOGIN, email_confirm: true, app_metadata: { role: 'guide' } })
  if (error != null) throw new Error(error.message)
  must(await svc.from('guides').insert({ id: GUIDE, user_id: data.user.id, full_name: 'FA-A.21 Guide', country: 'Iceland', slug: 'fa21-guide' }))
  must(await svc.from('inquiries').insert({
    id: INQUIRY, angler_name: 'FA-A.21 test', angler_email: 'angler@seed.test', assigned_guide_id: GUIDE,
  }))
  must(await svc.from('inquiry_ai_summaries').insert({
    inquiry_id: INQUIRY, headline: 'Podsumowanie', details: {}, written_at: new Date().toISOString(), read_at: new Date().toISOString(),
  }))
})
afterAll(sweep)

describe('inquiry_ai_summaries', () => {
  it('the service key reads the row', async () => {
    const { data } = await svc.from('inquiry_ai_summaries').select('headline').eq('inquiry_id', INQUIRY)
    expect(data).toEqual([{ headline: 'Podsumowanie' }])
  })

  it.each([
    ['an anonymous visitor', null, false],
    ['the angler who owns the inquiry', { email: 'angler@seed.test', password: 'seed-angler-password-2026' }, true],
    ['the guide assigned to it', GUIDE_LOGIN, true],
    ['an admin session', { email: 'admin@seed.test', password: 'seed-admin-password-2026' }, null],
  ])('%s is refused: read, write and both functions', async (_who, login, seesInquiry) => {
    const c = login == null ? anon() : await signedIn(login)
    if (seesInquiry === true) {
      const { data } = await c.from('inquiries').select('id').eq('id', INQUIRY)
      expect(data).toHaveLength(1) // the refusal below is about the summary, not a wrong account
    }
    const tries = await Promise.all([
      c.from('inquiry_ai_summaries').select('headline').eq('inquiry_id', INQUIRY),
      c.from('inquiry_ai_summaries').update({ headline: 'x' }).eq('inquiry_id', INQUIRY),
      c.from('inquiry_ai_summaries').insert({ inquiry_id: INQUIRY }),
      c.rpc('inquiry_ai_begin', { p_inquiry_id: INQUIRY }),
      c.rpc('inquiry_ai_due', { p_limit: 10 }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(5).fill(PERMISSION_DENIED))
  })
})
