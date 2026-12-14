/**
 * Closer runtime — where the core meets the database and the channel. FA-S.01, FA-S.02.
 *
 *   closerNightSweep()          — the cron (/api/cron/closer-night, every 5 min): new inquiries
 *                                 with a US/CA phone, in the night window, no human reply after
 *                                 CLOSER_DELAY_MINUTES → the bot's first SMS
 *   closerOnInboundMessage(id)  — the Twilio webhook, after a client's SMS is stored → next turn
 *
 * Nothing runs unless CLOSER_SMS_ENABLED=on (default off): no model call, no event, no SMS.
 * CLOSER_CHANNEL picks where the message goes: 'console' (default, printed, never sent) or 'sms'
 * (Twilio). Before any turn: the phone must be a valid US/Canadian number, not opted out, and — when
 * CLOSER_SMS_TEST_NUMBERS is set — on that list. A reply comes only within CLOSER_ACTIVE_MINUTES of
 * the bot's first SMS; after that, after a handoff, or once tj takes over, the bot is silent.
 *
 * Every turn writes `closer.turn_decided` (and `closer.handed_off` on a handoff). An SMS that went
 * out is stored by `record_closer_sms_outbound` (messages row + message.sent + closer.sms_sent).
 *
 * Not in src/lib/closer on purpose: the core stays free of channels and of the database.
 */

import { isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'
import { env } from '@/lib/env'
import { emitEvent, type EventClient } from '@/lib/events/emit'
import type { EventSource } from '@/lib/events/types'
import { consoleAdapter, maskRecipient } from '@/lib/channels/console'
import { twilioSmsAdapter } from '@/lib/channels/sms'
import type { ChannelAdapter } from '@/lib/channels/types'
import { NOT_A_NEW_CLIENT_REASONS } from '@/lib/ai/auto-send-guards'
import { getInquiryExperiences } from '@/lib/inquiries/experience-lookup'
import { createServiceClient } from '@/lib/supabase/server'
import {
  getAutoSendSkipReasons, getCloserEvents, getCloserInquiries, getCloserNightCandidates, getCloserThread, isSmsOptedOut,
  type CloserInquiryRow, type CloserThreadRow,
} from '@/lib/supabase/queries'
import { loadCloserKnowledge, type CloserKnowledgeSource } from '@/lib/closer/knowledge'
import { anthropicCloserModel, DEFAULT_CLOSER_MODEL, type CloserModel } from '@/lib/closer/reply'
import { smsRecipient, type SendKind } from '@/lib/closer/rules'
import { buildState } from '@/lib/closer/state'
import { priorCloserState, threadToMessages, toCloserInquiry, type CloserEventRow } from '@/lib/closer/thread'
import { closerTurn, type TurnResult } from '@/lib/closer/turn'
import { firstTurnDue, inNightWindow, sweepSpan, withinBotHour, type NightConfig } from '@/lib/closer-sms/night'
import { claimCloserTurn, recordSmsOutbound, releaseCloserTurn } from '@/lib/closer-sms/store'
import { sendSilenceNotice, type SilenceNotice } from '@/lib/closer-sms/notify'

function closerEnabled(): boolean {
  return env.CLOSER_SMS_ENABLED === 'on'
}

function nightConfig(): NightConfig {
  return {
    fromHour:      env.CLOSER_NIGHT_FROM_HOUR,
    toHour:        env.CLOSER_NIGHT_TO_HOUR,
    tz:            env.CLOSER_NIGHT_TZ,
    delayMinutes:  env.CLOSER_DELAY_MINUTES,
    activeMinutes: env.CLOSER_ACTIVE_MINUTES,
  }
}

/** The agent's skip reason when the Closer has the inquiry at night (agent.auto_send_decided). */
export const EMAIL_AGENT_NIGHT_SKIP_REASON = 'night: the Closer covers this US/CA inquiry by SMS (EMAIL_AGENT_NIGHT_REPLIES=off)'

/**
 * The e-mail agent stays silent on an inquiry the Closer covers at night (US/CA phone, inside the
 * window) — only when EMAIL_AGENT_NIGHT_REPLIES=off. Default 'on': the agent behaves as before.
 * `phone` is as the form sent it; `phoneCountry` is the form's country picker (ISO-2), if any.
 */
export function emailAgentNightSilenced(phone: string | null, phoneCountry: string | null, at: Date): boolean {
  if (env.EMAIL_AGENT_NIGHT_REPLIES !== 'off' || phone == null) return false
  const local = phoneCountry != null && isSupportedCountry(phoneCountry.toUpperCase())
    ? parsePhoneNumberFromString(phone, phoneCountry.toUpperCase() as CountryCode)?.number ?? null
    : null
  return smsRecipient(local ?? phone) != null && inNightWindow(at, nightConfig())
}

type CloserEventType = 'closer.turn_decided' | 'closer.handed_off'

/** Everything the runtime touches outside the core — swapped in tests. */
export interface CloserDeps {
  load: (inquiryId: string) => Promise<{
    row:       CloserInquiryRow
    pageTitle: string | null
    thread:    CloserThreadRow[]
    events:    CloserEventRow[]
  } | null>
  emit:        (event: { inquiryId: string; type: CloserEventType; source: EventSource; payload: Record<string, unknown> }) => Promise<void>
  channel:     ChannelAdapter
  /** Name written to the event, so the data says where the message went. */
  channelName: 'console' | 'sms'
  /** Stores an SMS that went out (sms channel only; null for the console). */
  recordSent:  ((p: { inquiryId: string; body: string; externalId: string | null }) => Promise<void>) | null
  isOptedOut:  (phone: string) => Promise<boolean>
  model:       CloserModel | null
  knowledge?:  CloserKnowledgeSource
  night:       NightConfig
  /** CLOSER_SMS_TEST_NUMBERS as E.164; null = every US/CA number. */
  testNumbers: string[] | null
  now:         () => Date
  /** The inquiry's turn lease (one turn at a time): holder id, or null when another turn runs. */
  claim:       (inquiryId: string) => Promise<string | null>
  release:     (inquiryId: string, holder: string) => Promise<void>
  /** How long an inbound SMS waits before its turn, so messages seconds apart get one reply. */
  settleMs:    number
  /** A held lease: how many times, and how far apart, an inbound turn tries again. */
  busyRetries: number
  busyRetryMs: number
  sleep:       (ms: number) => Promise<void>
  /** E-mails tj that the bot will not answer a client SMS. */
  notify:      (n: SilenceNotice) => Promise<void>
}

function testNumbers(): string[] | null {
  const raw = env.CLOSER_SMS_TEST_NUMBERS?.trim()
  if (raw == null || raw === '') return null
  return raw.split(',').map(n => smsRecipient(n)).filter((n): n is string => n != null)
}

function channelFromEnv(client: EventClient): Pick<CloserDeps, 'channel' | 'channelName' | 'recordSent'> {
  if (env.CLOSER_CHANNEL !== 'sms') return { channel: consoleAdapter, channelName: 'console', recordSent: null }
  if (env.TWILIO_ACCOUNT_SID == null || env.TWILIO_AUTH_TOKEN == null || env.TWILIO_FROM_NUMBER == null) {
    throw new Error('[closer] CLOSER_CHANNEL=sms needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER')
  }
  return {
    channel:     twilioSmsAdapter({ accountSid: env.TWILIO_ACCOUNT_SID, authToken: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_FROM_NUMBER }),
    channelName: 'sms',
    recordSent:  async p => { await recordSmsOutbound(client, p) },
  }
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
    ...channelFromEnv(client),
    isOptedOut:  phone => isSmsOptedOut(client, phone),
    model:       env.ANTHROPIC_API_KEY != null ? anthropicCloserModel(env.ANTHROPIC_API_KEY, env.CLOSER_MODEL ?? DEFAULT_CLOSER_MODEL) : null,
    night:       nightConfig(),
    testNumbers: testNumbers(),
    now:         () => new Date(),
    claim:       id => claimCloserTurn(client, id),
    release:     (id, holder) => releaseCloserTurn(client, id, holder),
    settleMs:    env.CLOSER_SETTLE_SECONDS * 1000,
    busyRetries: 3,
    busyRetryMs: 5000,
    sleep:       ms => new Promise(res => setTimeout(res, ms)),
    notify:      async n => { await sendSilenceNotice(n) },
  }
}

type Loaded = NonNullable<Awaited<ReturnType<CloserDeps['load']>>>

export interface InboundOptions {
  /** When the client's SMS was stored (its occurred_at). A newer client SMS takes over the turn. */
  receivedAt: Date | null
}

/**
 * A client SMS was stored → the bot's next turn. Waits `settleMs` first: when the client sends
 * another SMS meanwhile, this turn steps aside and the newer one answers both (one reply).
 * When the bot stays silent — bot hour over, handed over, taken over, stopped, switched off — tj
 * gets an e-mail at once.
 */
