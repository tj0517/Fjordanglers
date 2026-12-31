/**
 * One AI pass over one inquiry (FA-A.21): read the thread, ask the model once, save the summary,
 * change the phase if the rules allow it.
 *
 * The app calls it after every message that arrives or goes out, after the response is sent, and only
 * with its switch on; nothing here reads that switch. A pass never throws: when anything fails, the
 * message stays saved and the phase and the previous summary stay as they were.
 *
 * Order of passes. A pass takes a number before it reads the thread (`inquiry_ai_begin`), so a higher
 * number always means a thread read later. A summary is saved only over a lower number, and the phase
 * is changed only while no later pass has begun: the later one has read everything this one has.
 *
 * Log lines carry ids, counts and outcomes, never text, names or addresses.
 */

import type { DbClient } from '@fa/db/db-client'
import { readInquiry, type InquiryAnswer, type ThreadEntry } from '../ai/read-inquiry'
import { REPEAT_SKIP_REASON, isSuspicionReason } from '../ai/auto-send-guards'
import { decidePhase, sentPrice, type PhaseDecision, type PhaseState } from './ai-phase-rules'
import { warsawToday } from './dates'
import type { FunnelDeps } from './funnel-facts'
import { transition } from './state'

export interface AiPassDeps {
  anthropicApiKey: string | undefined
  funnel:          FunnelDeps
}

export type AiPassOutcome =
  /** The model failed, or something could not be read or written: nothing changed. */
  | 'failed'
  /** A later pass has already saved: this one is dropped whole. */
  | 'outdated'
  /** Someone else has just taken this inquiry, or it no longer waits (only with `onlyIfDue`). */
  | 'not_due'
  | 'summary_only'
  | 'phase_changed'

// ─── Reading ──────────────────────────────────────────────────────────────────

const GUIDE_EVENTS = ['guide.request_sent', 'guide.request_answered', 'guide.request_withdrawn'] as const
/** What counts as received: every inbound message, and an outbound one the provider took. */
const DELIVERED = ['received', 'sent', 'delivered', 'read']

async function readState(client: DbClient, inquiryId: string): Promise<PhaseState> {
  const [inquiry, changes, requests] = await Promise.all([
    client.from('inquiries').select('status').eq('id', inquiryId).single(),
    // `created_at`, not `occurred_at`: a correction of history carries a past date but is made now.
    client.from('inquiry_events').select('actor_kind, to_status, payload, created_at')
      .eq('inquiry_id', inquiryId).eq('type', 'status.changed').order('created_at', { ascending: false }),
    client.from('inquiry_events').select('created_at')
      .eq('inquiry_id', inquiryId).eq('type', 'guide.request_sent').order('created_at', { ascending: false }).limit(1),
  ])
  const error = inquiry.error ?? changes.error ?? requests.error
  if (error != null) throw new Error(`state not read: ${error.code}`)

  const status = inquiry.data!.status
  const manual = [
    changes.data!.find(e => e.actor_kind === 'admin')?.created_at,
    requests.data![0]?.created_at,
  ].filter(at => at != null).sort((a, b) => Date.parse(a) - Date.parse(b))
  const [latest] = changes.data!
  return {
    status,
    lastManualAt: manual.at(-1) ?? null,
    phaseSince:   latest?.to_status === status ? latest.created_at : null,
    lastEvidenceId: ((latest?.payload ?? {}) as { evidence_message_id?: string }).evidence_message_id ?? null,
  }
}

const GUIDE_ANSWERS: Record<string, string> = {
  accepted: 'accepted', declined: 'declined', other_dates: 'proposed other dates',
}

