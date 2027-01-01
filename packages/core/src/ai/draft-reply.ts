/**
 * Draft-reply agent. FA-1.14 / FA-1.23.
 *
 * buildDraftContent({ inquiryId, counterpart, channel, ... }, overrides?)
 *   - Fetches the conversation and inquiry context from the DB.
 *   - Loads active knowledge entries from agent_knowledge (instructions, tone, destination, guide).
 *   - Applies optional overrides to instructions.body or tone.body (FA-A.18 try-out: the
 *     unsaved text is used in place of the saved one; nothing is stored).
 *   - Calls the Anthropic API (or the complete stand-in) with the assembled prompt.
 *   - Returns { text, subject, usedIds, usedEntries, conversation, formatIssue } — does NOT save.
 *
 * draftReply({ inquiryId, counterpart, channel })
 *   - Calls buildDraftContent, then saves the result as a messages row with status='draft'.
 *   - Returns { draftId, text, subject, usedIds, usedEntries, conversation }.
 *     usedEntries are the knowledge entries the prompt was built from (FA-1.47: the judge gets the same set).
 *     conversation is the text the prompt was built from — inquiry block + history (FA-1.72: the judge
 *     gets exactly that, so it reads what the drafting agent read).
 *
 * SERVER-ONLY. Callers: auto-send.ts, apps/web/src/actions/messages.ts, apps/web/src/app/api/bot-instructions-try.
 */

import Anthropic from '@anthropic-ai/sdk'
import { createServiceClient } from '@fa/db/server'
import { assembleConversation, type ConversationMessage } from './extract-trip'
import { loadKnowledge, type KnowledgeEntry } from './knowledge'
import { buildDraftPrompt, buildDraftSubject, extractEmail, type DraftContext, type DraftFormatIssue } from './draft-reply-prompt'
import { readFollowUpContext, type FollowUpRequest } from './follow-up-context'
import { getInquiryExperience } from '../inquiries/experience-lookup'
import { getLandingPageTitle } from '@fa/db/landing-queries'

export interface DraftReplyParams {
  inquiryId:   string
  counterpart: 'angler' | 'guide'
  /** `sms` (FA-A.24): a short text, no e-mail greeting block or signature. */
  channel:     'email' | 'whatsapp' | 'instagram' | 'sms'
  /** Anthropic key; without one (and without `complete`) the call throws DraftReplyError. */
  apiKey:      string | undefined
  /** FA-A.24: what the person wants this reply to do ("give the price for 2, ask about dates"). */
  hint?:       string | null
  /** FA-A.47: write this follow-up instead of an ordinary reply; the caller has checked that it may be written. */
  followUp?:   FollowUpRequest | null
  /** Instead of the Anthropic call: prompt in, raw model text out. The site's PROVIDERS_DEV_FAKE stand-in. */
  complete?:   (prompt: string) => Promise<string>
  /**
   * When true, an empty message thread is not an error as long as the inquiry
   * has a form message (inquiries.message) — the agent drafts from that as the
   * client's first message. Default false. Callers that opt in: the admin's manual
   * "Zaproponuj" (src/actions/messages.ts proposeDraft, FA-1.34) and autoSendReply
   * for the first reply to a form inquiry (FA-1.40, tj decision D1 2026-10-01).
   */
  allowFormOnly?: boolean
}

/**
 * FA-A.18: optional overrides for the try-out. The unsaved text replaces the saved one
 * in the prompt; nothing is read from or written to agent_knowledge for the overridden kind.
 */
export interface KnowledgeOverrides {
  /** When set, replaces instructions.body in the prompt. */
  instructionsBody?: string
  /** When set, replaces the tone entry's body in the prompt. */
  toneBody?: string
}

export interface DraftContent {
  text:        string
  /** Suggested email subject (email channel only; null for other channels). */
  subject:     string | null
  usedIds:     string[]
  /** The entries behind usedIds, in the same order (instructions first). */
  usedEntries: KnowledgeEntry[]
  /** The conversation text the prompt was built from (assembleConversation). */
  conversation: string
  /**
   * FA-1.73: null when the model returned exactly one <email> block. Otherwise `text` is the model's
   * raw answer (saved so the admin can see and fix it) and the draft must never be sent automatically.
   */
  formatIssue: DraftFormatIssue | null
}

