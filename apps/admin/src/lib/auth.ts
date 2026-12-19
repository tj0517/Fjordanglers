import { cache } from 'react'
import { isAdminRequest } from '@fa/db/auth/guards'
import { createClient } from '@fa/db/server'

export type PanelAccess = { kind: 'signed-out' } | { kind: 'no-access' } | { kind: 'admin'; name: string }

/**
 * Who is asking, read from Supabase Auth and `profiles.role` once per request.
 *
 * The layout decides between the menu and "No access" with it, and every page asks too, through
 * adminPage(): Next does not run a page inside its layout, so each checks for itself.
 */
export const getPanelAccess = cache(async (): Promise<PanelAccess> => {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user == null) return { kind: 'signed-out' }
  if (!(await isAdminRequest())) return { kind: 'no-access' }

  const fullName: unknown = user.user_metadata.full_name
  return { kind: 'admin', name: typeof fullName === 'string' && fullName !== '' ? fullName : (user.email ?? '') }
})
