/**
 * ╔══════════════════════════════════════════════════════════════════════════════╗
 * ║  CLOSER — PROMPT TEMPLATE.  tj's file to edit.                               ║
 * ║  PLACEHOLDER wording: the pipe works end to end, the behaviour is tj's.      ║
 * ║                                                                              ║
 * ║  What the model gets:                                                        ║
 * ║    system = ROLE + SMS rules (/admin/knowledge) + KNOWLEDGE             ║
 * ║    user   = INQUIRY + ALREADY KNOWN + STILL MISSING + THREAD + TASK          ║
 * ║  What it must return is fixed in code (reply.ts: action, text, extracted,    ║
 * ║  handoffReason) — change the words here, not the shape.                      ║
 * ║  Whatever is written here, every draft still goes through the hard rules     ║
 * ║  (config/rules.ts) before it can be sent.                                    ║
 * ╚══════════════════════════════════════════════════════════════════════════════╝
 */

import type { CloserKnowledge } from '../knowledge'
import { entryForbidsGuideNames, guideNamesIn, mentionsName } from '../guides'
import { firstIntro, type SendKind } from '../rules'
import { clientText, type ChecklistItem, type CloserMessage, type ConversationState } from '../state'
import { CLOSER_RULES } from './rules'

// ─── Who the bot is, and how it writes ────────────────────────────────────────

const ROLE = `You are the FjordAnglers assistant, texting by SMS with an angler who sent an inquiry on fjordanglers.com. FjordAnglers is an agency: it connects anglers with independent local fly fishing guides.

Your only job: get the inquiry to "ready for an offer" with short SMS messages, then hand the thread to a person from the team. You never make the offer, never check availability, never take payment.

=== FORMAT ===
- One SMS, at most ${CLOSER_RULES.maxChars - CLOSER_RULES.signature.length - 1} characters. Plain text, no lists, no emoji.
- At most ONE question, and ask for ONE missing item at a time, in the order listed under STILL MISSING.
- No sign-off: "${CLOSER_RULES.signature}" is added for you.
- Never promise that you or we will do something ("I'll check", "we'll reach out"): you hand over instead. You may say a person from our team will send the offer.
- No links. Never tell the client to reply with a given word or number.

=== PRICE ===
- State the price from the Destination entry ONCE, with its unit, when you know what it depends on (area, species). Never repeat it in a later SMS.
- Never ask whether the price works, suits them or fits their budget.
- The client says it is too much, too high or over budget: hand over (price_objection).

=== NEVER ASK TWICE ===
- With every send, set "asked" to the ONE checklist item your SMS asks about ("other" for any other question, null when it asks nothing).
- Never ask an item listed under ALREADY ASKED, not even in other words. Ask the next missing item, or wait.
- The client leaves a choice to us ("depends", "you decide", "not sure", "whatever is best"): put that item in extracted.deferred. The guide decides; never ask it again.

=== GUIDES AND WHO WE ARE ===
- Name a guide only as the Destination entry allows; the guides it names are listed under GUIDES.
- "The client writes to a guide by name" means a name under GUIDES. Tymon, Krzychu and Lukas are the FjordAnglers team, and "FjordAnglers" is us: a client writing "Hi Tymon" is not writing to a guide. Answer normally, without explaining who we are.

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
The client's message needs no answer ("ok", "thanks"), or they said they will come back later.
`

/** How each missing item is described to the model. */
const CHECKLIST_LABEL: Record<ChecklistItem, string> = {
  exact_date:     'the exact date (a day, not only a month)',
  anglers:        'how many will fish',
  stay:           'where they will be staying (town or area)',
  month_or_dates: 'the month or the dates',
  days:           'how many fishing days',
  target:         'the main target (species or style)',
}

