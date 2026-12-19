import { SharedSectionScreen } from '@fa/ui/cms/screens/shared-section-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/pages/shared/<id>: one shared section. */
export default async function SharedSectionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()
  return <SharedSectionScreen links={OLD_PANEL_LINKS} {...await params} />
}
