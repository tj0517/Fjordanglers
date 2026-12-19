/**
 * Hybrid auto-send pipeline. FA-1.27.
 *
 * autoSendReply({ inquiryId, counterpart, channel }, deps)
 *   Pre-draft gates → draftReply (always saves draft) → judge → daily cap → send or hold.
 *   The agent sends by default (FA-1.72): the judge's `send` decides, except that a raised client
 *   flag (complaint / competitor / guide contact — what the ANGLER wrote) always holds, and a
 *   `send=false` without a quote that is literally in the draft is recorded as "judge blocked
 *   without evidence" (still a hold). The score is information (result and event), never a gate,
 *   and a missing destination entry does not block — the judge stops a price or condition the
 *   knowledge base does not back (STOP group 4). See decideFromVerdict in auto-send-guards.ts.
 *   Emits `agent.auto_send_decided` for EVERY invocation that gets past the hard errors below:
 *     - pre-draft gate failures: sent=false, score=null, draft_message_id=null + reason
 *       (includes FA-1.40/1.46: no thread, no form message and no trip — nothing to answer;
 *       and FA-1.48: a human has taken over the thread — the agent leads only until then)
 *     - all post-draft outcomes: sent, score, draft_message_id from the saved draft
 *   Exception: flag-off is the CALLER's responsibility — no call → no event.
 *
 * hasAgentAutoReply(inquiryId)
 *   True when this inquiry already has an agent-drafted sent message to the angler.
 *   Used by email-inbound to decide the D2 transition (new → qualifying).
 *
 * SERVER-ONLY. Callers: api/inquiries/route.ts, api/webhooks/email-inbound/route.ts.
 */

import { createServiceClient } from '@fa/db/server'
import { draftReply, DraftReplyError } from './draft-reply'
import { judgeReply } from './judge-reply'
import { sendMessage } from '../messages/send'
import type { ChannelConfig } from '../channels/config'
import type { AiConfig } from './config'
import {
  getInquiryForAutoSend,
  hasAgentSentReplyToAngler,
  getConversationForJudge,
  countAutoSendsSince,
  hasHumanTakenOverThread,
} from '@fa/db/queries'
import {
  AUTO_SEND_CAP_WINDOW_MS,
  CAP_REACHED_REASON,
  CAP_UNCHECKED_REASON,
  HUMAN_TAKEOVER_REASON,
  TAKEOVER_UNCHECKED_REASON,
  dailyAutoSendCap,
  decideFromVerdict,
  emitAutoSendDecision as emitDecision,
} from './auto-send-guards'

/** What the pipeline needs from the app. Both are read when used, so an implementation may use getters. */
export interface AutoSendDeps {
  ai:       AiConfig
  channels: ChannelConfig
}

export interface AutoSendResult {
  sent:           boolean
  score:          number | null
  reasons:        string[]
  draftMessageId: string | null
}

// ─── hasAgentAutoReply ────────────────────────────────────────────────────────

/**
 * Returns true when the inquiry already has at least one outbound angler message
 * drafted by the agent that was sent. Used for the D2 transition.
 */
export async function hasAgentAutoReply(inquiryId: string): Promise<boolean> {
  const supabase = createServiceClient()
  return hasAgentSentReplyToAngler(supabase, inquiryId)
}

// ─── autoSendReply ────────────────────────────────────────────────────────────

/**
 * Runs the full auto-send pipeline for one inquiry.
 *
 * Emits `agent.auto_send_decided` for every invocation, including pre-draft gate
 * failures and an inquiry with no thread, no form message and no trip. Returns null ONLY
 * for hard errors (inquiry not found, no angler email, draftReply failed — e.g. no
 * active instructions entry; logged, no event). Returns AutoSendResult for gate
 * failures and post-draft outcomes.
 *
 * A form inquiry keeps the client's text in inquiries.message with an empty thread
 * (FA-1.40): the draft is written from it (allowFormOnly). A form without text but with a trip
 * (FA-1.46) is drafted from the form data. In every case the judge receives the conversation
 * text draftReply built its prompt from (FA-1.72), so it sees the same inquiry block (experience,
 * requested dates, party size, the client's text, brief) and history as the drafting agent.
 * Flag-off is the caller's responsibility — do not call this when the flag is off.
 */
