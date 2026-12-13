/**
 * Closer — one model call per turn. FA-S.01.
 *
 * buildCloserPrompt(state, kind, knowledge) → { system, user }
 * parseCloserDecision(raw) → CloserDecision (zod; anything malformed is an error)
 * anthropicCloserModel() → the model as a plain function, so the turn (turn.ts), the replay
 *   and the tests can swap it.
 *
 * The model is forced to answer through one tool, `closer_decision`, so its answer is always a
 * JSON object; zod then decides whether it is one we accept.
 *
 * Knowledge comes from loadKnowledge (src/lib/ai/knowledge.ts) — the same loader and the same
 * rows as the e-mail agent. Only the Destination and Tone entries are used (tj 2026-12-13): the
 * e-mail Instructions entry is replaced by SMS_RULES.
 */

import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import type { KnowledgeEntry } from '@/lib/ai/knowledge'
import { MAX_SMS_CHARS, SIGNATURE, type SendKind } from './rules'
import { SMS_RULES } from './sms-rules'
import type { ChecklistItem, CloserMessage, ConversationState } from './state'

/** Same model as the e-mail agent (src/lib/ai/draft-reply.ts); CLOSER_MODEL overrides it. */
export const DEFAULT_CLOSER_MODEL = 'claude-sonnet-4-6'

// ─── The decision ─────────────────────────────────────────────────────────────

export const HANDOFF_REASONS = [
  'ready_for_offer',   // everything for an offer is known
  'price_objection',   // too expensive / over budget
  'complaint',         // complaint or problem
  'wants_call',        // asks for a call or to talk to someone
  'guide_contact',     // asks for the guide's contact
  'ready_to_pay',      // wants to pay / book now
  'outside_knowledge', // a question the Destination entry does not answer
  'unsure',            // the model is not sure what to do
] as const
export type ModelHandoffReason = (typeof HANDOFF_REASONS)[number]

/** Reasons only code sets. */
export type HandoffReason = ModelHandoffReason | 'rules_rejected' | 'model_error'

const nullableStr = z.string().trim().min(1).nullable().catch(null)

export const decisionSchema = z.object({
  action:        z.enum(['send', 'handoff', 'wait']),
  text:          z.string().nullable().optional(),
  handoffReason: z.enum(HANDOFF_REASONS).nullable().optional(),
  extracted: z.object({
    exact_date:     nullableStr,
    month:          nullableStr,
    days:           z.number().int().min(1).max(60).nullable().catch(null),
    anglers:        z.number().int().min(1).max(30).nullable().catch(null),
    price_accepted: z.boolean().nullable().catch(null),
    stay:           nullableStr,
    target:         nullableStr,
  }).partial(),
}).superRefine((d, ctx) => {
  if (d.action === 'send' && (d.text == null || d.text.trim() === '')) {
    ctx.addIssue({ code: 'custom', path: ['text'], message: 'send needs text' })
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
      text: { type: ['string', 'null'], description: 'The SMS body when action is "send". No signature — it is added for you.' },
      handoffReason: { type: ['string', 'null'], enum: [...HANDOFF_REASONS, null] },
      extracted: {
        type: 'object',
        description: 'Everything the client has told us so far (form + all their messages). null when not known.',
        properties: {
          exact_date:     { type: ['string', 'null'], description: 'A concrete fishing date, YYYY-MM-DD' },
          month:          { type: ['string', 'null'], description: 'Month of the trip, YYYY-MM' },
          days:           { type: ['integer', 'null'], description: 'Number of fishing days' },
          anglers:        { type: ['integer', 'null'], description: 'How many will fish' },
          price_accepted: { type: ['boolean', 'null'], description: 'true only when the client accepted the price range you gave' },
          stay:           { type: ['string', 'null'], description: 'Where they stay (town / area)' },
          target:         { type: ['string', 'null'], description: 'Main target: species or style' },
        },
      },
    },
    required: ['action', 'extracted'],
  },
}

// ─── The prompt ───────────────────────────────────────────────────────────────

const CHECKLIST_LABEL: Record<ChecklistItem, string> = {
  exact_date:     'the exact date (a day, not only a month)',
  anglers:        'how many will fish',
  price_accepted: 'whether the price range works for them (give the range from the Destination entry, then ask)',
  stay:           'where they will be staying (town or area)',
  month_or_dates: 'the month or the dates',
  days:           'how many fishing days',
  target:         'the main target (species or style)',
}

