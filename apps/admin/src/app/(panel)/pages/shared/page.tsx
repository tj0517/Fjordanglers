import { SharedScreen } from '@fa/ui/cms/screens/shared-screen'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage(() => <SharedScreen links={panelLinks()} />)
