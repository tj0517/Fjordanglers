/**
 * TEST ONLY — a client signed in as one of the seed accounts (`supabase/seed.sql`), the way a
 * browser is: the anon key plus that person's session. For tests that need the real Auth and the
 * real policies, e.g. an upload from the browser. Local stack only: the seed accounts exist nowhere else.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../database.types'

export type SeedAccount = 'admin' | 'staff' | 'angler'

const sessions = new Map<SeedAccount, SupabaseClient<Database>>()

export async function seedSessionClient(who: SeedAccount): Promise<SupabaseClient<Database>> {
  const existing = sessions.get(who)
  if (existing != null) return existing
  const client = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await client.auth.signInWithPassword({ email: `${who}@seed.test`, password: `seed-${who}-password-2026` })
  if (error != null) throw new Error(`seed sign-in failed for ${who}: ${error.message}`)
  sessions.set(who, client)
  return client
}