export interface DraftReplyResult extends DraftContent {
  draftId: string
}

export class DraftReplyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DraftReplyError'
  }
}

/**
 * Builds the prompt and calls the model — no DB write. Used by both draftReply (which then
 * stores the result) and the try-out route (which discards it).
 */
export async function buildDraftContent(
  params:    DraftReplyParams,
  overrides: KnowledgeOverrides = {},
): Promise<DraftContent> {
  const { inquiryId, counterpart, channel, apiKey, allowFormOnly = false } = params
  const hint = params.hint?.trim() || null

  if (!apiKey && params.complete == null) throw new DraftReplyError('ANTHROPIC_API_KEY not set')

  const supabase = createServiceClient()

  // Fetch inquiry context
  const { data: inquiry, error: inquiryErr } = await supabase
    .from('inquiries')
    .select('angler_name, message, requested_dates, party_size, trip_country, assigned_guide_id, trip_id, experience_page_id, status, source, brief, page_slug, selected_option')
    .eq('id', inquiryId)
    .single()

  if (inquiryErr != null || inquiry == null) {
    throw new DraftReplyError(`Inquiry ${inquiryId} not found`)
  }

  // Fetch message thread — exclude drafts so they don't pollute the AI context, and automatic
  // mails ("Inquiry received"): nobody wrote them, and a new inquiry is still unanswered.
  const { data: messages } = await supabase
    .from('messages')
    .select('direction, channel, body, occurred_at, counterpart')
    .eq('inquiry_id', inquiryId)
    .neq('status', 'draft')
    .eq('automatic', false)
    .order('occurred_at', { ascending: true })

  // A follow-up never sees what the guide wrote or was told: their price must not reach the client (FA-A.47).
  const thread = ((messages ?? []) as ConversationMessage[]).filter(m => params.followUp == null || m.counterpart === 'angler')

  if (thread.length === 0) {
    if (!allowFormOnly) {
      throw new DraftReplyError('Cannot draft a reply: the conversation thread is empty. Send at least one message first.')
    }
    // FA-1.46: a form without client text is still answerable when it points at a trip.
    const hasTrip = inquiry.trip_id != null || inquiry.experience_page_id != null
    if (!inquiry.message?.trim() && !hasTrip) {
      throw new DraftReplyError(
        'Cannot draft a reply: there is no message thread and no form message on this inquiry, ' +
        'and it has no trip or experience page to write from.',
      )
    }
  }

  // Resolve guide name for conversation context
  let guideName: string | null = null
  if (inquiry.assigned_guide_id) {
    const { data: guide } = await supabase
      .from('guides')
      .select('full_name')
      .eq('id', inquiry.assigned_guide_id)
      .single()
    guideName = guide?.full_name ?? null
  }

  // Load knowledge entries from agent_knowledge table
  const { instructions: rawInstructions, entries: rawEntries, usedIds } = await loadKnowledge({
    country: inquiry.trip_country,
    guideId: params.followUp == null ? inquiry.assigned_guide_id : null,
  })

  if (rawInstructions == null) {
    throw new DraftReplyError(
      'No active instructions entry found in agent_knowledge. ' +
      'Add one in the admin panel before drafting.',
    )
  }

  // Apply overrides for the try-out (FA-A.18): substitute unsaved text in place of the saved one.
  const instructions: KnowledgeEntry = overrides.instructionsBody != null
    ? { ...rawInstructions, body: overrides.instructionsBody }
    : rawInstructions

  const entries: KnowledgeEntry[] = overrides.toneBody != null
    ? rawEntries.map(e => e.kind === 'tone' ? { ...e, body: overrides.toneBody! } : e)
    : rawEntries

  // Trip title for conversation context: the offer's name. FA-7.18 (tj 2026-12-16): an inquiry with
  // no offer gets the title of the landing page it came from (under the same "trip page" label: a
  // hint, not the client's choice) and the option picked there; with neither, no trip line at all —
  // never a made-up "Your trip". An inquiry with an offer gets exactly what it got before.
  const experience = await getInquiryExperience({
    experience_page_id: inquiry.experience_page_id,
    trip_id:            inquiry.trip_id,
  })
  const tripTitle = experience != null
    ? experience.name
    : inquiry.page_slug != null ? await landingTitleOrNull(supabase, inquiry.page_slug) : null
  const selectedOption = experience == null ? inquiry.selected_option : null

  // Assemble conversation
  const conversation = assembleConversation(
    inquiry.angler_name,
    inquiry.message ?? null,
    inquiry.requested_dates ?? [],
    inquiry.party_size,
    tripTitle,
    thread,
    guideName,
    inquiry.source,
    // FA-1.55: the v2 form's answers reach the model the same way the form fields do.
    { brief: inquiry.brief, selectedOption },
  )

  // Build prompt + call model
  const followUp = params.followUp == null ? null : await readFollowUpContext(supabase, inquiryId, params.followUp, {
    requestedDates: inquiry.requested_dates ?? [],
    countryEntry:   entries.some(e => e.kind === 'destination'),
  })
  const context: DraftContext = { counterpart, channel, status: inquiry.status, guideName, hint, followUp }
  const fullPrompt = buildDraftPrompt(context, instructions.body, entries, conversation)

  const raw = params.complete != null ? await params.complete(fullPrompt) : await askAnthropic(apiKey, fullPrompt)
  const { body: draftText, issue: formatIssue } = extractEmail(raw)

  const subject = buildDraftSubject(inquiry, channel)

  return {
    text:        draftText,
    subject,
    usedIds,
    usedEntries: [instructions, ...entries],
    conversation,
    formatIssue,
  }
}

