/**
 * GET /api/cron/trip-completed — FA-A.29. Daily: every Paid trip whose confirmed end date is before
 * today (Europe/Warsaw) becomes Completed through transition(), actor system, source cron. A trip
 * without dates confirmed by a person is never touched. A second run the same day changes nothing.
 *
 * Vercel Cron with `Authorization: Bearer <CRON_SECRET>`, like inquiry-ai. The response and the log
 * carry counts only.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@fa/db/server'
import { completeFinishedTrips } from '@fa/core/inquiries/care-write'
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
    if (result.due > 0) console.log('[trip-completed cron]', JSON.stringify(result))
    return NextResponse.json(result)
  } catch (err) {
    console.error('[trip-completed cron] failed:', err instanceof Error ? err.message : 'unknown error')
    return NextResponse.json({ error: 'trip completion failed' }, { status: 500 })
  }
}
