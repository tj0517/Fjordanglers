import { NewSectionScreen } from '@fa/ui/cms/screens/new-section-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/pages/<id>/sections/new?type=<type>: a new section. */
export default async function NewSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ type?: string }>
}) {
  await requireAdminPage()
  const { type } = await searchParams
  return <NewSectionScreen links={OLD_PANEL_LINKS} {...await params} type={type} />
}
