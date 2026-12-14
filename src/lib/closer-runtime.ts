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
import { recordSmsOutbound } from '@/lib/closer-sms/store'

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
  }
}

export function closerOnInboundMessage(inquiryId: string, deps?: CloserDeps): Promise<TurnResult | null> {
  return runCloserTurn(inquiryId, 'reply', 'webhook', deps)
}

/** One turn. Null when the flag is off or the inquiry does not exist. */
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
  return result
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
 * One pass of the night trigger. An inquiry is started at most once: the first turn writes
 * `closer.turn_decided`, and a later pass skips any inquiry that has one.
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
    const loaded = await d.load(row.id)
    if (loaded == null) continue
    if (loaded.events.some(e => e.type === 'closer.turn_decided')) { skip('the bot has already run here'); continue }
    if (threadToMessages(loaded.thread).some(m => m.author === 'human')) { skip('a person has replied'); continue }

    const r = await runCloserTurn(row.id, 'first', 'cron', { ...d, load: async () => loaded })
    if (r != null) out.started.push(row.id)
  }
  return out
}
