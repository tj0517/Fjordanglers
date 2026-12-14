/**
 * FA-S.02 — a Closer thread's state for the admin list, from its events alone (pure).
 *
 *   taken_over  — tj took it over or stopped the bot (closer.human_took_over)
 *   handed_over — the bot handed it to a person (closer.handed_off) or the client replied STOP
 *   open        — the bot is still in it
 */

export type CloserThreadState = 'open' | 'handed_over' | 'taken_over'

export interface CloserThreadSummary {
  state:       CloserThreadState
  optedOut:    boolean
  smsSent:     number
  lastAt:      string | null
  /** Why it was handed over, when it was (closer.handed_off payload.reason). */
  reason:      string | null
}

export function summariseCloserThread(events: readonly { type: string; occurred_at: string; payload: Record<string, unknown> | null }[]): CloserThreadSummary {
  let takenOver = false
  let handedOff = false
  let optedOut = false
  let smsSent = 0
  let reason: string | null = null
  for (const e of events) {
    if (e.type === 'closer.human_took_over') takenOver = true
    if (e.type === 'closer.handed_off') {
      handedOff = true
      reason = typeof e.payload?.reason === 'string' ? e.payload.reason : reason
    }
    if (e.type === 'closer.sms_opted_out') optedOut = true
    if (e.type === 'closer.turn_decided' && e.payload?.action === 'send' && e.payload.send_error == null) smsSent++
  }
  return {
    state:   takenOver ? 'taken_over' : handedOff || optedOut ? 'handed_over' : 'open',
    optedOut,
    smsSent,
    lastAt:  events.at(-1)?.occurred_at ?? null,
    reason:  optedOut && !handedOff ? 'client replied STOP' : reason,
  }
}
