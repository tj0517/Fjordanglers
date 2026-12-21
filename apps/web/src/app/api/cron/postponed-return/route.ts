/**
 * GET /api/cron/postponed-return — FA-A.25. Every morning: each inquiry postponed until today or earlier
 * (Europe/Warsaw) goes back to the phase it was postponed from, with a `status.changed` event by the system.
 *
 * Vercel Cron: "0 5 * * *" — 06:00 CET in winter, 07:00 CEST in summer (Vercel runs crons in UTC).
 * `Authorization: Bearer <CRON_SECRET>`, like offer-sla. The logic is in @fa/core; the response and the
 * log carry counts only.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@fa/db/server'
import { returnDuePostponed } from '@fa/core/inquiries/postponed-return'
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
    const result = await returnDuePostponed(createServiceClient())
    console.log('[postponed-return cron]', JSON.stringify(result))
    return NextResponse.json(result, { status: result.failed > 0 ? 500 : 200 })
  } catch (err) {
    console.error('[postponed-return cron] failed:', err instanceof Error ? err.message : 'unknown error')
    return NextResponse.json({ error: 'postponed return failed' }, { status: 500 })
  }
}
