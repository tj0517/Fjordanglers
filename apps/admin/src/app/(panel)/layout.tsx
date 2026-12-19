import { redirect } from 'next/navigation'
import { LogoutButton } from '@/components/logout-button'
import { PanelHeader, SectionLinks } from '@/components/panel-nav'
import { getPanelAccess } from '@/lib/auth'

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const access = await getPanelAccess()

  if (access.kind === 'signed-out') redirect('/login')
  if (access.kind === 'no-access') return <NoAccess />

  return (
    <div className="min-h-screen bg-background">
      <PanelHeader name={access.name} role={access.role} />
      <div className="lg:flex">
        <aside className="hidden lg:flex flex-col w-56 flex-shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] bg-primary">
          <SectionLinks role={access.role} />
        </aside>
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  )
}

function NoAccess() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-4 bg-background">
      <h1 className="text-foreground text-3xl font-bold f-display">No access</h1>
      <LogoutButton className="px-3 py-2 text-foreground/55 hover:text-foreground" />
    </main>
  )
}
