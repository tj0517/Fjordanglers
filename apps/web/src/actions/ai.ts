'use server'

import { createServiceClient } from '@fa/db/server'
import { aiConfig } from '@/lib/core-deps'
import { requireAdmin } from '@fa/db/auth/guards'
import { getInquiryExperience } from '@fa/core/inquiries/experience-lookup'
import {
  extractTripDetails,
  assembleConversation,
  type ExtractedTripDetails,
  type ConversationMessage,
} from '@fa/core/ai/extract-trip'

// ─── Types ────────────────────────────────────────────────────────────────────

export type ExtractTripDetailsResult =
  | { success: true;  data: ExtractedTripDetails }
  | { success: false; error: string }

// ─── extractTripDetailsAI ──────────────────────────────────────────────────────

/**
 * Reads the full inquiry conversation and uses Claude to extract
 * structured trip brief fields.
 *
 * Does NOT persist anything — UI merges returned fields into form state
 * and user saves via existing saveTripDetails().
 */
export async function extractTripDetailsAI(
  inquiryId: string,
): Promise<ExtractTripDetailsResult> {
  await requireAdmin()
  const apiKey = aiConfig.anthropicApiKey
  if (!apiKey) {
    return { success: false, error: 'ANTHROPIC_API_KEY is not configured' }
  }

  const svc = createServiceClient()

  // 1. Fetch inquiry fields directly (angler_name is a column, not a join)
  const { data: inquiry, error: inqErr } = await svc
    .from('inquiries')
    .select('id, message, party_size, requested_dates, angler_name, trip_id, experience_page_id')
    .eq('id', inquiryId)
    .single()

  if (inqErr != null || inquiry == null) {
    console.error('[extractTripDetailsAI] Inquiry fetch error:', inqErr)
    return { success: false, error: 'Inquiry not found' }
  }

  const exp = await getInquiryExperience({
    experience_page_id: inquiry.experience_page_id,
    trip_id:            inquiry.trip_id,
  })
  const experienceTitle: string | null = exp?.name ?? null

  // 2. Fetch messages ordered by occurred_at ASC
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: messages, error: msgErr } = await (svc as any)
    .from('messages')
    .select('direction, channel, body, occurred_at')
    .eq('inquiry_id', inquiryId)
    .eq('automatic', false)
    .order('occurred_at', { ascending: true })

  if (msgErr != null) {
    console.error('[extractTripDetailsAI] messages fetch error:', msgErr)
    return { success: false, error: 'Failed to fetch conversation' }
  }

  // 3. Assemble conversation string
  const anglerName     = (inquiry.angler_name as string | null) ?? 'Unknown'
  const requestedDates = Array.isArray(inquiry.requested_dates) ? inquiry.requested_dates as string[] : []

  const conversation = assembleConversation(
    anglerName,
    inquiry.message as string | null,
    requestedDates,
    inquiry.party_size as number,
    experienceTitle,
    (messages ?? []) as ConversationMessage[],
  )

  // 4. Call Claude
  console.log(`[extractTripDetailsAI] Extracting trip details for inquiry ${inquiryId} (${messages?.length ?? 0} messages)`)
  const result = await extractTripDetails(apiKey, conversation)

  if (!result.success) {
    console.error('[extractTripDetailsAI] Extraction error:', result.error)
  } else {
    console.log('[extractTripDetailsAI] Extracted:', result.data)
  }

  return result
}
