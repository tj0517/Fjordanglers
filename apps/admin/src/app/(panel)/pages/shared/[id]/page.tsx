import { SharedSectionScreen } from '@fa/ui/cms/screens/shared-section-screen'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }> }>(async ({ params }) => <SharedSectionScreen links={panelLinks()} {...await params} />)
