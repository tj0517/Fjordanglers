import { WatersScreen } from '@fa/ui/cms/screens/waters-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/pages/<id>/waters: the waters on the page's water map. */
export default async function WatersPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()
  return <WatersScreen links={OLD_PANEL_LINKS} {...await params} />
}
