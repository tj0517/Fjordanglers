import { WaterScreen } from '@fa/ui/cms/screens/water-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/pages/<id>/waters/<waterId>: one water's name, description, photos and guides. */
export default async function WaterPage({ params }: { params: Promise<{ id: string; waterId: string }> }) {
  await requireAdminPage()
  return <WaterScreen links={OLD_PANEL_LINKS} {...await params} />
}
