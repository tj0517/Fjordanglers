import { CalendarScreen } from '@fa/ui/cms/screens/calendar-screen'
import { requireAdminPage } from '@/lib/auth/admin-page'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

/** /admin/pages/shared/calendars/<id>: one season calendar. */
export default async function CalendarPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()
  return <CalendarScreen links={OLD_PANEL_LINKS} {...await params} />
}