const ROLE = `You are the FjordAnglers assistant, texting by SMS with an angler who sent an inquiry on fjordanglers.com. FjordAnglers is an agency: it connects anglers with independent local fly fishing guides.

Your only job: get the inquiry to "ready for an offer" with short SMS messages, then hand the thread to a person from the team. You never make the offer, never check availability, never take payment.

=== FORMAT ===
- One SMS, at most ${MAX_SMS_CHARS - SIGNATURE.length - 1} characters. Plain text, no lists, no emoji.
- At most ONE question, and ask for ONE missing item at a time, in the order listed under STILL MISSING.
- Use the client's first name only in the first message.
- No sign-off: "${SIGNATURE}" is added for you.
- Never write "I'll check", "I'll reach out", "we'll get back to you" or any promise that you or we will do something: you hand over instead. You may say that a person from our team will send the offer.
- No links. Never tell the client to reply with a given word or number.

=== WHEN TO HAND OVER (action "handoff", no text) ===
ready_for_offer — nothing is missing any more.
price_objection — the client finds the price too high or over budget.
complaint — a complaint or a problem.
wants_call — asks for a call or to talk to a person.
guide_contact — asks for the guide's phone, e-mail or contact.
ready_to_pay — wants to pay or book right now.
outside_knowledge — asks something the Destination entry does not answer.
unsure — you are not sure what to do.

=== WHEN TO WAIT (action "wait", no text) ===
The client's message needs no answer ("ok", "thanks", "I'll get back to you"), or they said they will come back later.
`

function kindTask(kind: SendKind, state: ConversationState): string {
  switch (kind) {
    case 'first':
      return `TASK: write the FIRST SMS, sent right after the inquiry. Greet ${state.inquiry.firstName} by first name, say plainly that you are the FjordAnglers assistant and that a person from our team takes over to send the offer, then ask for the first missing item.`
    case 'reply':
      return 'TASK: the client has just written (last message in the thread). Answer their question first if the Destination entry answers it, then ask for the next missing item — or hand over, or wait.'
    case 'reminder':
      return 'TASK: the client has not replied to your last SMS for 20 hours. Write ONE short, friendly reminder that repeats the open question in other words. If a reminder would be pushy (they said they will come back later), wait.'
  }
}

function speaker(m: CloserMessage): string {
  switch (m.author) {
    case 'client': return 'Client'
    case 'bot':    return 'You (SMS)'
    case 'agent':  return 'FjordAnglers (e-mail)'
    case 'human':  return 'FjordAnglers team'
  }
}

function knowledgeBlock(knowledge: KnowledgeEntry[]): string {
  const used = knowledge.filter(e => e.kind === 'destination' || e.kind === 'tone')
  if (!used.some(e => e.kind === 'destination')) {
    return '=== KNOWLEDGE ===\nThere is NO Destination entry for this country. State no price, no season and no fact about the fishing; hand over (outside_knowledge) when the client asks for one.\n' +
      used.map(e => `--- Tone (${e.title}) ---\n${e.body}`).join('\n')
  }
  return '=== KNOWLEDGE ===\n' + used.map(e =>
    `--- ${e.kind === 'destination' ? `Destination: ${e.country ?? ''}` : 'Tone'} (${e.title}) ---\n${e.body}`,
  ).join('\n\n')
}

export function buildCloserPrompt(
  state: ConversationState,
  kind: SendKind,
  knowledge: KnowledgeEntry[],
  now: Date,
): { system: string; user: string } {
  const i = state.inquiry
  const k = state.known
  const knownLines = [
    k.exact_date != null && `Date: ${k.exact_date}`,
    k.exact_date == null && k.month != null && `Month: ${k.month}`,
    k.days != null && `Fishing days: ${k.days}`,
    k.anglers != null && `Anglers: ${k.anglers}`,
    k.price_accepted === true && 'Price: accepted',
    k.stay != null && `Staying: ${k.stay}`,
    k.target != null && `Target: ${k.target}`,
  ].filter(Boolean)

  const user = [
    '=== INQUIRY ===',
    `Client first name: ${i.firstName}`,
    `Country: ${i.tripCountry ?? 'unknown'}`,
    i.pageTitle != null ? `Trip page they came from (a hint only, not their choice): ${i.pageTitle}` : null,
    `Trip length: ${state.kind === 'day' ? 'one day' : 'several days'}`,
    i.formText != null ? `What they wrote in the form: "${i.formText}"` : 'They wrote nothing in the form.',
    `Inquiry sent: ${i.createdAt.toISOString().slice(0, 10)} · today: ${now.toISOString().slice(0, 10)}`,
    '',
    '=== ALREADY KNOWN (never ask again) ===',
    knownLines.length > 0 ? knownLines.join('\n') : 'nothing yet',
    '',
    '=== STILL MISSING (ask in this order, one at a time) ===',
    state.missing.length > 0 ? state.missing.map(m => `- ${CHECKLIST_LABEL[m]}`).join('\n') : 'nothing — hand over with ready_for_offer',
    '',
    '=== THREAD ===',
    state.messages.length > 0
      ? state.messages.map(m => `[${m.at.toISOString().slice(0, 16).replace('T', ' ')}] ${speaker(m)}: ${m.body}`).join('\n')
      : '(no messages yet)',
    '',
    kindTask(kind, state),
  ].filter(l => l != null).join('\n')

  return { system: `${ROLE}\n${SMS_RULES}\n${knowledgeBlock(knowledge)}`, user }
}

// ─── The model as a function ──────────────────────────────────────────────────

export interface CloserModelRequest {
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
