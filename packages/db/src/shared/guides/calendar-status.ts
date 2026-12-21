/**
 * Whether the site can take a calendar link now (FA-A.16, tj 2026-12-21). The key that seals calendar
 * links (`CALENDAR_LINK_KEY`) lives only on the site, so the panel asks before it issues a link.
 */
import { z } from 'zod'

export const CALENDAR_STATUS_PATH = '/api/calendar-connect-status'

export const calendarStatusResponseSchema = z.strictObject({ available: z.boolean() })
