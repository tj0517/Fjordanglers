import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { countToday } from '@fa/core/offers/offer-requests'
import { createServiceClient } from '@fa/db/server'
import { EveryAction } from '@/components/every-action'
import { LogoutButton } from '@/components/logout-button'
import { PanelFrame } from '@/components/panel-nav'
import { getPanelAccess } from '@/lib/auth'
import { panelLinks } from '@/lib/cms/panel-links'
import { GROUPS_COOKIE, NAV_COOKIE, openGroupsOf } from '@/lib/sections'

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const access = await getPanelAccess()

  if (access.kind === 'signed-out') redirect('/login')
  if (access.kind === 'no-access') return <NoAccess />

  // The menu folded to icons and its open groups are remembered in cookies, so the server draws it right the first time.
  const jar = (await cookies()).getAll()
  const folded = jar.some(({ name, value }) => name === NAV_COOKIE && value === '1')
  const openGroups = openGroupsOf(jar.find(({ name }) => name === GROUPS_COOKIE)?.value)
  return <PanelFrame name={access.name} role={access.role} folded={folded} openGroups={openGroups} today={todayOf(access.userId)} pages={panelLinks()}><EveryAction />{children}</PanelFrame>
}

/** The number beside "Today". The frame does not wait for it, and a failed read must not take the whole panel down. */
async function todayOf(userId: string): Promise<number | null> {
  try {
    return await countToday(createServiceClient(), userId)
  } catch (error) {
    console.error('[today] the number could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}

/** Signed in, but not one of the team: a message and a way out, no menu and no path. */
function NoAccess() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4">
      <h1 className="text-[22px] font-semibold text-primary">No access</h1>
      <LogoutButton className="min-h-11 px-3 text-muted hover:text-primary" />
    </main>
  )
}