export async function closerOnInboundMessage(
  inquiryId: string,
  opts: InboundOptions = { receivedAt: null },
  deps?: CloserDeps,
): Promise<TurnResult | null> {
  const d = deps ?? defaultDeps()
  if (!closerEnabled()) {
    await notifySilence(d, inquiryId, null, 'the bot is switched off (CLOSER_SMS_ENABLED is off)')
    return null
  }
  if (opts.receivedAt != null && d.settleMs > 0) await d.sleep(d.settleMs)
  const receivedMs = opts.receivedAt?.getTime() ?? null
  const newerClientSms = (l: Loaded): string | null =>
    receivedMs != null && l.thread.some(m => m.direction === 'inbound' && new Date(m.occurred_at).getTime() > receivedMs)
      ? 'a newer client message will be answered'
      : null

  for (let attempt = 0; ; attempt++) {
    const o = await lockedTurn(inquiryId, 'reply', 'webhook', d, newerClientSms)
    if (o.kind === 'busy') {
      if (attempt < d.busyRetries) { await d.sleep(d.busyRetryMs); continue }
      await notifySilence(d, inquiryId, null, 'another bot turn on this thread was still running')
      return null
    }
    if (o.kind !== 'done') return null
    const reason = silenceReason(o.result, o.sendError)
    if (reason != null) await notifySilence(d, inquiryId, o.loaded, reason)
    return o.result
  }
}

/** Why the client gets no SMS from this turn, when that needs tj; null when it does not. */
function silenceReason(result: TurnResult, sendError: string | null): string | null {
  switch (result.action) {
    case 'send':    return sendError == null ? null : `the SMS failed to send (${sendError})`
    case 'handoff': return `the bot handed the thread over (${result.handoffReason ?? 'no reason'})`
    case 'blocked': return result.gateReason === 'no unanswered client message' ? null : result.gateReason ?? 'blocked'
    case 'wait':    return null   // the model judged no answer is needed (e.g. "thanks"); the thread shows it
  }
}

async function notifySilence(d: CloserDeps, inquiryId: string, loaded: Loaded | null, reason: string): Promise<void> {
  try {
    const l = loaded ?? await d.load(inquiryId)
    if (l == null) return
    const lastOutbound = l.thread.reduce((at, m) => m.direction === 'outbound' ? m.occurred_at : at, '')
    const messages = l.thread.filter(m => m.direction === 'inbound' && m.occurred_at > lastOutbound).map(m => m.body)
    await d.notify({ inquiryId, clientName: l.row.angler_name, messages, reason })
  } catch (err) {
    console.error('[closer] could not notify tj:', err instanceof Error ? err.message : String(err))
  }
}

type TurnOutcome =
  | { kind: 'busy' }
  | { kind: 'gone' }
  | { kind: 'skipped'; reason: string }
  | { kind: 'done'; result: TurnResult; loaded: Loaded; sendError: string | null }

/**
 * One turn under the inquiry's lease: claim, load (after the claim, so a turn that just finished
 * is seen), optional precheck, decide, send, release. A held lease → 'busy', nothing runs.
 */
async function lockedTurn(
  inquiryId: string,
  kind: SendKind,
  source: EventSource,
  d: CloserDeps,
  precheck?: (l: Loaded) => string | null,
): Promise<TurnOutcome> {
  const holder = await d.claim(inquiryId)
  if (holder == null) return { kind: 'busy' }
  try {
    const loaded = await d.load(inquiryId)
    if (loaded == null) return { kind: 'gone' }
    const skip = precheck?.(loaded) ?? null
    if (skip != null) return { kind: 'skipped', reason: skip }
    const { result, sendError } = await decideAndSend(inquiryId, kind, source, d, loaded)
    return { kind: 'done', result, loaded, sendError }
  } finally {
    await d.release(inquiryId, holder).catch((err: unknown) => {
      console.error('[closer] lease release failed (it lapses on its own):', err instanceof Error ? err.message : String(err))
    })
  }
}

