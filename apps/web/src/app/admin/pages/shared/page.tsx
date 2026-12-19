import { SharedScreen } from '@fa/ui/cms/screens/shared-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/pages/shared: shared sections and the hubs' season calendars. */
export default async function SharedPage() {
  await requireAdminPage()
  return <SharedScreen links={OLD_PANEL_LINKS} />
}
