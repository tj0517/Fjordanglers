/**
 * AI-powered trip detail extraction.
 *
 * Reads the full messages conversation and uses Claude to extract
 * structured trip brief fields for the inquiry_trip_details table.
 *
 * Returns ExtractedTripDetails — caller decides whether to save.
 */

import Anthropic from '@anthropic-ai/sdk'
import {
  BRIEF_BLOCK_HEADING,
  anglerTextFromMessage,
  briefSummaryLines,
} from '../inquiries/brief'
import { briefSchema } from '../inquiries/brief-schema'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ExtractedTripDetails {
  summary:              string | null  // 2-3 sentence plain-English summary of what the angler wants
  target_species:       string | null  // e.g. "Atlantic Salmon, Sea Trout"
  date_flexibility:     'fixed' | 'flexible_1_2' | 'flexible_week' | 'very_flexible' | null
  price_range:          string | null  // e.g. "€500–€800/day"
  accommodation:        string | null  // e.g. "Not required" / "Cabin preferred"
  guide_notes:          string | null  // fishing experience, special requests, anything useful for guide
  confirmed_date:       string | null  // if a specific date or date range is mentioned
  confirmed_party_size: number | null  // if a specific group size is mentioned
}

export type ExtractionResult =
  | { success: true;  data: ExtractedTripDetails }
  | { success: false; error: string }

// ─── Conversation assembler ───────────────────────────────────────────────────

export interface ConversationMessage {
  direction:   'inbound' | 'outbound'
  channel:     string
  body:        string
  occurred_at: string
  /**
   * Who the message is with — 'angler' or 'guide'. Optional: callers that
   * don't select it (inquiry-agent.ts, src/actions/ai.ts) get today's plain
   * Angler/FA labelling unchanged. FA-1.21.
   */
  counterpart?: 'angler' | 'guide'
}

/**
 * Speaker label for one message. counterpart absent → today's plain
 * Angler/FA labelling, byte-identical for callers that don't select it.
 * A guide message with no resolved guideName (e.g. FA wrote to a guide
 * before one was assigned) is labelled "Guide (unassigned)" rather than
 * guessed a name — review decision, 2026-09-22 (see FA-1.21 task notes).
 */
function speakerLabel(msg: ConversationMessage, guideName: string | null | undefined): string {
  if (msg.counterpart === undefined) {
    return msg.direction === 'inbound' ? 'Angler' : 'FA'
  }
  if (msg.direction === 'inbound') {
    if (msg.counterpart === 'angler') return 'Angler'
    return guideName ? `Guide ${guideName}` : 'Guide (unassigned)'
  }
  return msg.counterpart === 'guide' ? 'FA → guide' : 'FA → angler'
}

/**
 * Label for the angler's original inquiry message, by acquisition source
 * (inquiries.source). Absent/unrecognised source → today's plain label,
 * byte-identical for existing callers that don't pass one.
 */
function inquiryMessageLabel(source: string | null | undefined): string {
  switch (source) {
    case 'web_form': return "Angler's message (submitted via the website inquiry form, not an email)"
    case 'manual':   return "Angler's message (logged by FA from another channel, not written by the angler)"
    case 'email':    return "Angler's message (received by email)"
    case 'whatsapp': return "Angler's message (received via WhatsApp)"
    default:         return "Angler's message"
  }
}

/**
 * FA-1.55 — extras that only the v2 form produces. An options object rather than a ninth
 * positional parameter: five callers pass the first eight, and none of them should have to
 * thread a placeholder through to reach this one.
 */
export interface ConversationExtras {
  /**
   * `inquiries.brief` exactly as stored. Validated here before it is printed, so a brief
   * written by an older or broken form is skipped rather than shown to the model as fact.
   * It is data inside the inquiry block, never an instruction.
   */
  brief?: unknown
  /**
   * FA-7.18 — `inquiries.selected_option`: the option the client picked on a page built from sections
   * (e.g. "Big fish"), for an inquiry with no offer. Client-supplied text, printed as data.
   */
  selectedOption?: string | null
}

const TRIP_PAGE_LABEL = "Trip page the client came from (hint only — not the client's choice of region or style)"

