/**
 * GET /api/calendar-connect-status — the new panel (a separate deployment, without the calendar key)
 * asks whether calendar connecting works on the site before it issues a calendar link (FA-A.16).
 *
 * `Authorization: Bearer <PANEL_SITE_SECRET>`, as /api/deposit-link-off. The answer says only yes or
 * no: never why, never the key.
 */
import { calendarLinkKey } from '@/lib/calendar/link-crypto'
import { fromPanel, panelAnswer } from '@/lib/panel-request'

export const dynamic = 'force-dynamic'

export function GET(req: Request): Response {
  if (!fromPanel(req)) return panelAnswer(401, { error: 'Unauthorized' })
  return panelAnswer(200, { available: calendarLinkKey().ok })
}
