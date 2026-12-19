'use server'

import { revalidatePath } from 'next/cache'
import { requireGuide } from '@/lib/auth/guards'
import { createServiceClient } from '@/lib/supabase/server'

type ActionResult = { success: true } | { success: false; error: string }

/**
 * FA-M.09 (tj D2 a): a busy day carries its source — `manual` (written here) or `calendar` (written
 * only by the calendar sync). These actions touch `manual` rows only. A day busy in the guide's
 * connected calendar cannot be unblocked here (tj D2 follow-up b): the action refuses and says why.
 */
const CALENDAR_BUSY_ONE =
  'This day is busy in your connected calendar, so it stays blocked. Free it in your calendar — FjordAnglers picks that up at the next sync.'
const calendarBusyMany = (n: number) =>
  `${n} of these days are busy in your connected calendar, so nothing was unblocked. Free them in your calendar, or unselect them and try again.`

/**
 * Mark dates as unavailable/blocked (insert) or remove block (delete).
 * Dates are ISO strings: 'YYYY-MM-DD'.
 * Default state is available — only blocked dates are stored.
 */
export async function setAvailability(
  dates: string[],
  blocked: boolean,
): Promise<ActionResult> {
  if (dates.length === 0) return { success: true }

  const { guide } = await requireGuide()

  const svc = createServiceClient()

  if (blocked) {
    const { error } = await svc
      .from('guide_unavailable_dates')
      .upsert(
        dates.map(d => ({ guide_id: guide.id, date: d, source: 'manual' })),
        { onConflict: 'guide_id,date,source', ignoreDuplicates: true },
      )
    if (error != null) return { success: false, error: error.message }
  } else {
    const { data: calendarBusy, error: readError } = await svc
      .from('guide_unavailable_dates')
      .select('date')
      .eq('guide_id', guide.id)
      .eq('source', 'calendar')
      .in('date', dates)
    if (readError != null) return { success: false, error: readError.message }
    const busy = calendarBusy ?? []
    if (busy.length > 0) {
      return { success: false, error: dates.length === 1 ? CALENDAR_BUSY_ONE : calendarBusyMany(busy.length) }
    }

    const { error } = await svc
      .from('guide_unavailable_dates')
      .delete()
      .eq('guide_id', guide.id)
      .eq('source', 'manual')
      .in('date', dates)
    if (error != null) return { success: false, error: error.message }
  }

  revalidatePath('/dashboard/calendar')
  return { success: true }
}
