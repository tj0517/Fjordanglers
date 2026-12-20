import { CalendarScreen } from '@fa/ui/cms/screens/calendar-screen'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }> }>(async ({ params }) => <CalendarScreen links={panelLinks()} {...await params} />)
