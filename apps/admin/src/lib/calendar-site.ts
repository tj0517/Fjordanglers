import { panelSiteSecret } from '@fa/db/cms/shared-secret'
import { CALENDAR_STATUS_PATH, calendarStatusResponseSchema } from '@fa/db/shared/guides/calendar-status'
import { publicSiteUrl } from '@/lib/cms/public-site'

const TIMEOUT_MS = 10_000

/**
 * Asks the site, which holds the calendar key, whether it can take a calendar link now (FA-A.16,
 * tj 2026-12-21). `unknown` when the site cannot be asked or gives no clear answer: the caller issues
 * nothing then either. The secret goes only to the configured site, over https (or to this machine),
 * and never follows a redirect.
 */
export async function calendarConnectOnSite(): Promise<'available' | 'unavailable' | 'unknown'> {
  const secret = panelSiteSecret()
  if (secret == null) return 'unknown'
  const url = new URL(CALENDAR_STATUS_PATH, publicSiteUrl())
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return 'unknown'
  try {
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${secret}` },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) {
      console.error('[admin/calendar] the site answered', response.status)
      return 'unknown'
    }
    const parsed = calendarStatusResponseSchema.safeParse(await response.json().catch(() => null))
    if (!parsed.success) return 'unknown'
    return parsed.data.available ? 'available' : 'unavailable'
  } catch (error) {
    console.error('[admin/calendar] the site did not answer:', error instanceof Error ? error.name : 'error')
    return 'unknown'
  }
}
