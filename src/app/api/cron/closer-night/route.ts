/**
 * GET /api/cron/closer-night — Vercel Cron, every 5 minutes (FA-S.02).
 *
 * One pass of the Closer's night trigger: a new inquiry with a US/CA phone, created in the night
 * window (CLOSER_NIGHT_FROM_HOUR–CLOSER_NIGHT_TO_HOUR, CLOSER_NIGHT_TZ), with no human reply after
 * CLOSER_DELAY_MINUTES → the bot's first SMS. Outside the window the pass returns at once.
 * Does nothing while CLOSER_SMS_ENABLED is off (the default).
 *
 * Auth: Authorization: Bearer CRON_SECRET, as every cron here.
 */

import { NextRequest, NextResponse } from 'next/server'
import { env } from '@/lib/env'
import { closerNightSweep } from '@/lib/closer-runtime'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<NextResponse> {
  const secret = env.CRON_SECRET
  const auth   = req.headers.get('authorization')
  if (!secret || !auth || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const r = await closerNightSweep()
    if (r == null) return NextResponse.json({ enabled: false })
    return NextResponse.json({ enabled: true, started: r.started.length, skipped: r.skipped })
  } catch (err) {
    console.error('[cron/closer-night]', err)
    return NextResponse.json({ error: 'sweep failed' }, { status: 500 })
  }
}
