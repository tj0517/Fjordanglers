import { SectionScreen } from '@fa/ui/cms/screens/section-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/pages/<id>/sections/<sectionId>: one section's background, visibility and content. */
export default async function SectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; sectionId: string }>
  searchParams: Promise<{ added?: string }>
}) {
  await requireAdminPage()
  const { added } = await searchParams
  return <SectionScreen links={OLD_PANEL_LINKS} {...await params} added={added} />
}
