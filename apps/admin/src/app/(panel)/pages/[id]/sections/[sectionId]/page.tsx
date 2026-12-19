import { SectionScreen } from '@fa/ui/cms/screens/section-screen'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string; sectionId: string }>; searchParams: Promise<{ added?: string }> }>(async ({ params, searchParams }) => (
  <SectionScreen links={panelLinks()} {...await params} added={(await searchParams).added} />
))
