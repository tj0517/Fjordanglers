/**
 * Closer — where the bot's knowledge comes from. FA-S.01.
 *
 * One interface, `CloserKnowledgeSource`: given an inquiry, return
 *   destination — the country's Destination entry (or null: no entry → the bot states no fact or price)
 *   tone        — the Tone entries
 *   smsRules    — the SMS rules block
 *
 * Today (`agentKnowledgeSource`): Destination + Tone from `agent_knowledge` through the e-mail
 * agent's own loader (src/lib/ai/knowledge.ts — reused, not copied; every call reads the table,
 * so a change in /admin/knowledge applies at once), and the SMS rules from the file
 * config/sms-rules.ts. Where the SMS rules should live long-term (a new `agent_knowledge` kind,
 * or the file) is tj's decision — switching is a change to this one function.
 */

import { loadKnowledge, type KnowledgeEntry } from '@/lib/ai/knowledge'
import { SMS_RULES } from './config/sms-rules'
import type { CloserInquiry } from './state'

export interface CloserKnowledge {
  destination: KnowledgeEntry | null
  tone:        KnowledgeEntry[]
  smsRules:    string
}

export type CloserKnowledgeSource = (inquiry: Pick<CloserInquiry, 'tripCountry'>) => Promise<CloserKnowledge>

const agentKnowledgeSource: CloserKnowledgeSource = async inquiry => {
  const { entries } = await loadKnowledge({ country: inquiry.tripCountry })
  return {
    destination: entries.find(e => e.kind === 'destination') ?? null,
    tone:        entries.filter(e => e.kind === 'tone'),
    smsRules:    SMS_RULES,
  }
}

export function loadCloserKnowledge(
  inquiry: Pick<CloserInquiry, 'tripCountry'>,
  source: CloserKnowledgeSource = agentKnowledgeSource,
): Promise<CloserKnowledge> {
  return source(inquiry)
}
