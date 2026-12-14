/**
 * Closer runtime — the wiring points. FA-S.01.
 *
 *   closerOnInquiryCreated(id)  — called after a new inquiry is saved (api/inquiries)       → first turn
 *   closerOnInboundMessage(id)  — called after an angler message is stored (inbound webhooks) → next turn
 *
 * Both do nothing unless CLOSER_SMS_ENABLED=on (default off): no model call, no event.
 * With it on, one turn runs and its outcome is written to `inquiry_events`
 * (`closer.turn_decided`, and `closer.handed_off` on a handoff). The message goes to the CONSOLE
 * channel — printed to the server log, never sent to a client; nothing is written to `messages`.
 * The SMS channel (FA-S.02) replaces the console adapter here and nowhere else.
 *
 * Not in src/lib/closer on purpose: the core stays free of channel implementations and of the
 * database; this file is where they meet.
 */

import { env } from '@/lib/env'
import { emitEvent, type EventClient } from '@/lib/events/emit'
import type { EventSource } from '@/lib/events/types'
import { consoleAdapter } from '@/lib/channels/console'
import type { ChannelAdapter } from '@/lib/channels/types'
import { getInquiryExperiences } from '@/lib/inquiries/experience-lookup'
import { createServiceClient } from '@/lib/supabase/server'
import { getCloserEvents, getCloserInquiries, getCloserThread, type CloserInquiryRow, type CloserThreadRow } from '@/lib/supabase/queries'
import { loadCloserKnowledge, type CloserKnowledgeSource } from '@/lib/closer/knowledge'
import { anthropicCloserModel, DEFAULT_CLOSER_MODEL, type CloserModel } from '@/lib/closer/reply'
import type { SendKind } from '@/lib/closer/rules'
import { buildState } from '@/lib/closer/state'
import { priorCloserState, threadToMessages, toCloserInquiry, type CloserEventRow } from '@/lib/closer/thread'
import { closerTurn, type TurnResult } from '@/lib/closer/turn'

export function closerEnabled(): boolean {
  return env.CLOSER_SMS_ENABLED === 'on'
}

/** Everything the runtime touches outside the core — swapped in tests. */
export interface CloserDeps {
  load: (inquiryId: string) => Promise<{
    row:       CloserInquiryRow
    pageTitle: string | null
    thread:    CloserThreadRow[]
    events:    CloserEventRow[]
  } | null>
  emit:      (event: { inquiryId: string; type: 'closer.turn_decided' | 'closer.handed_off'; source: EventSource; payload: Record<string, unknown> }) => Promise<void>
  channel:   ChannelAdapter
  /** Name written to the event, so the data says where the message went. */
  channelName: string
  model:     CloserModel | null
  knowledge?: CloserKnowledgeSource
  now:       () => Date
}

function defaultDeps(): CloserDeps {
  const client: EventClient = createServiceClient()
  return {
    load: async inquiryId => {
      const [row] = await getCloserInquiries(client, { id: inquiryId })
      if (row == null) return null
      const [pages, thread, events] = await Promise.all([
        getInquiryExperiences([row]),
        getCloserThread(client, inquiryId),
        getCloserEvents(client, inquiryId),
      ])
      return { row, pageTitle: pages.get(row.id)?.name ?? null, thread, events }
    },
    emit: async e => {
      await emitEvent(client, { inquiryId: e.inquiryId, type: e.type, actor: { kind: 'agent' }, source: e.source, channel: null, payload: e.payload })
    },
    channel:     consoleAdapter,
    channelName: 'console',
    model:       env.ANTHROPIC_API_KEY != null ? anthropicCloserModel(env.ANTHROPIC_API_KEY, env.CLOSER_MODEL ?? DEFAULT_CLOSER_MODEL) : null,
    now:         () => new Date(),
  }
}

export function closerOnInquiryCreated(inquiryId: string, deps?: CloserDeps): Promise<TurnResult | null> {
  return runCloserTurn(inquiryId, 'first', 'app', deps)
}

export function closerOnInboundMessage(inquiryId: string, deps?: CloserDeps): Promise<TurnResult | null> {
  return runCloserTurn(inquiryId, 'reply', 'webhook', deps)
}

/** One turn. Null when the flag is off or the inquiry does not exist. Never throws past the caller's try. */
async function runCloserTurn(
  inquiryId: string,
  kind: SendKind,
  source: EventSource,
  deps?: CloserDeps,
): Promise<TurnResult | null> {
  if (!closerEnabled()) return null
  const d = deps ?? defaultDeps()

  const loaded = await d.load(inquiryId)
  if (loaded == null) return null

  const inquiry = toCloserInquiry(loaded.row, loaded.pageTitle)
  const prior = priorCloserState(loaded.events)
  const messages = [...threadToMessages(loaded.thread), ...prior.consoleMessages]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
  const knowledge = await loadCloserKnowledge(inquiry, d.knowledge)
  const state = buildState({
    inquiry, messages, extracted: prior.extracted, handedOff: prior.handedOff, asked: prior.asked,
  })

  const blocked = (gateReason: string): TurnResult => ({
    action: 'blocked', text: null, asked: null, handoffReason: null, extracted: state.known, gateReason,
    draftViolations: [], rejectedDrafts: [],
  })

  const result: TurnResult =
    inquiry.phone == null || inquiry.phone.trim() === '' ? blocked('no phone number on the inquiry')
    : d.model == null ? blocked('ANTHROPIC_API_KEY not set')
    : await closerTurn({ state, kind, now: d.now(), knowledge, model: d.model })

  if (result.text != null && inquiry.phone != null) {
    await d.channel.send({ to: inquiry.phone, body: result.text })
  }

  await d.emit({
    inquiryId, type: 'closer.turn_decided', source,
    payload: {
      kind,
      action:         result.action,
      handoff_reason: result.handoffReason,
      gate_reason:    result.gateReason,
      extracted:      result.extracted,
      asked:          result.asked,
      violations:     result.draftViolations.flat().map(v => v.rule),
      chars:          result.text?.length ?? 0,
      channel:        d.channelName,
    },
  })
  if (result.action === 'handoff') {
    await d.emit({ inquiryId, type: 'closer.handed_off', source, payload: { reason: result.handoffReason } })
  }
  return result
}