async function decideAndSend(
  inquiryId: string,
  kind: SendKind,
  source: EventSource,
  d: CloserDeps,
  loaded: Loaded,
): Promise<{ result: TurnResult; sendError: string | null }> {
  const now = d.now()
  const inquiry = toCloserInquiry(loaded.row, loaded.pageTitle)
  const prior = priorCloserState(loaded.events)
  const messages = [...threadToMessages(loaded.thread), ...(d.channelName === 'console' ? prior.consoleMessages : [])]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
  const recipient = smsRecipient(inquiry.phone)
  const optedOut = prior.optedOut || (recipient != null && await d.isOptedOut(recipient))
  const knowledge = await loadCloserKnowledge(inquiry, d.knowledge)
  const state = buildState({
    inquiry, messages, extracted: prior.extracted, asked: prior.asked, optedOut,
    handedOff: prior.handedOff || prior.takenOver,
  })
  const firstBotAt = messages.find(m => m.author === 'bot')?.at ?? null

  const blocked = (gateReason: string): TurnResult => ({
    action: 'blocked', text: null, asked: null, handoffReason: null, extracted: state.known, gateReason,
    draftViolations: [], rejectedDrafts: [],
  })

  const result: TurnResult =
    recipient == null ? blocked('no US/Canadian phone number — the client stays on e-mail')
    : d.testNumbers != null && !d.testNumbers.includes(recipient) ? blocked('not on CLOSER_SMS_TEST_NUMBERS')
    : prior.takenOver ? blocked('tj took the thread over')
    : kind === 'reply' && !withinBotHour(firstBotAt, now, d.night) ? blocked(`more than ${d.night.activeMinutes} min since the bot's first SMS — the thread waits for tj`)
    : d.model == null ? blocked('ANTHROPIC_API_KEY not set')
    : await closerTurn({ state, kind, now, knowledge, model: d.model })

  let sendError: string | null = null
  if (result.text != null && recipient != null) {
    try {
      const sent = await d.channel.send({ to: recipient, body: result.text })
      if (d.recordSent != null) await d.recordSent({ inquiryId, body: result.text, externalId: sent.externalId })
    } catch (err) {
      // The SMS did not go (or was not stored): the event says so, and nothing pretends it was sent.
      sendError = err instanceof Error ? err.message : String(err)
      console.error(`[closer] send to ${maskRecipient(recipient)} failed:`, sendError)
    }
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
      chars:          sendError == null ? result.text?.length ?? 0 : 0,
      channel:        d.channelName,
      send_error:     sendError,
    },
  })
  if (result.action === 'handoff') {
    await d.emit({ inquiryId, type: 'closer.handed_off', source, payload: { reason: result.handoffReason } })
  }
  return { result, sendError }
}

// ─── The night sweep ──────────────────────────────────────────────────────────

export interface SweepDeps extends CloserDeps {
  candidates:  (span: { from: Date; to: Date }) => Promise<CloserInquiryRow[]>
  skipReasons: (inquiryId: string) => Promise<string[]>
}

function defaultSweepDeps(): SweepDeps {
  const client: EventClient = createServiceClient()
  return {
    ...defaultDeps(),
    candidates:  span => getCloserNightCandidates(client, span),
    skipReasons: id => getAutoSendSkipReasons(client, id),
  }
}

export interface SweepResult {
  started: string[]
  skipped: { inquiryId: string; reason: string }[]
}

/**
 * One pass of the night trigger. An inquiry is started at most once: the first turn runs under the
 * inquiry's lease and writes `closer.turn_decided`; a pass that overlaps it finds the lease held,
 * and a later pass finds the event.
 */
export async function closerNightSweep(deps?: SweepDeps): Promise<SweepResult | null> {
  if (!closerEnabled()) return null
  const d = deps ?? defaultSweepDeps()
  const now = d.now()
  const out: SweepResult = { started: [], skipped: [] }
  if (!inNightWindow(now, d.night)) return out

  for (const row of await d.candidates(sweepSpan(now, d.night))) {
    const skip = (reason: string) => { out.skipped.push({ inquiryId: row.id, reason }) }
    if (!firstTurnDue(new Date(row.created_at), now, d.night)) { skip('not a night inquiry, or too fresh'); continue }
    if (smsRecipient(row.angler_phone) == null) { skip('no US/Canadian phone'); continue }
    const reasons = await d.skipReasons(row.id)
    if (reasons.some(r => NOT_A_NEW_CLIENT_REASONS.includes(r))) { skip('suspicious or repeat inquiry'); continue }
    const o = await lockedTurn(row.id, 'first', 'cron', d, l =>
      l.events.some(e => e.type === 'closer.turn_decided') ? 'the bot has already run here'
      : threadToMessages(l.thread).some(m => m.author === 'human') ? 'a person has replied'
      : null)
    if (o.kind === 'busy') skip('another bot turn is running on it')
    else if (o.kind === 'skipped') skip(o.reason)
    else if (o.kind === 'done') out.started.push(row.id)
  }
  return out
}
