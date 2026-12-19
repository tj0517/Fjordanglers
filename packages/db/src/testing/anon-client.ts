/**
 * A plain anon-key client for tests: real PostgREST and Auth, RLS applied, no cookies. Sign in on it
 * to act as a seed account. Lets a test outside this package reach the local stack without importing
 * `@supabase/*` itself.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../database.types'

export type AnonTestClient = SupabaseClient<Database>

export function createAnonTestClient(): AnonTestClient {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}
