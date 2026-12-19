/**
 * Starts the AI pass that sets the phase and writes the summary (FA-A.21). The one place, with
 * /api/cron/inquiry-ai, that checks its switch: with AI_PHASE_ENABLED off nothing here calls the
 * model or touches `inquiry_ai_summaries`, and the webhooks do not even load that code (import()).
 *
 * SERVER-ONLY.
 */

import { after } from 'next/server'
import { createServiceClient } from '@fa/db/server'
import { aiPassDeps, funnelDeps } from '@/lib/core-deps'
import { env } from '@/lib/env'

/** One pass, now. For code that already runs after the response; everything else schedules. Never throws. */
export async function runInquiryAi(inquiryId: string): Promise<void> {
  if (!env.AI_PHASE_ENABLED) return
  try {
    const { runInquiryAiPass } = await import('@fa/core/inquiries/ai-pass')
    await runInquiryAiPass(createServiceClient(), inquiryId, aiPassDeps)
  } catch (err) {
    console.error(`[inquiry-ai] ${inquiryId} not started: ${err instanceof Error ? err.name : 'unknown error'}`)
  }
}

/**
 * One pass per inquiry, after the response is sent. Call it once the message is saved — and after the
 * auto-reply, so one incoming message gives one pass that has read the reply too. Never throws: a
 * message that is already saved must not fail because of this. A pass lost here is caught up by the cron.
 */
export function scheduleInquiryAi(...inquiryIds: string[]): void {
  if (!env.AI_PHASE_ENABLED || inquiryIds.length === 0) return
  try {
    after(() => Promise.all([...new Set(inquiryIds)].map(runInquiryAi)))
  } catch (err) {
    // after() throws outside a request and where waitUntil is missing.
    console.error(`[inquiry-ai] not scheduled for ${inquiryIds.length} inquiries: ${err instanceof Error ? err.name : 'unknown error'}`)
  }
}

/** A request went to a guide from the panel: the inquiry waits for a guide. The request stands whatever happens here. */
export async function markWaitingForGuide(inquiryId: string): Promise<void> {
  if (!env.AI_PHASE_ENABLED) return
  try {
    const { applyGuideRequest } = await import('@fa/core/inquiries/guide-asked')
    await applyGuideRequest(createServiceClient(), inquiryId, funnelDeps)
  } catch (err) {
    console.error(`[inquiry-ai] ${inquiryId} phase not changed after a guide request: ${err instanceof Error ? err.name : 'unknown error'}`)
  }
}