/** The thread as the AI reads it: the form, the messages that left drafts, the guide requests (also FA-A.26). */
export async function readThread(client: DbClient, inquiryId: string) {
  const [inquiryRead, messagesRead, eventsRead] = await Promise.all([
    client.from('inquiries')
      .select('created_at, source, message, requested_dates, party_size, trip_length, trip_country, brief, selected_option, postponed_until, deposit_paid_at')
      .eq('id', inquiryId).single(),
    client.from('messages').select('id, direction, counterpart, channel, status, body, occurred_at')
      .eq('inquiry_id', inquiryId).neq('status', 'draft').eq('automatic', false)
      .order('occurred_at', { ascending: true }).order('created_at', { ascending: true }),
    client.from('inquiry_events').select('type, payload, created_at')
      .eq('inquiry_id', inquiryId).in('type', [...GUIDE_EVENTS]),
  ])
  const error = inquiryRead.error ?? messagesRead.error ?? eventsRead.error
  if (error != null) throw new Error(`thread not read: ${error.code}`)
  const inquiry = inquiryRead.data!
  const messages = messagesRead.data!

  const entries: ThreadEntry[] = messages.map((m, i) => {
    const other = m.counterpart === 'guide' ? 'guide' as const : 'client' as const
    const inbound = m.direction === 'inbound'
    return {
      ref: `m${i + 1}`, kind: 'message', messageId: m.id,
      from: inbound ? other : 'fjordanglers', to: inbound ? 'fjordanglers' : other,
      channel: m.channel, delivered: DELIVERED.includes(m.status), at: m.occurred_at, text: m.body ?? '',
    }
  })
  eventsRead.data!.forEach((e, i) => {
    const payload = (e.payload ?? {}) as { answer?: string }
    const answered = e.type === 'guide.request_answered'
    entries.push({
      ref: `g${i + 1}`, kind: e.type === 'guide.request_sent' ? 'guide_request' : 'note', messageId: null,
      from: answered ? 'guide' : 'fjordanglers', to: answered ? 'fjordanglers' : 'guide',
      channel: 'panel', delivered: true, at: e.created_at,
      text: answered
        ? `[the guide answered our request: ${GUIDE_ANSWERS[payload.answer ?? ''] ?? 'answered'}]`
        : e.type === 'guide.request_sent' ? '[request sent to a guide from the panel]' : '[request to the guide withdrawn]',
    })
  })
  entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  // The form is the client's first message. An inquiry typed in by us without one has no such entry.
  if (inquiry.message?.trim()) {
    entries.unshift({
      ref: 'form', kind: 'form', messageId: null, from: 'client', to: 'fjordanglers',
      channel: inquiry.source ?? 'form', delivered: true, at: inquiry.created_at, text: inquiry.message,
    })
  }

  return {
    entries,
    lastMessageId: messages.at(-1)?.id ?? null,
    facts: {
      received_at:     inquiry.created_at,
      requested_dates: inquiry.requested_dates ?? [],
      party_size:      inquiry.party_size,
      trip_length:     inquiry.trip_length,
      country:         inquiry.trip_country,
      form_answers:    inquiry.brief,
      picked_option:   inquiry.selected_option,
      postponed_until: inquiry.postponed_until,
      deposit_paid:    inquiry.deposit_paid_at != null,
    },
  }
}

// ─── Writing ──────────────────────────────────────────────────────────────────