export async function draftReply(params: DraftReplyParams): Promise<DraftReplyResult> {
  const { inquiryId, counterpart, channel } = params
  const { text: draftText, subject, usedIds, usedEntries, conversation, formatIssue } = await buildDraftContent(params)

  const supabase = createServiceClient()

  // Upsert draft — overwrite existing draft for this inquiry/counterpart/channel if present
  const { data: existingDraft } = await supabase
    .from('messages')
    .select('id')
    .eq('inquiry_id', inquiryId)
    .eq('counterpart', counterpart)
    .eq('channel', channel)
    .eq('status', 'draft')
    .maybeSingle()

  let draftId: string

  if (existingDraft != null) {
    const { error: updateErr } = await supabase
      .from('messages')
      .update({ body: draftText, subject, status: 'draft', occurred_at: new Date().toISOString() })
      .eq('id', existingDraft.id)

    if (updateErr != null) {
      throw new DraftReplyError(`Failed to update draft: ${updateErr.message}`)
    }
    draftId = existingDraft.id
  } else {
    const { data: inserted, error: insertErr } = await supabase
      .from('messages')
      .insert({
        inquiry_id:  inquiryId,
        channel,
        direction:   'outbound',
        counterpart,
        subject,
        body:        draftText,
        status:      'draft',
        drafted_by:  'agent',
        occurred_at: new Date().toISOString(),
      })
      .select('id')
      .single()

    if (insertErr != null || inserted == null) {
      throw new DraftReplyError(`Failed to save draft: ${insertErr?.message ?? 'no row returned'}`)
    }
    draftId = inserted.id
  }

  return {
    draftId,
    text:    draftText,
    subject,
    usedIds,
    usedEntries,
    conversation,
    formatIssue,
  }
}

async function askAnthropic(apiKey: string | undefined, prompt: string): Promise<string> {
  const client = new Anthropic({ apiKey })
  const response = await client.messages.create({
    model:      'claude-sonnet-4-6',
    max_tokens: 1024,
    messages:   [{ role: 'user', content: prompt }],
  })
  const block = response.content[0]
  if (block.type !== 'text') {
    throw new DraftReplyError('Unexpected response type from Anthropic')
  }
  return block.text
}

/** The landing page's title, or null when it cannot be read: a missing hint must not stop the draft. */
async function landingTitleOrNull(supabase: ReturnType<typeof createServiceClient>, pageSlug: string): Promise<string | null> {
  try {
    return await getLandingPageTitle(supabase, pageSlug)
  } catch (err) {
    console.error('[draftReply] landing page title lookup failed:', err instanceof Error ? err.message : err)
    return null
  }
}
