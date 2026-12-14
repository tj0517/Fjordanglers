/**
 * Closer — one turn: gate → model → checklist → hard-rule filter → decision. FA-S.01.
 *
 * Nothing leaves this function that breaks a hard rule:
 *   - the gate (rules.sendGate) decides whether the bot may write at all, before any model call;
 *   - a draft is checked by rules.checkDraft; a rejected draft gets one retry with the reasons,
 *     and if that fails too the thread goes to a person (rules_rejected) and nothing is sent;
 *   - "ready for an offer" is decided by the checklist in code, not by the model.
 *
 * Handoff (tj 2026-12-13): when everything for an offer is known, ONE closing SMS, then silence.
 * Every other handoff reason: nothing is sent.
 *
 * Pure apart from the injected model: no database, no channel.
 */

import { buildCloserPrompt, closingSms } from './config/prompt'
import type { CloserKnowledge } from './knowledge'
import { checkDraft, sendGate, withFirstIntro, withSignature, type SendKind, type Violation } from './rules'
import { parseCloserDecision, type CloserModel, type HandoffReason } from './reply'
import { clientText, mergeExtracted, missingForOffer, type AskedTopic, type ConversationState, type Extracted } from './state'

type TurnAction = 'send' | 'handoff' | 'wait' | 'blocked'

export interface TurnResult {
  action:        TurnAction
  /** The SMS to send (signature included) — for 'send', and for the closing SMS of a ready_for_offer handoff. */
  text:          string | null
  /** What the sent SMS asks about (the model's `asked`); kept so the next turns never ask it again. */
  asked:         AskedTopic | null
  handoffReason: HandoffReason | null
  /** Known after this turn: form + everything extracted so far. */
  extracted:     Extracted
  /** Why the gate said no ('blocked'). */
  gateReason:    string | null
  /** Violations of every draft the model wrote this turn, before the filter. Empty array = clean draft. */
  draftViolations: Violation[][]
  /** Drafts the filter rejected (for the replay report). */
  rejectedDrafts:  string[]
}

/** The closing SMS (wording in config/prompt.ts), signed. */
export function closingText(isFirst: boolean, firstName: string): string {
  return isFirst ? withFirstIntro(closingSms(), firstName) : withSignature(closingSms())
}

export async function closerTurn(params: {
  state:     ConversationState
  kind:      SendKind
  now:       Date
  knowledge: CloserKnowledge
  model:     CloserModel
}): Promise<TurnResult> {
  const { state, kind, now, knowledge, model } = params
  const result = (r: Partial<TurnResult> & Pick<TurnResult, 'action'>): TurnResult => ({
    text: null, asked: null, handoffReason: null, extracted: state.known, gateReason: null,
    draftViolations: [], rejectedDrafts: [], ...r,
  })

  const gate = sendGate(state, kind, now)
  if (!gate.allowed) return result({ action: 'blocked', gateReason: gate.reason })

  const isFirst = kind === 'first'
  const ctx = {
    isFirst,
    knowledgeText: knowledge.destination?.body ?? '',
    askedBefore:   state.asked,
    clientText:    clientText(state),
    botTextBefore: state.messages.filter(m => m.author === 'bot').map(m => m.body).join('\n'),
  }

  // Form complete before anyone wrote: the closing SMS is the first message.
  if (isFirst && state.missing.length === 0) {
    return closing(state.known)
  }

  const prompt = buildCloserPrompt(state, kind, knowledge, now)
  const draftViolations: Violation[][] = []
  const rejectedDrafts: string[] = []
  let extracted = state.known
  let retryFeedback: string | undefined

  for (let attempt = 0; attempt < 2; attempt++) {
    let decision
    try {
      decision = parseCloserDecision(await model({ ...prompt, retryFeedback }))
    } catch (err) {
      console.error('[closer] model answer rejected:', err instanceof Error ? err.message : err)
      return result({ action: 'handoff', handoffReason: 'model_error', extracted, draftViolations, rejectedDrafts })
    }

    extracted = mergeExtracted(state.known, decision.extracted)
    const missing = missingForOffer(state.inquiry, extracted)

    // Ready for an offer: decided by the checklist, whatever the model chose.
    if (missing.length === 0 && !(decision.action === 'handoff' && decision.handoffReason !== 'ready_for_offer')) {
      return closing(extracted, draftViolations, rejectedDrafts)
    }

    if (decision.action === 'handoff') {
      // The model says "ready" but the checklist disagrees: not sure what it saw — a person decides.
      const reason: HandoffReason = decision.handoffReason === 'ready_for_offer' ? 'unsure' : decision.handoffReason!
      return result({ action: 'handoff', handoffReason: reason, extracted, draftViolations, rejectedDrafts })
    }

    if (decision.action === 'wait') {
      return result({ action: 'wait', extracted, draftViolations, rejectedDrafts })
    }

    // The first SMS opens with the intro and has no signature (code, not the model); later ones are signed.
    const text = isFirst ? withFirstIntro(decision.text!, state.inquiry.firstName) : withSignature(decision.text!)
    const asked = decision.asked ?? null
    const violations = checkDraft(text, { ...ctx, asked })
    draftViolations.push(violations)
    if (violations.length === 0) {
      return result({ action: 'send', text, asked, extracted, draftViolations, rejectedDrafts })
    }
    rejectedDrafts.push(text)
    retryFeedback = violations.map(v => `- ${v.rule}: ${v.detail}`).join('\n')
  }

  return result({ action: 'handoff', handoffReason: 'rules_rejected', extracted, draftViolations, rejectedDrafts })

  function closing(known: Extracted, dv: Violation[][] = [], rd: string[] = []): TurnResult {
    const text = closingText(isFirst, state.inquiry.firstName)
    const violations = checkDraft(text, ctx)
    // The closing text is fixed; if it ever broke a rule, hand over in silence rather than send it.
    if (violations.length > 0) {
      return result({ action: 'handoff', handoffReason: 'rules_rejected', extracted: known, draftViolations: [...dv, violations], rejectedDrafts: [...rd, text] })
    }
    return result({ action: 'handoff', handoffReason: 'ready_for_offer', text, extracted: known, draftViolations: dv, rejectedDrafts: rd })
  }
}

