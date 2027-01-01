/**
 * GET /api/cron/went-silent — FA-A.47. Every morning: each open inquiry whose third follow-up has gone
 * unanswered for the days of the table goes to "Went silent" (`lost`, `client_silent`), with its events by
 * the system.
 *
 * Vercel Cron: "10 5 * * *", ten minutes after postponed-return. `Authorization: Bearer <CRON_SECRET>`,
 * like offer-sla. The logic is in @fa/core; the response and the log carry counts only.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@fa/db/server'
import { moveSilentInquiries } from '@fa/core/inquiries/went-silent'
import { funnelDeps } from '@/lib/core-deps'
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
    const result = await moveSilentInquiries(createServiceClient(), { funnel: funnelDeps })
    console.log('[went-silent cron]', JSON.stringify(result))
    return NextResponse.json(result, { status: result.failed > 0 ? 500 : 200 })
  } catch (err) {
    console.error('[went-silent cron] failed:', err instanceof Error ? err.message : 'unknown error')
    return NextResponse.json({ error: 'went silent failed' }, { status: 500 })
  }
}
