/**
 * Admin access check for server-rendered /admin pages.
 *
 * Every /admin page (and any generateMetadata that reads data) awaits this as its first
 * statement, in addition to the check in app/admin/layout.tsx and in the proxy. Each layer
 * stands on its own: a page never relies on another segment having run first.
 *
 * No session → /login?next=/admin. Signed in without the admin role → /. Fails closed: a
 * failed profile read counts as "not admin". Wrapped in React `cache()`, so the layout,
 * the page and its metadata share one check per request.
 *
 * Mutations keep using requireAdmin() from @fa/db/auth/guards (it throws instead of
 * redirecting).
 */

import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@fa/db/server'
import { isAdminUser } from '@fa/db/queries'

export const requireAdminPage = cache(async (): Promise<{ userId: string }> => {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (user == null) redirect('/login?next=/admin')

  let admin = false
  try {
    admin = await isAdminUser(supabase, user.id)
  } catch {
    admin = false
  }
  if (!admin) redirect('/')

  return { userId: user.id }
})