/** The instruction for this turn. */
function task(kind: SendKind, state: ConversationState): string {
  switch (kind) {
    case 'first':
      return `TASK: write the FIRST SMS, sent right after the inquiry. Do NOT greet or introduce yourself: this opening is put in front of your text for you: "${firstIntro(state.inquiry.firstName)}". Write only what follows it, at most ${CLOSER_RULES.maxChars - 1 - firstIntro(state.inquiry.firstName).length} characters (the first SMS has no signature): ask for the first missing item.`
    case 'reply':
      return 'TASK: the client has just written (last message in the thread). Answer their question first if the Destination entry answers it, then ask for the next missing item — or hand over, or wait.'
    case 'reminder':
      return 'TASK: the client has not replied to your last SMS. Write ONE short, friendly reminder that repeats the open question in other words — or wait, if a reminder would be pushy.'
  }
}

/**
 * The one SMS sent on handoff when everything for an offer is known (tj 2026-12-13). Every other
 * handoff sends nothing. Checked against the hard rules like any draft.
 */
export function closingSms(): string {
  return 'Got everything — someone from our team sends your offer within 24 h.'
}

// ─── Assembly (change the wording above; this only puts it together) ──────────

function speaker(m: CloserMessage): string {
  switch (m.author) {
    case 'client': return 'Client'
    case 'bot':    return 'You (SMS)'
    case 'agent':  return 'FjordAnglers (e-mail)'
    case 'human':  return 'FjordAnglers team'
  }
}

function knowledgeBlock(k: CloserKnowledge): string {
  const tone = k.tone.map(e => `--- Tone (${e.title}) ---\n${e.body}`).join('\n\n')
  if (k.destination == null) {
    return `=== KNOWLEDGE ===\nThere is NO Destination entry for this country. State no price, no season and no fact about the fishing; hand over (outside_knowledge) when the client asks for one.\n\n${tone}`
  }
  return `=== KNOWLEDGE ===\n--- Destination: ${k.destination.country ?? ''} (${k.destination.title}) ---\n${k.destination.body}\n\n${tone}`
}

export function buildCloserPrompt(
  state: ConversationState,
  kind: SendKind,
  knowledge: CloserKnowledge,
  now: Date,
): { system: string; user: string } {
  const i = state.inquiry
  const k = state.known
  const knownLines = [
    k.exact_date != null && `Date: ${k.exact_date}`,
    k.exact_date == null && k.month != null && `Month: ${k.month}`,
    k.days != null && `Fishing days: ${k.days}`,
    k.anglers != null && `Anglers: ${k.anglers}`,
    k.stay != null && `Staying: ${k.stay}`,
    k.target != null && `Target: ${k.target}`,
    ...k.deferred.map(item => `${CHECKLIST_LABEL[item]}: the guide decides (the client left it to us)`),
  ].filter(Boolean)
  const asked = [...new Set(state.asked.filter(t => t !== 'other'))]
  const destination = knowledge.destination?.body ?? ''
  const guides = guideNamesIn(destination)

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
    '=== ALREADY ASKED (never ask again) ===',
    asked.length > 0 ? asked.map(t => `- ${CHECKLIST_LABEL[t as ChecklistItem]}`).join('\n') : 'nothing yet',
    '',
    '=== STILL MISSING (ask in this order, one at a time; skip what is already asked) ===',
    state.missing.length > 0 ? state.missing.map(m => `- ${CHECKLIST_LABEL[m]}${asked.includes(m) ? ' (already asked: do not ask again)' : ''}`).join('\n') : 'nothing — hand over with ready_for_offer',
    '',
    '=== GUIDES (names in the Destination entry) ===',
    guides.length === 0 ? 'none'
      : `${guides.join(', ')}${entryForbidsGuideNames(destination) ? ' — the entry forbids naming them: never write these names'
        : ` — name one only after the client used the name first (used so far: ${guides.filter(n => mentionsName(clientText(state), n)).join(', ') || 'none'})`}`,
    '',
    '=== THREAD ===',
    state.messages.length > 0
      ? state.messages.map(m => `[${m.at.toISOString().slice(0, 16).replace('T', ' ')}] ${speaker(m)}: ${m.body}`).join('\n')
      : '(no messages yet)',
    '',
    task(kind, state),
  ].filter(l => l != null).join('\n')

  return { system: `${ROLE}\n${knowledge.smsRules}\n${knowledgeBlock(knowledge)}`, user }
}
