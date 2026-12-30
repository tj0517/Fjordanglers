/**
 * One guide's calendar for "Ask guide" (FA-A.46): the busy days from today on and where each comes from.
 * The table and the sync are FA-M.09's; nothing is written here.
 *
 * SERVER-ONLY (the service client), and it does not check who is calling: the caller runs its guard first.
 */
import { createServiceClient } from '../server'
import { availabilityWindow } from '../shared/availability-window'
import { calendarStatusByGuide } from './app-access'

export interface GuideCalendar {
  today: string
  /** 'YYYY-MM-DD', sorted: blocked by the guide in the app, busy in their connected calendar, or both. */
  busy:  { date: string; byGuide: boolean; inCalendar: boolean }[]
  /** `none`: no calendar that was ever read. `stale`: one that is no longer read. */
  sync:  'ok' | 'stale' | 'none'
  /** Day of the last read of the connected calendar. */
  readOn: string | null
}

export async function readGuideCalendar(guideId: string): Promise<GuideCalendar> {
  const { from, to } = availabilityWindow(730)
  const [{ data, error }, statuses] = await Promise.all([
    createServiceClient().from('guide_unavailable_dates').select('date, source')
      .eq('guide_id', guideId).gte('date', from).lte('date', to).order('date').order('source'),
    calendarStatusByGuide([guideId]),
  ])
  if (error != null) throw new Error(`busy days read failed: ${error.message}`)
  const busy = new Map<string, GuideCalendar['busy'][number]>()
  for (const { date, source } of data) {
    const day = busy.get(date) ?? { date, byGuide: false, inCalendar: false }
    busy.set(date, source === 'calendar' ? { ...day, inCalendar: true } : { ...day, byGuide: true })
  }
  const status = statuses.get(guideId)
  return {
    today: from,
    busy:  [...busy.values()],
    sync:  status?.lastSyncedAt == null ? 'none' : status.status === 'ok' ? 'ok' : 'stale',
    readOn: status?.lastSyncedAt?.slice(0, 10) ?? null,
  }
}
