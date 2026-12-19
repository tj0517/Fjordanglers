/** A Supabase client of this database, as a type — for code outside this package that takes one as an argument. */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

export type DbClient = SupabaseClient<Database>