export function assembleConversation(
  anglerName:     string,
  anglerMessage:  string | null,
  requestedDates: string[],
  partySize:      number | null,
  experienceTitle: string | null,
  messages:       ConversationMessage[],
  guideName?:     string | null,
  source?:        string | null,
  extras?:        ConversationExtras,
): string {
  const lines: string[] = []

  const brief = extras?.brief == null ? null : briefSchema.safeParse(extras.brief)
  const validBrief = brief?.success === true ? brief.data : null

  // With a brief, `inquiries.message` already ends with the same answers (composeBriefMessage)
  // — print the angler's own words once and the answers once, as a list.
  const typedText = validBrief != null ? anglerTextFromMessage(anglerMessage) : anglerMessage

  lines.push('=== ORIGINAL INQUIRY ===')
  lines.push(`Angler: ${anglerName}`)
  // FA-1.73 (tj D3): the trip page is where the client landed (an ad, a search), not their
  // choice of region or style — the label says so to the drafter, the judge and the extractors.
  if (experienceTitle) lines.push(`${TRIP_PAGE_LABEL}: ${experienceTitle}`)
  const option = extras?.selectedOption?.trim()
  if (option) lines.push(`Option the client picked on that page: ${option}`)
  if (requestedDates.length > 0) lines.push(`Requested dates: ${requestedDates.join(', ')}`)
  if (partySize != null) lines.push(`Party size: ${partySize}`)
  if (typedText?.trim()) {
    lines.push(`${inquiryMessageLabel(source)}: "${typedText.trim()}"`)
  }
  if (validBrief != null) {
    lines.push(`--- ${BRIEF_BLOCK_HEADING} ---`)
    lines.push(...briefSummaryLines(validBrief))
  }

  if (messages.length > 0) {
    lines.push('')
    lines.push('=== CONVERSATION HISTORY ===')
    for (const msg of messages) {
      const dateStr = new Date(msg.occurred_at).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric',
      })
      const label = speakerLabel(msg, guideName)
      const who = msg.direction === 'inbound'
        ? `[${dateStr}] ${label} (inbound via ${msg.channel}):`
        : `[${dateStr}] ${label} (outbound via ${msg.channel}):`
      lines.push('')
      lines.push(who)
      lines.push(msg.body.trim())
    }
  }

  return lines.join('\n')
}

// ─── Core extraction ──────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an assistant for FjordAnglers — a curated guided fishing trips agency connecting Central European anglers with fishing guides in Iceland, Norway, Sweden, Finland, New Zealand, and Patagonia (Argentina & Chile).

Your task: extract structured trip details from an inquiry conversation. Return ONLY a valid JSON object matching this exact schema:

{
  "summary": string | null,
  "target_species": string | null,
  "date_flexibility": "fixed" | "flexible_1_2" | "flexible_week" | "very_flexible" | null,
  "price_range": string | null,
  "accommodation": string | null,
  "guide_notes": string | null,
  "confirmed_date": string | null,
  "confirmed_party_size": number | null
}

Field guidance:
- summary: 2-3 sentences in plain English summarising what the angler is looking for — who they are, what trip they want, any standout details. Written for a fishing guide to read at a glance. Null only if the inquiry contains no useful information at all.
- target_species: species the angler wants to catch, e.g. "Atlantic Salmon, Sea Trout". Null if not mentioned.
- date_flexibility: "fixed" = they need specific dates; "flexible_1_2" = ok with ±1-2 days; "flexible_week" = flexible within a week; "very_flexible" = just a month or season is fine. Null if unclear.
- price_range: budget mentioned, e.g. "€500–€800/day" or "€1500 total". Null if not mentioned.
- accommodation: e.g. "Not required", "Cabin preferred", "Included in price". Null if not mentioned.
- guide_notes: anything useful for the fishing guide — angler's experience level, special requests, preferred techniques, accessibility needs, etc. Summarize concisely. Null if nothing relevant.
- confirmed_date: the specific date or date range if clearly stated (human-readable, e.g. "12–15 Aug 2026"). Use the requested dates from the inquiry if no override is given in conversation. Null if very vague.
- confirmed_party_size: exact number if stated (integer). Null if not mentioned separately.

Return ONLY the JSON object. No explanation, no markdown fences, no extra text.`

export async function extractTripDetails(
  apiKey:       string,
  conversation: string,
): Promise<ExtractionResult> {
  const client = new Anthropic({ apiKey })

  let rawText: string
  try {
    const message = await client.messages.create({
      model:      'claude-sonnet-4-6',
      max_tokens: 512,
      system:     SYSTEM_PROMPT,
      messages: [
        {
          role:    'user',
          content: conversation,
        },
      ],
    })

    const block = message.content[0]
    if (block.type !== 'text') {
      return { success: false, error: 'Unexpected response type from Claude' }
    }
    rawText = block.text.trim()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { success: false, error: `Claude API error: ${msg}` }
  }

  // Parse JSON response
  try {
    // Strip markdown fences if Claude added them despite instructions
    const cleaned = rawText.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim()
    const parsed = JSON.parse(cleaned) as Record<string, unknown>

    const data: ExtractedTripDetails = {
      summary:              typeof parsed.summary === 'string'               ? parsed.summary              : null,
      target_species:       typeof parsed.target_species === 'string'       ? parsed.target_species       : null,
      date_flexibility:     isValidDateFlex(parsed.date_flexibility)         ? parsed.date_flexibility     : null,
      price_range:          typeof parsed.price_range === 'string'           ? parsed.price_range          : null,
      accommodation:        typeof parsed.accommodation === 'string'         ? parsed.accommodation        : null,
      guide_notes:          typeof parsed.guide_notes === 'string'           ? parsed.guide_notes          : null,
      confirmed_date:       typeof parsed.confirmed_date === 'string'        ? parsed.confirmed_date       : null,
      confirmed_party_size: typeof parsed.confirmed_party_size === 'number'  ? Math.round(parsed.confirmed_party_size) : null,
    }

    return { success: true, data }
  } catch {
    return { success: false, error: `Failed to parse Claude response: ${rawText.slice(0, 200)}` }
  }
}

function isValidDateFlex(v: unknown): v is 'fixed' | 'flexible_1_2' | 'flexible_week' | 'very_flexible' {
  return v === 'fixed' || v === 'flexible_1_2' || v === 'flexible_week' || v === 'very_flexible'
}
