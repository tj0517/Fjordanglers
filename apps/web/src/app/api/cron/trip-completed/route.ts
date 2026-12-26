/**
 * GET /api/cron/trip-completed — FA-A.29. Daily: every Paid trip whose confirmed end date is before
 * today (Europe/Warsaw) becomes Completed through transition(), actor system, source cron. A trip
 * without dates confirmed by a person is never touched. A second run the same day changes nothing.
 *
 * It also removes files an inquiry deleted lately left behind (FA-A.38), when storage did not answer then.
 *
 * Vercel Cron with `Authorization: Bearer <CRON_SECRET>`, like inquiry-ai. The response and the log
 * carry counts only.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@fa/db/server'
import { completeFinishedTrips } from '@fa/core/inquiries/care-write'
import { sweepDeletedFiles } from '@fa/core/inquiries/delete-inquiry'
import { env } from '@/lib/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<NextResponse> {
  const secret = env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || !auth || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await completeFinishedTrips(createServiceClient())
    // The trips are done: a failure here is only logged, the next night tries again.
    await sweepDeletedFiles(createServiceClient()).then(({ deleted, files }) => {
      if (files > 0) console.log('[trip-completed cron] files of deleted inquiries removed:', files, 'inquiries:', deleted)
    }, (err: unknown) => console.error('[trip-completed cron] files of deleted inquiries:', err instanceof Error ? err.message : 'unknown error'))
    if (result.due > 0) console.log('[trip-completed cron]', JSON.stringify(result))
    return NextResponse.json(result)
  } catch (err) {
    console.error('[trip-completed cron] failed:', err instanceof Error ? err.message : 'unknown error')
    return NextResponse.json({ error: 'trip completion failed' }, { status: 500 })
  }
}
