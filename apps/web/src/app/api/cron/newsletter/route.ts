/**
 * GET /api/cron/newsletter — FA-7.22. Every 5 minutes: sends the scheduled newsletters whose time has
 * come, each after a fresh copy of the list, and closes one that was interrupted while being sent.
 *
 * `Authorization: Bearer <CRON_SECRET>`, like the other crons. The response and the log carry counts only.
 */
import { NextRequest, NextResponse } from 'next/server'
import { env } from '@/lib/env'
import { sendDueNewsletters } from '@/lib/newsletter/send'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest): Promise<NextResponse> {
  const secret = env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const result = await sendDueNewsletters()
    if (result.sent + result.failed + result.interrupted > 0) console.log('[newsletter cron]', JSON.stringify(result))
    return NextResponse.json(result, { status: result.failed + result.interrupted > 0 ? 500 : 200 })
  } catch (error) {
    console.error('[newsletter cron] failed:', error instanceof Error ? error.message : 'unknown error')
    return NextResponse.json({ error: 'newsletter cron failed' }, { status: 500 })
  }
}
