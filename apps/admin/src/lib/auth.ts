import { cache } from 'react'
import { isOwner, requireStaff, type StaffRole } from '@fa/db/auth/guards'
import { createClient } from '@fa/db/server'

/**
 * The guards for rendering: the person is asked about once per request, for the layout and the page
 * together (FA-A.43), and it is null instead of a throw, whatever went wrong.
 * An action calls requireStaff() / requireOwner() itself, so that it stops.
 */
export const staffCaller = cache(() => requireStaff().catch(() => null))
export async function ownerCaller(): Promise<{ userId: string } | null> {
  const caller = await staffCaller()
  return caller != null && isOwner(caller) ? caller : null
}

type PanelAccess = { kind: 'signed-out' } | { kind: 'no-access' } | { kind: 'member'; userId: string; role: StaffRole; name: string }

/** What the layout shows: sign-in, "No access" or the menu. Pages do not rely on it, see panel-page.tsx. */
export async function getPanelAccess(): Promise<PanelAccess> {
  const supabase = await createClient()
  const [{ data: { user } }, caller] = await Promise.all([supabase.auth.getUser(), staffCaller()])
  if (user == null) return { kind: 'signed-out' }
  if (caller == null) return { kind: 'no-access' }

  const fullName: unknown = user.user_metadata.full_name
  return { kind: 'member', userId: caller.userId, role: caller.role, name: typeof fullName === 'string' && fullName !== '' ? fullName : (user.email ?? '') }
}