export async function autoSendReply(params: {
  inquiryId:   string
  counterpart: 'angler' | 'guide'
  channel:     'email' | 'whatsapp' | 'instagram'
}, deps: AutoSendDeps): Promise<AutoSendResult | null> {
  const { inquiryId, counterpart, channel } = params
  const supabase = createServiceClient()

  // Gate 1: only angler replies can be auto-sent
  if (counterpart !== 'angler') {
    await emitDecision(supabase, inquiryId, null, false, null, ['counterpart is not angler'])
    return { sent: false, score: null, reasons: ['counterpart is not angler'], draftMessageId: null }
  }

  // Gate 2: only email for now (D3)
  if (channel !== 'email') {
    const reason = `channel '${channel}' is not email`
    await emitDecision(supabase, inquiryId, null, false, null, [reason])
    return { sent: false, score: null, reasons: [reason], draftMessageId: null }
  }

  // Gate 3: only while qualifying is still open
  const inquiry = await getInquiryForAutoSend(supabase, inquiryId)

  if (inquiry == null) return null
  if (inquiry.status !== 'new' && inquiry.status !== 'qualifying') {
    const reason = `status '${inquiry.status}' is not eligible for auto-send`
    await emitDecision(supabase, inquiryId, null, false, null, [reason])
    return { sent: false, score: null, reasons: [reason], draftMessageId: null }
  }
  if (!inquiry.angler_email) return null

  // Gate 3b (FA-1.48): the agent leads the thread only until a human takes it over.
  // Checked before any model call — no draft, no judge, no cost.
  const takeoverReason = await humanTakeoverReason(supabase, inquiryId)
  if (takeoverReason != null) {
    await emitDecision(supabase, inquiryId, null, false, null, [takeoverReason])
    return { sent: false, score: null, reasons: [takeoverReason], draftMessageId: null }
  }

  // Nothing to answer: no thread, no form text and no trip. The judge's conversation is not
  // built here — it is the one draftReply wrote from (FA-1.72).
  const msgs = await getConversationForJudge(supabase, inquiryId)
  const formText = inquiry.message?.trim() ?? ''
  const hasTrip = inquiry.trip_id != null || inquiry.experience_page_id != null

  if (msgs.length === 0 && formText === '' && !hasTrip) {
    const reason = 'no message thread and no form message to answer'
    await emitDecision(supabase, inquiryId, null, false, null, [reason])
    return { sent: false, score: null, reasons: [reason], draftMessageId: null }
  }

  // Draft — saved here regardless of the judge, so admin always has it to edit.
  let draft: Awaited<ReturnType<typeof draftReply>>
  try {
    draft = await draftReply({ inquiryId, counterpart: 'angler', channel: 'email', allowFormOnly: true, apiKey: deps.ai.anthropicApiKey })
  } catch (err) {
    if (err instanceof DraftReplyError) {
      // No instructions / DB error — log and bail without an event,
      // because there is nothing for admin to act on (no draft was saved).
      console.error('[autoSendReply] draftReply failed:', err.message)
      return null
    }
    throw err
  }

  // FA-1.73: the draft must be exactly one <email> block. Anything else (reasoning around it, no
  // tags, two blocks) stays a draft for the admin — before the judge, because the judge reads the
  // text it is given and cannot tell what the model meant to send.
  if (draft.formatIssue != null) {
    const reason = `draft format: ${draft.formatIssue} — the answer is not a single <email> block, saved for the admin`
    await emitDecision(supabase, inquiryId, draft.draftId, false, null, [reason])
    return { sent: false, score: null, reasons: [reason], draftMessageId: draft.draftId }
  }

  // Judge
  let judged: Awaited<ReturnType<typeof judgeReply>>
  try {
    judged = await judgeReply(draft.conversation, draft.text, draft.usedEntries, deps.ai.anthropicApiKey)
  } catch (err) {
    const reason = `judge error: ${err instanceof Error ? err.message : String(err)}`
    console.error('[autoSendReply] judgeReply failed:', err)
    await emitDecision(supabase, inquiryId, draft.draftId, false, null, [reason])
    return { sent: false, score: null, reasons: [reason], draftMessageId: draft.draftId }
  }

  // FA-1.72: any client flag holds; otherwise the judge's `send` decides (a block needs evidence
  // that is literally in the draft). The score is only recorded.
  const decision = decideFromVerdict(judged, draft.text)
  if (decision.blockedWithoutEvidence) {
    console.error('[autoSendReply] judge blocked without evidence', {
      inquiryId, judgeReasons: judged.reasons, evidence: judged.evidence,
    })
  }
  const shouldSend = decision.send

  // Daily cap (FA-1.42): checked last, so only a draft that would really have gone out is
  // held for it, and the judge's score stays on the event. The draft is already saved.
  if (shouldSend) {
    const holdReason = await dailyCapHoldReason(supabase, deps.ai)
    if (holdReason != null) {
      await emitDecision(supabase, inquiryId, draft.draftId, false, judged.score, [holdReason])
      return { sent: false, score: judged.score, reasons: [holdReason], draftMessageId: draft.draftId }
    }

    await sendMessage(supabase, {
      inquiryId,
      channel:     'email',
      counterpart: 'angler',
      to:          inquiry.angler_email,
      subject:     draft.subject ?? undefined,
      body:        draft.text,
      draftedBy:   'agent',
      draftId:     draft.draftId,
      actor:       { kind: 'agent' },
    }, deps.channels)
  }

  await emitDecision(supabase, inquiryId, draft.draftId, shouldSend, judged.score, decision.reasons)

  return {
    sent:           shouldSend,
    score:          judged.score,
    reasons:        decision.reasons,
    draftMessageId: draft.draftId,
  }
}

// ─── helpers ──────────────────────────────────────────────────────────────────

/**
 * Null when no human has taken over the thread; otherwise the reason to stay silent.
 * A failed check stays silent too: a sent e-mail cannot be taken back, a missing reply can
 * be written later (same rule as the daily cap).
 */
async function humanTakeoverReason(
  supabase:  ReturnType<typeof createServiceClient>,
  inquiryId: string,
): Promise<string | null> {
  try {
    return (await hasHumanTakenOverThread(supabase, inquiryId)) ? HUMAN_TAKEOVER_REASON : null
  } catch (err) {
    console.error('[autoSendReply] takeover check failed:', err)
    return TAKEOVER_UNCHECKED_REASON
  }
}

/**
 * Null when another auto-send fits under today's cap; otherwise the reason to hold.
 * A failed count holds too: a sent e-mail cannot be taken back, a held draft can be sent later.
 */
async function dailyCapHoldReason(
  supabase: ReturnType<typeof createServiceClient>,
  ai:       AiConfig,
): Promise<string | null> {
  try {
    const sentRecently = await countAutoSendsSince(supabase, new Date(Date.now() - AUTO_SEND_CAP_WINDOW_MS))
    return sentRecently >= dailyAutoSendCap(ai.autoSendDailyCap) ? CAP_REACHED_REASON : null
  } catch (err) {
    console.error('[autoSendReply] daily cap count failed:', err)
    return CAP_UNCHECKED_REASON
  }
}
