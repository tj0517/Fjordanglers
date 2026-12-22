import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { LogoutButton } from '@/components/logout-button'
import { NAV_COOKIE, PanelFrame } from '@/components/panel-nav'
import { getPanelAccess } from '@/lib/auth'

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const access = await getPanelAccess()

  if (access.kind === 'signed-out') redirect('/login')
  if (access.kind === 'no-access') return <NoAccess />

  // The menu folded to icons is remembered in a cookie, so the server draws it right the first time.
  const folded = (await cookies()).getAll().some(({ name, value }) => name === NAV_COOKIE && value === '1')
  return <PanelFrame name={access.name} role={access.role} folded={folded}>{children}</PanelFrame>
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
