import { HubSettingsScreen } from '@fa/ui/cms/screens/hub-settings-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/hubs/<slug>: a hub's name, months and species. */
export default async function HubSettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdminPage()
  return <HubSettingsScreen links={OLD_PANEL_LINKS} {...await params} />
}
