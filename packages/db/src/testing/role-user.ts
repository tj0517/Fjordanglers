/**
 * A throw-away account with a given role, for tests outside this package (the seed has no guide
 * login). Local stack only: the test setup aborts the run on any other database.
 */
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../database.types'

export interface RoleTestUser {
  id: string
  email: string
  password: string
  remove: () => Promise<void>
}

export async function createRoleTestUser(role: 'admin' | 'staff' | 'guide' | 'angler'): Promise<RoleTestUser> {
  const service = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
  const email = `role-${role}-${randomUUID()}@seed.test`
  const password = randomUUID()

  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true })
  if (error != null) throw new Error(`createRoleTestUser: ${error.message}`)
  const { id } = data.user
  const remove = async () => {
    const { error: failed } = await service.auth.admin.deleteUser(id)
    if (failed != null) throw new Error(`removing ${email}: ${failed.message}`)
  }

  // The sign-up trigger always makes an angler; only the service role may change that.
  const { data: rows, error: roleError } = await service.from('profiles').update({ role }).eq('id', id).select('role')
  if (roleError != null || rows.length !== 1) {
    await remove()
    throw new Error(`createRoleTestUser: role not set (${roleError?.message ?? 'no profile row'})`)
  }
  return { id, email, password, remove }
}