const clip = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`
}
const points = (list: string[]) => list.map(p => clip(p, 300)).filter(p => p !== '').slice(0, 10)

/**
 * Takes the labels of the entries ("m2", "g1") out of a text for people. The model is told not to use
 * them; this is for when it does. A number before the label means square metres, not a message.
 */
function withoutLabels(text: string, thread: ThreadEntry[]): string {
  const refs = thread.map(e => e.ref).filter(ref => /^[a-z]\d+$/.test(ref))
  if (refs.length === 0) return text
  const ref = `(?<![\\p{L}\\d])(?<!\\d\\s*)(?:${refs.join('|')})(?![\\p{L}\\d])`
  const list = `${ref}(?:\\s*(?:,|i|oraz|[-–/])\\s*${ref})*`
  const bracketed = new RegExp(`\\s*[(\\[]\\s*(?:wiadomo\\p{L}+\\s+)?${list}\\s*[)\\]]`, 'giu')
  const bare = new RegExp(`(?:(?<!\\p{L})(?:patrz|zob\\.|por\\.|według|wg|z|ze|w|we|od|do|o|po|na)\\s+)*${list}`, 'giu')
  const cleaned = text.replace(bracketed, '').replace(bare, '')
  if (cleaned === text) return text
  const tidy = cleaned
    .replace(/\s+/g, ' ').replace(/\s+([,.;:!?)])/g, '$1').replace(/[,;:]+(?=[,.;:])/g, '')
    .replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '')
  return /^\p{Lu}/u.test(text) ? tidy.charAt(0).toUpperCase() + tidy.slice(1) : tidy
}

/** The answer as people will read it. */
function forPeople(answer: InquiryAnswer, thread: ThreadEntry[]): InquiryAnswer {
  const clean = (text: string) => withoutLabels(text, thread)
  const { headline, agreed, missing, next_step: nextStep, whose_move } = answer.summary
  return {
    ...answer,
    reason:  clean(answer.reason),
    summary: {
      headline:  clean(headline) || 'Szczegóły w punktach',
      agreed:    agreed.map(clean),
      missing:   missing.map(clean),
      next_step: nextStep == null ? null : clean(nextStep),
      whose_move,
    },
  }
}
/** A positive whole number in a sane range, or unknown. */
const count = (n: number | null, max: number) => n != null && Number.isInteger(n) && n > 0 && n <= max ? n : null

const NO_RETURN_DATE = 'Kiedy klient chce wrócić: nie podał konkretnego terminu'

async function saveSummary(
  client: DbClient,
  inquiryId: string,
  pass: { run: number; readAt: string; lastMessageId: string | null },
  answer: InquiryAnswer,
  thread: ThreadEntry[],
  decision: PhaseDecision,
): Promise<boolean> {
  const { summary, trip } = answer
  const missing = points(summary.missing)
  if (decision.kind === 'refuse' && decision.refusal === 'no_usable_return_date') missing.push(NO_RETURN_DATE)
  const price = sentPrice(answer, thread)

  const { data, error } = await client
    .from('inquiry_ai_summaries')
    .update({
      headline: clip(summary.headline, 160),
      details:  {
        agreed:    points(summary.agreed),
        missing,
        next_step: summary.next_step?.trim() ? clip(summary.next_step, 300) : null,
        whose_move: summary.whose_move,
      },
      written_at:       new Date().toISOString(),
      up_to_message_id: pass.lastMessageId,
      // The country first: the funnel takes the part before the comma.
      trip_location:    trip.country?.trim() ? clip([trip.country.replaceAll(',', ' '), trip.region?.trim()].filter(Boolean).join(', '), 200) : null,
      trip_party_size:  count(trip.party_size, 100),
      trip_days:        count(trip.days, 365),
      value_cents:      price?.cents ?? null,
      value_currency:   price?.currency ?? null,
      saved_run:        pass.run,
      read_at:          pass.readAt,
    })
    .eq('inquiry_id', inquiryId)
    .lt('saved_run', pass.run)
    .select('inquiry_id')
  if (error != null) throw new Error(`summary not saved: ${error.code}`)
  return data.length > 0
}

async function isLatestRun(client: DbClient, inquiryId: string, run: number): Promise<boolean> {
  const { data, error } = await client
    .from('inquiry_ai_summaries').select('started_run').eq('inquiry_id', inquiryId).single()
  if (error != null) throw new Error(`run not read: ${error.code}`)
  return data.started_run === run
}

// ─── The pass ─────────────────────────────────────────────────────────────────

const errorName = (err: unknown) => {
  if (!(err instanceof Error)) return 'unknown error'
  const status = 'status' in err && typeof err.status === 'number' ? ` ${err.status}` : ''
  // Our own messages are fixed texts; a provider's may quote the request.
  return err.name === 'InquiryReadingError' || err.constructor === Error ? err.message : `${err.name}${status}`
}

export async function runInquiryAiPass(
  client: DbClient,
  inquiryId: string,
  deps: AiPassDeps,
  opts: { onlyIfDue?: boolean } = {},
): Promise<AiPassOutcome> {
  const log = (text: string) => console.log(`[inquiry-ai] ${inquiryId} ${text}`)
  try {
    const { data: begun, error } = await client.rpc('inquiry_ai_begin', {
      p_inquiry_id: inquiryId, p_only_if_due: opts.onlyIfDue ?? false,
    })
    if (error != null) throw new Error(`pass not started: ${error.code}`)
    if (begun.length === 0) return 'not_due'
    const [{ run, read_at: readAt }] = begun

    const [state, thread] = await Promise.all([readState(client, inquiryId), readThread(client, inquiryId)])
    const { answer: raw, usage } = await readInquiry(
      { today: warsawToday(), phase: state.status, facts: thread.facts, thread: thread.entries },
      deps.anthropicApiKey,
    )
    const answer = forPeople(raw, thread.entries)
    const tokens = `tokens=${usage.input}/${usage.output}`

    const proposal = decidePhase(answer, thread.entries, state)
    const pass = { run, readAt, lastMessageId: thread.lastMessageId }
    if (!await saveSummary(client, inquiryId, pass, answer, thread.entries, proposal)) {
      log(`run=${run} dropped: a later pass has saved ${tokens}`)
      return 'outdated'
    }
    if (proposal.kind !== 'move') {
      log(`run=${run} summary saved, phase ${state.status} ${proposal.kind === 'keep' ? 'kept' : `kept: ${answer.phase} refused (${proposal.refusal})`} ${tokens}`)
      return 'summary_only'
    }

    // The model took its time: decide again on the state of this moment. A person's click in the
    // meantime is now the last manual change, and the evidence is older than it.
    const now = await readState(client, inquiryId)
    const decision = decidePhase(answer, thread.entries, now)
    if (decision.kind !== 'move' || !await isLatestRun(client, inquiryId, run)) {
      log(`run=${run} summary saved, phase ${now.status} kept: the inquiry moved on during the pass ${tokens}`)
      return 'summary_only'
    }
    try {
      await transition(client, inquiryId, decision.to, {
        actor:             { kind: 'agent' },
        reason:            clip(answer.reason, 300),
        evidenceMessageId: decision.evidence.messageId,
        expectedFrom:      now.status,
        lostReasonCode:    decision.lostReasonCode,
        postponedUntil:    decision.postponedUntil,
        funnel:            deps.funnel,
      })
    } catch (err) {
      console.error(`[inquiry-ai] ${inquiryId} run=${run} summary saved, phase not changed: ${err instanceof Error ? err.name : 'unknown error'}`)
      return 'summary_only'
    }
    log(`run=${run} summary saved, phase ${now.status} → ${decision.to} ${tokens}`)
    return 'phase_changed'
  } catch (err) {
    console.error(`[inquiry-ai] ${inquiryId} failed: ${errorName(err)}`)
    return 'failed'
  }
}

// ─── Catching up ──────────────────────────────────────────────────────────────

/** Inquiries read at once in one batch; each is one model call. */
const CATCH_UP_BATCH = 5
const CATCH_UP_LOOKAHEAD = 200

/**
 * Of these inquiries, the ones that get no summary of their own until a message is added: a repeat of
 * a form sent within 24 h, and a form that looks like a robot's (tj, 2026-12-19).
 */
async function skippedForms(client: DbClient, inquiryIds: string[]): Promise<Set<string>> {
  const [decisions, messages] = await Promise.all([
    client.from('inquiry_events').select('inquiry_id, payload')
      .in('inquiry_id', inquiryIds).eq('type', 'agent.auto_send_decided'),
    client.from('messages').select('inquiry_id').in('inquiry_id', inquiryIds).neq('status', 'draft').eq('automatic', false),
  ])
  const error = decisions.error ?? messages.error
  if (error != null) throw new Error(`skipped forms not read: ${error.code}`)
  const withMessages = new Set(messages.data!.map(m => m.inquiry_id))
  return new Set(decisions.data!
    .filter(e => {
      const { reasons } = (e.payload ?? {}) as { reasons?: unknown }
      return Array.isArray(reasons) && reasons.some(r => r === REPEAT_SKIP_REASON || isSuspicionReason(r))
    })
    .map(e => e.inquiry_id)
    .filter(id => !withMessages.has(id)))
}

/**
 * The next batch of open inquiries that still wait for a pass: all of them after the switch is turned
 * on, later only those whose own pass failed. Safe to run again and in parallel with itself — which
 * inquiry waits, and who takes it, is decided in the database (`inquiry_ai_due`, `inquiry_ai_begin`).
 */
export async function runDueInquiryAiPasses(
  client: DbClient,
  deps: AiPassDeps,
): Promise<{ waiting: number; outcomes: Partial<Record<AiPassOutcome, number>> }> {
  const { data: due, error } = await client.rpc('inquiry_ai_due', { p_limit: CATCH_UP_LOOKAHEAD })
  if (error != null) throw new Error(`due inquiries not read: ${error.code}`)
  if (due.length === 0) return { waiting: 0, outcomes: {} }

  const skipped = await skippedForms(client, due)
  const waiting = due.filter(id => !skipped.has(id))
  const results = await Promise.all(
    waiting.slice(0, CATCH_UP_BATCH).map(id => runInquiryAiPass(client, id, deps, { onlyIfDue: true })),
  )
  const outcomes: Partial<Record<AiPassOutcome, number>> = {}
  for (const r of results) outcomes[r] = (outcomes[r] ?? 0) + 1
  return { waiting: waiting.length, outcomes }
}
