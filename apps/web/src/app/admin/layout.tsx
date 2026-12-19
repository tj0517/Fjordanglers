import { AdminSidenav } from '@/components/admin/sidenav'
import { requireAdminPage } from '@/lib/auth/admin-page'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Each page checks again on its own (requireAdminPage is cached per request).
  await requireAdminPage()

  return (
    <div className="min-h-screen lg:flex bg-background">
      <AdminSidenav />
      <main className="flex-1 min-w-0">
        {children}
      </main>
    </div>
  )
}
