/**
 * Closer — one model call per turn. FA-S.01.
 *
 * The prompt's wording is tj's, in config/prompt.ts. This file fixes only the SHAPE of the answer:
 * parseCloserDecision(raw) → CloserDecision (zod; anything malformed is an error)
 * anthropicCloserModel() → the model as a plain function, so the turn (turn.ts), the replay
 *   and the tests can swap it.
 *
 * The model is forced to answer through one tool, `closer_decision`, so its answer is always a
 * JSON object; zod then decides whether it is one we accept.
 */

import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'

/** Same model as the e-mail agent (src/lib/ai/draft-reply.ts); CLOSER_MODEL overrides it. */
export const DEFAULT_CLOSER_MODEL = 'claude-sonnet-4-6'

// ─── The decision ─────────────────────────────────────────────────────────────

const HANDOFF_REASONS = [
  'ready_for_offer',   // everything for an offer is known
  'price_objection',   // too expensive / over budget
  'complaint',         // complaint or problem
  'wants_call',        // asks for a call or to talk to someone
  'guide_contact',     // asks for the guide's contact
  'ready_to_pay',      // wants to pay / book now
  'outside_knowledge', // a question the Destination entry does not answer
  'unsure',            // the model is not sure what to do
] as const
type ModelHandoffReason = (typeof HANDOFF_REASONS)[number]

/** Reasons only code sets. */
export type HandoffReason = ModelHandoffReason | 'rules_rejected' | 'model_error' | 'asked_if_human'

const nullableStr = z.string().trim().min(1).nullable().catch(null)

/** Checklist items (state.ts ChecklistItem), for `asked` and `extracted.deferred`. */
const ITEMS = ['exact_date', 'anglers', 'stay', 'month_or_dates', 'days', 'target'] as const
const TOPICS = [...ITEMS, 'other'] as const

const decisionSchema = z.object({
  action:        z.enum(['send', 'handoff', 'wait']),
  text:          z.string().nullable().optional(),
  handoffReason: z.enum(HANDOFF_REASONS).nullable().optional(),
  /** What the SMS asks about; null = it asks nothing. Required with every send. */
  asked:         z.enum(TOPICS).nullable().optional(),
  extracted: z.object({
    exact_date:     nullableStr,
    month:          nullableStr,
    days:           z.number().int().min(1).max(60).nullable().catch(null),
    anglers:        z.number().int().min(1).max(30).nullable().catch(null),
    stay:           nullableStr,
    target:         nullableStr,
    deferred:       z.array(z.enum(ITEMS)).catch([]),
  }).partial(),
}).superRefine((d, ctx) => {
  if (d.action === 'send' && (d.text == null || d.text.trim() === '')) {
    ctx.addIssue({ code: 'custom', path: ['text'], message: 'send needs text' })
  }
  if (d.action === 'send' && d.asked === undefined) {
    ctx.addIssue({ code: 'custom', path: ['asked'], message: 'send needs asked (a topic, or null)' })
  }
  if (d.action === 'handoff' && d.handoffReason == null) {
    ctx.addIssue({ code: 'custom', path: ['handoffReason'], message: 'handoff needs a reason' })
  }
})

export type CloserDecision = z.infer<typeof decisionSchema>

export function parseCloserDecision(raw: unknown): CloserDecision {
  return decisionSchema.parse(raw)
}

const DECISION_TOOL = {
  name: 'closer_decision',
  description: 'Your decision for this turn: send one SMS, hand the thread to a person, or wait.',
  input_schema: {
    type: 'object' as const,
    properties: {
      action: { type: 'string', enum: ['send', 'handoff', 'wait'] },
      text: { type: ['string', 'null'], description: 'The SMS body when action is "send". No signature, no name.' },
      handoffReason: { type: ['string', 'null'], enum: [...HANDOFF_REASONS, null] },
      asked: {
        type: ['string', 'null'], enum: [...TOPICS, null],
        description: 'With every send: the ONE checklist item your SMS asks about, "other" for any other question, null when it asks nothing.',
      },
      extracted: {
        type: 'object',
        description: 'Everything the client has told us so far (form + all their messages). null when not known.',
        properties: {
          exact_date:     { type: ['string', 'null'], description: 'A concrete fishing date, YYYY-MM-DD' },
          month:          { type: ['string', 'null'], description: 'Month of the trip, YYYY-MM' },
          days:           { type: ['integer', 'null'], description: 'Number of fishing days' },
          anglers:        { type: ['integer', 'null'], description: 'How many will fish' },
          stay:           { type: ['string', 'null'], description: 'Where they stay (town / area)' },
          target:         { type: ['string', 'null'], description: 'Main target: species or style' },
          deferred:       {
            type: 'array', items: { type: 'string', enum: [...ITEMS] },
            description: 'Items the client left to us ("depends", "you decide", "not sure", "whatever is best"): the guide decides, never ask them again.',
          },
        },
      },
    },
    required: ['action', 'extracted'],
  },
}

// ─── The model as a function ──────────────────────────────────────────────────

interface CloserModelRequest {
  system: string
  user:   string
  /** A previous answer was rejected by the hard rules: why, so the model can fix it. */
  retryFeedback?: string
}

/** Returns the raw tool input; turn.ts validates it. */
export type CloserModel = (req: CloserModelRequest) => Promise<unknown>

export function anthropicCloserModel(apiKey: string, model = DEFAULT_CLOSER_MODEL): CloserModel {
  const client = new Anthropic({ apiKey })
  return async ({ system, user, retryFeedback }) => {
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: user }]
    if (retryFeedback != null) {
      messages[0] = { role: 'user', content: `${user}\n\n=== YOUR PREVIOUS ANSWER WAS REJECTED ===\n${retryFeedback}\nWrite it again without these problems, or hand over.` }
    }
    const response = await client.messages.create({
      model,
      max_tokens: 1024,
      system,
      messages,
      tools: [DECISION_TOOL],
      tool_choice: { type: 'tool', name: DECISION_TOOL.name },
    })
    const block = response.content.find(b => b.type === 'tool_use')
    if (block == null || block.type !== 'tool_use') throw new Error('closer: model returned no decision')
    return block.input
  }
}
