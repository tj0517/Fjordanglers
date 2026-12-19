import { WatersScreen } from '@fa/ui/cms/screens/waters-screen'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }> }>(async ({ params }) => <WatersScreen links={panelLinks()} {...await params} />)
