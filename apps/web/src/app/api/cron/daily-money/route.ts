/**
 * GET /api/cron/daily-money — FA-A.40. Daily, after the ads sync: the exchange rate of every day that
 * has none yet, the Stripe fees that were not known when a deposit came in, the fees of payouts. A
 * second run the same day changes nothing.
 *
 * Vercel Cron with `Authorization: Bearer <CRON_SECRET>`, like inquiry-ai. The response and the log
 * carry counts only. A part that failed answers 500, and the next run makes up for it.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@fa/db/server'
import { fetchEurRatesBetween } from '@fa/core/eur-rate'
import { runDailyMoney } from '@fa/core/money/daily'
import { stripe } from '@/lib/core-deps'
import { env } from '@/lib/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest): Promise<NextResponse> {
  const secret = env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || !auth || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const result = await runDailyMoney(createServiceClient(), stripe, fetchEurRatesBetween)
  console.log('[daily-money cron]', JSON.stringify(result))
  return NextResponse.json(result, { status: result.failed > 0 ? 500 : 200 })
}
