import { NewSectionScreen } from '@fa/ui/cms/screens/new-section-screen'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }>; searchParams: Promise<{ type?: string }> }>(async ({ params, searchParams }) => (
  <NewSectionScreen links={panelLinks()} {...await params} type={(await searchParams).type} />
))
