import { PageScreen } from '@fa/ui/cms/screens/page-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/pages/<id>: the page's fields, then its sections (shared with the new panel, FA-A.30). */
export default async function PagePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()
  return <PageScreen links={OLD_PANEL_LINKS} {...await params} />
}
