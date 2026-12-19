import { WaterScreen } from '@fa/ui/cms/screens/water-screen'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string; waterId: string }> }>(async ({ params }) => <WaterScreen links={panelLinks()} {...await params} />)
