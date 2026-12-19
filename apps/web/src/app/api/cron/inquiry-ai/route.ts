/**
 * GET /api/cron/inquiry-ai — FA-A.21. Every 10 minutes: the next few open inquiries that have
 * something the AI summary does not cover. After AI_PHASE_ENABLED is turned on that is every open
 * inquiry, once; later only those whose own pass failed. Off: returns at once, no read, no model call.
 *
 * Vercel Cron with `Authorization: Bearer <CRON_SECRET>`, like offer-sla. The response and the log
 * carry counts only.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@fa/db/server'
import { runDueInquiryAiPasses } from '@fa/core/inquiries/ai-pass'
import { aiPassDeps } from '@/lib/core-deps'
import { env } from '@/lib/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** One batch at once; a pass ends within about three minutes (read-inquiry.ts). */
export const maxDuration = 300

export async function GET(req: NextRequest): Promise<NextResponse> {
  const secret = env.CRON_SECRET
  const auth = req.headers.get('authorization')
  if (!secret || !auth || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!env.AI_PHASE_ENABLED) return NextResponse.json({ enabled: false })

  try {
    const result = await runDueInquiryAiPasses(createServiceClient(), aiPassDeps)
    if (result.waiting > 0) console.log('[inquiry-ai cron]', JSON.stringify(result))
    return NextResponse.json({ enabled: true, ...result })
  } catch (err) {
    console.error('[inquiry-ai cron] failed:', err instanceof Error ? err.message : 'unknown error')
    return NextResponse.json({ error: 'inquiry AI batch failed' }, { status: 500 })
  }
}
