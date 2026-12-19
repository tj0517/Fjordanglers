import { HubSettingsScreen } from '@fa/ui/cms/screens/hub-settings-screen'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ slug: string }> }>(async ({ params }) => <HubSettingsScreen links={panelLinks()} {...await params} />)
