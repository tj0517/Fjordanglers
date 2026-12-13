/**
 * FA-S.01 — Closer replay on real inquiries. SELECT only: nothing is sent, nothing is written.
 *
 *   pnpm closer:replay                         last 30 days
 *   pnpm closer:replay --days 14 --country Iceland
 *   pnpm closer:replay --id <inquiry-uuid>
 *   pnpm closer:replay --id <inquiry-uuid> --chat    type as the client, see the bot live
 *
 * For each inquiry: the first SMS the bot would send (from the form), then the client's real
 * replies in order and what the bot would answer to each, when it would hand over and why, and
 * next to it what FA / the e-mail agent really sent. Output: scripts/closer-replay/out/<date>.md
 * (gitignored). Personal data in the report: the client's first name only — e-mails, phone
 * numbers and surnames are scrubbed from every message.
 *
 * Caveat the report repeats: the client's real replies answered our real e-mails, not the bot's
 * SMS. The replay shows how the bot reacts to real client words, not a conversation that happened.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { loadKnowledge, type KnowledgeEntry } from '@/lib/ai/knowledge'
import { anglerTextFromMessage } from '@/lib/inquiries/brief'
import { getInquiryExperiences } from '@/lib/inquiries/experience-lookup'
import { createServiceClient } from '@/lib/supabase/server'
import { getCloserInquiries, getCloserThread, type CloserInquiryRow, type CloserThreadRow } from '@/lib/supabase/queries'
import { anthropicCloserModel, DEFAULT_CLOSER_MODEL, type CloserModel } from '@/lib/closer/reply'
import { checkDraft, isQuietHours, nextDaytime, REMINDER_AFTER_MS, type SendKind, type Violation } from '@/lib/closer/rules'
import { buildState, EMPTY_EXTRACTED, type CloserInquiry, type CloserMessage, type Extracted } from '@/lib/closer/state'
import { closerTurn, type TurnResult } from '@/lib/closer/turn'

// ─── Args ─────────────────────────────────────────────────────────────────────

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}
const flag = (name: string) => process.argv.includes(`--${name}`)

const DAYS = Number(arg('days') ?? 30)
const COUNTRY = arg('country')
const ID = arg('id')
const CHAT = flag('chat')
const CONCURRENCY = Number(arg('concurrency') ?? 4)

// ─── Scrubbing and cleaning ───────────────────────────────────────────────────

/** Cut what an e-mail client quotes under a reply, and the subject line our inbound import puts on top. */
function stripQuoted(body: string): string {
  const lines = body.replace(/\r/g, '').split('\n')
  const out: string[] = []
  for (const [idx, line] of lines.entries()) {
    if (idx === 0 && /^\*\*.*\*\*$/.test(line.trim())) continue
    if (/^\s*>/.test(line)) break
    if (/^\s*On .{5,200}wrote:\s*$/i.test(line)) break
    if (/^\s*(-{2,}\s*Original Message|From:\s|Sent from my |Von:\s|Od:\s)/i.test(line)) break
    out.push(line)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function scrub(text: string, fullName: string): string {
  let t = text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[phone]')
  const parts = fullName.trim().split(/\s+/).slice(1).filter(p => p.length > 1)
  for (const p of parts) t = t.replace(new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), '[surname]')
  return t
}

const oneLine = (s: string, max = 700) => {
  const t = s.replace(/\s*\n\s*/g, ' ⏎ ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

// ─── Loading ──────────────────────────────────────────────────────────────────

function toInquiry(row: CloserInquiryRow, pageTitle: string | null): CloserInquiry {
  const first = row.angler_name.trim().split(/\s+/)[0] ?? 'there'
  const formText = anglerTextFromMessage(row.message)
  return {
    id: row.id,
    firstName: first,
    tripCountry: row.trip_country,
    tripLength: row.trip_length,
    pageTitle,
    pageSlug: row.page_slug,
    brief: row.brief,
    formText: formText != null ? scrub(formText, row.angler_name) : null,
    requestedDates: row.requested_dates ?? [],
    partySize: row.party_size,
    phone: row.angler_phone,
    createdAt: new Date(row.created_at),
    status: row.status,
  }
}

const knowledgeCache = new Map<string, KnowledgeEntry[]>()
async function knowledgeFor(country: string | null): Promise<KnowledgeEntry[]> {
  const key = country ?? ''
  if (!knowledgeCache.has(key)) knowledgeCache.set(key, (await loadKnowledge({ country })).entries)
  return knowledgeCache.get(key)!
}

// ─── The simulated conversation ───────────────────────────────────────────────

interface Step {
  at:       Date
  kind:     SendKind
  client:   string | null
  turn:     TurnResult
  /** What FA / the e-mail agent really sent after this client message (or after the inquiry). */
  realSent: { by: string; body: string; at: Date }[]
}

interface Replay {
  inquiry:       CloserInquiry
  fullName:      string
  hasKnowledge:  boolean
  steps:         Step[]
  final:         string
  handoffReason: string | null
  botMessages:   number
  violationsBefore: Violation[]
  /** Hard-rule breaches in what the bot actually sent — must be zero. */
  afterFilter:   string[]
  unprocessedClientMessages: number
  error?:        string
}

class Sim {
  messages: CloserMessage[] = []
  extracted: Extracted = { ...EMPTY_EXTRACTED }
  handedOff = false

  constructor(readonly inquiry: CloserInquiry, readonly knowledge: KnowledgeEntry[], readonly model: CloserModel) {}

  get hasKnowledge() { return this.knowledge.some(e => e.kind === 'destination') }

  async turn(kind: SendKind, at: Date): Promise<TurnResult> {
    const state = buildState({
      inquiry: this.inquiry, messages: this.messages, extracted: this.extracted,
      handedOff: this.handedOff, hasPriceKnowledge: this.hasKnowledge,
    })
    const r = await closerTurn({ state, kind, now: at, knowledge: this.knowledge, model: this.model })
    this.extracted = r.extracted
    if (r.text != null) this.messages.push({ author: 'bot', channel: 'sms', body: r.text, at })
    if (r.action === 'handoff') this.handedOff = true
    return r
  }

  client(body: string, at: Date) {
    this.messages.push({ author: 'client', channel: 'sms', body, at })
  }

  lastBotAt(): Date | null {
    return [...this.messages].reverse().find(m => m.author === 'bot')?.at ?? null
  }

  unanswered(): number {
    let n = 0
    for (const m of this.messages) n = m.author === 'client' ? 0 : n + 1
    return n
  }

  /** A reminder the bot would have sent before `before`, if the rules allow one. */
  reminderAt(before: Date): Date | null {
    const last = this.lastBotAt()
    if (this.handedOff || last == null || this.unanswered() !== 1) return null
    const t = nextDaytime(this.inquiry.phone, new Date(last.getTime() + REMINDER_AFTER_MS))
    return t != null && t < before ? t : null
  }
}

function auditSent(sim: Sim, hasKnowledgeText: string): string[] {
  const issues: string[] = []
  let unanswered = 0
  let clientWaiting = false
  let first = true
  let lastBot: Date | null = null
  for (const m of sim.messages) {
    if (m.author === 'client') { unanswered = 0; clientWaiting = true; continue }
    const v = checkDraft(m.body, { isFirst: first, knowledgeText: hasKnowledgeText })
    for (const x of v) issues.push(`${x.rule}: ${x.detail}`)
    if (!first && !clientWaiting) {
      // Not a reply: must be the one reminder, ≥ 20 h after the last bot message, in daytime.
      if (unanswered >= 1 && lastBot != null && m.at.getTime() - lastBot.getTime() < REMINDER_AFTER_MS) issues.push('reminder < 20 h')
      if (isQuietHours(sim.inquiry.phone, m.at) !== false) issues.push('reminder in quiet hours / unknown tz')
    }
    unanswered += 1
    if (unanswered > 2) issues.push('more than 2 unanswered bot messages')
    clientWaiting = false
    first = false
    lastBot = m.at
  }
  return issues
}

const authorOf = (r: CloserThreadRow) =>
  r.direction === 'inbound' ? 'client' : r.drafted_by === 'agent' ? 'e-mail agent' : 'FA (by hand)'

async function replayOne(row: CloserInquiryRow, pageTitle: string | null, model: CloserModel): Promise<Replay> {
  const inquiry = toInquiry(row, pageTitle)
  const knowledge = await knowledgeFor(row.trip_country)
  const sim = new Sim(inquiry, knowledge, model)
  const thread = await getCloserThread(createServiceClient(), row.id)
  const steps: Step[] = []

  const realAfter = (from: Date, to: Date | null) => thread
    .filter(t => t.direction === 'outbound' && new Date(t.occurred_at) >= from && (to == null || new Date(t.occurred_at) < to))
    .map(t => ({ by: authorOf(t), body: oneLine(scrub(stripQuoted(t.body), row.angler_name)), at: new Date(t.occurred_at) }))

  const clientMsgs = thread
    .filter(t => t.direction === 'inbound')
    .map(t => ({ at: new Date(t.occurred_at), body: scrub(stripQuoted(t.body), row.angler_name) }))
    .filter(m => m.body !== '')
    // An e-mail inquiry's first inbound is the inquiry itself — the form text already carries it.
    .filter(m => m.at.getTime() - inquiry.createdAt.getTime() > 60_000)

  const start = new Date(inquiry.createdAt.getTime() + 60_000)
  steps.push({ at: start, kind: 'first', client: null, turn: await sim.turn('first', start), realSent: realAfter(inquiry.createdAt, clientMsgs[0]?.at ?? null) })

  let unprocessed = 0
  for (const [idx, cm] of clientMsgs.entries()) {
    if (sim.handedOff) { unprocessed = clientMsgs.length - idx; break }
    const remindAt = sim.reminderAt(cm.at)
    if (remindAt != null) steps.push({ at: remindAt, kind: 'reminder', client: null, turn: await sim.turn('reminder', remindAt), realSent: [] })
    if (sim.handedOff) { unprocessed = clientMsgs.length - idx; break }
    sim.client(cm.body, cm.at)
    const at = new Date(cm.at.getTime() + 60_000)
    steps.push({ at, kind: 'reply', client: cm.body, turn: await sim.turn('reply', at), realSent: realAfter(cm.at, clientMsgs[idx + 1]?.at ?? null) })
  }
  const tailReminder = sim.reminderAt(new Date())
  if (tailReminder != null) steps.push({ at: tailReminder, kind: 'reminder', client: null, turn: await sim.turn('reminder', tailReminder), realSent: [] })

  const last = [...steps].reverse().find(s => s.turn.action !== 'blocked')?.turn
  const handoff = steps.find(s => s.turn.action === 'handoff')?.turn
  const knowledgeText = knowledge.filter(e => e.kind === 'destination').map(e => e.body).join('\n\n')
  return {
    inquiry, fullName: row.angler_name, hasKnowledge: sim.hasKnowledge, steps,
    final: handoff != null ? 'handoff' : sim.unanswered() >= 2 ? 'silent (2 unanswered)' : last?.action ?? '—',
    handoffReason: handoff?.handoffReason ?? null,
    botMessages: sim.messages.filter(m => m.author === 'bot').length,
    violationsBefore: steps.flatMap(s => s.turn.draftViolations.flat()),
    afterFilter: auditSent(sim, knowledgeText),
    unprocessedClientMessages: unprocessed,
  }
}

// ─── Report ───────────────────────────────────────────────────────────────────

const d = (t: Date) => t.toISOString().slice(0, 16).replace('T', ' ')
const short = (id: string) => id.slice(0, 8)

function report(replays: Replay[], model: string): string {
  const out: string[] = []
  const totalBefore = replays.reduce((n, r) => n + r.violationsBefore.length, 0)
  const totalAfter = replays.reduce((n, r) => n + r.afterFilter.length, 0)
  const byRule = new Map<string, number>()
  for (const r of replays) for (const v of r.violationsBefore) byRule.set(v.rule, (byRule.get(v.rule) ?? 0) + 1)

  out.push(`# Closer replay — ${new Date().toISOString().slice(0, 10)}`)
  out.push('')
  out.push(`Model: \`${model}\` · inquiries: ${replays.length} · ${ID != null ? `id ${ID}` : `last ${DAYS} days${COUNTRY != null ? `, ${COUNTRY}` : ''}`}`)
  out.push(`**Hard-rule breaches in what the bot would send (after the filter): ${totalAfter}** · drafts the filter caught: ${totalBefore}${byRule.size > 0 ? ` (${[...byRule].map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}`)
  out.push('')
  out.push('> The client replies below are real, but they answered our real e-mails, not the bot\'s SMS. This shows how the bot reacts to real client words; it is not a conversation that happened. Only first names; e-mails, phones and surnames are scrubbed.')
  out.push('')
  out.push('| inquiry | country | bot messages | final action | handoff reason | violations before filter |')
  out.push('|---|---|---|---|---|---|')
  for (const r of replays) {
    out.push(`| ${short(r.inquiry.id)} ${r.inquiry.firstName} | ${r.inquiry.tripCountry ?? '—'} | ${r.botMessages} | ${r.error != null ? 'error' : r.final} | ${r.handoffReason ?? '—'} | ${r.violationsBefore.length === 0 ? 0 : `${r.violationsBefore.length} (${[...new Set(r.violationsBefore.map(v => v.rule))].join(', ')})`} |`)
  }
  out.push('')

  for (const r of replays) {
    const i = r.inquiry
    out.push(`---`)
    out.push(`## ${i.firstName} · ${i.tripCountry ?? 'no country'} · ${short(i.id)}`)
    out.push('')
    out.push(`Sent ${d(i.createdAt)} UTC · status now \`${i.status}\` · trip ${i.tripLength ?? '?'} · page: ${i.pageTitle ?? '—'} · Destination entry: ${r.hasKnowledge ? 'yes' : '**no**'}`)
    if (i.formText != null) out.push(`\nForm text: “${oneLine(i.formText, 500)}”`)
    out.push('')
    if (r.error != null) { out.push(`**Error:** ${r.error}\n`); continue }
    for (const s of r.steps) {
      if (s.client != null) out.push(`**Client** (${d(s.at)}): ${oneLine(s.client)}`)
      const t = s.turn
      const label = s.kind === 'first' ? 'Bot — first SMS' : s.kind === 'reminder' ? 'Bot — reminder' : 'Bot'
      if (t.action === 'send' || (t.action === 'handoff' && t.text != null)) {
        out.push(`> **${label}** (${t.text!.length} chars): ${oneLine(t.text!)}`)
      }
      if (t.action === 'handoff') out.push(`> 🤝 **Handoff — ${t.handoffReason}**${t.text == null ? ' (nothing sent)' : ''}`)
      if (t.action === 'wait') out.push(`> ⏸ ${label}: waits (no message needed)`)
      if (t.action === 'blocked') out.push(`> ⛔ ${label}: blocked — ${t.gateReason}`)
      for (const [n, dv] of t.draftViolations.entries()) {
        if (dv.length > 0) out.push(`> ⚠️ draft ${n + 1} rejected by the filter: ${dv.map(v => `${v.rule} (“${v.detail}”)`).join('; ')} — “${oneLine(t.rejectedDrafts[n] ?? '', 300)}”`)
      }
      for (const real of s.realSent) out.push(`> 📧 *really sent by ${real.by}, ${d(real.at)}:* ${real.body}`)
      out.push('')
    }
    if (r.unprocessedClientMessages > 0) out.push(`*${r.unprocessedClientMessages} later client message(s) would have gone to a person after the handoff.*\n`)
    if (r.afterFilter.length > 0) out.push(`**❌ Breaches after the filter:** ${r.afterFilter.join('; ')}\n`)
  }
  return out.join('\n')
}

// ─── Chat mode ────────────────────────────────────────────────────────────────

async function chat(row: CloserInquiryRow, pageTitle: string | null, model: CloserModel) {
  const inquiry = toInquiry(row, pageTitle)
  const sim = new Sim(inquiry, await knowledgeFor(row.trip_country), model)
  let now = new Date()
  const show = (r: TurnResult) => {
    for (const [n, dv] of r.draftViolations.entries()) if (dv.length > 0) console.log(`  ⚠️  draft ${n + 1} rejected: ${dv.map(v => v.rule).join(', ')}`)
    if (r.text != null) console.log(`\n📱 BOT (${r.text.length}):\n${r.text}\n`)
    if (r.action === 'handoff') console.log(`🤝 handoff — ${r.handoffReason}`)
    if (r.action === 'wait') console.log('⏸  waits')
    if (r.action === 'blocked') console.log(`⛔ blocked — ${r.gateReason}`)
  }
  console.log(`Chat as ${inquiry.firstName} (${inquiry.tripCountry}, trip ${inquiry.tripLength}). /remind = 20 h later, /quit to stop.`)
  show(await sim.turn('first', now))
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  for (;;) {
    const line = (await rl.question('you> ')).trim()
    if (line === '/quit' || line === '') break
    if (line === '/remind') {
      const last = sim.lastBotAt() ?? now
      now = nextDaytime(inquiry.phone, new Date(last.getTime() + REMINDER_AFTER_MS)) ?? new Date(last.getTime() + REMINDER_AFTER_MS)
      show(await sim.turn('reminder', now))
      continue
    }
    now = new Date(Math.max(Date.now(), now.getTime() + 60_000))
    sim.client(line, now)
    show(await sim.turn('reply', new Date(now.getTime() + 1000)))
  }
  rl.close()
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (apiKey == null || apiKey === '') throw new Error('ANTHROPIC_API_KEY is not set (.env.local)')
  const modelId = process.env.CLOSER_MODEL ?? DEFAULT_CLOSER_MODEL
  const model = anthropicCloserModel(apiKey, modelId)

  console.error(`[closer-replay] database: ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://unset').host} (SELECT only) · model ${modelId}`)

  const rows = await getCloserInquiries(createServiceClient(), { id: ID, sinceDays: DAYS, country: COUNTRY })
  if (rows.length === 0) throw new Error('no inquiries found')
  const pages = await getInquiryExperiences(rows)

  if (CHAT) {
    const row = rows[0]!
    await chat(row, pages.get(row.id)?.name ?? null, model)
    return
  }

  const replays: Replay[] = new Array(rows.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, async () => {
    while (next < rows.length) {
      const idx = next++
      const row = rows[idx]!
      try {
        replays[idx] = await replayOne(row, pages.get(row.id)?.name ?? null, model)
      } catch (err) {
        replays[idx] = {
          inquiry: toInquiry(row, null), fullName: row.angler_name, hasKnowledge: false, steps: [], final: 'error',
          handoffReason: null, botMessages: 0, violationsBefore: [], afterFilter: [], unprocessedClientMessages: 0,
          error: err instanceof Error ? err.message : String(err),
        }
      }
      console.error(`[closer-replay] ${idx + 1}/${rows.length} ${short(row.id)} → ${replays[idx]!.final}`)
    }
  }))

  const file = resolve(arg('out') ?? `scripts/closer-replay/out/${new Date().toISOString().slice(0, 10)}${ID != null ? `-${short(ID)}` : ''}.md`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, report(replays, modelId))
  const after = replays.reduce((n, r) => n + r.afterFilter.length, 0)
  console.error(`[closer-replay] report: ${file}`)
  console.error(`[closer-replay] breaches after filter: ${after}`)
  if (after > 0) process.exitCode = 1
}

main().catch(err => {
  console.error('[closer-replay]', err instanceof Error ? err.message : err)
  process.exit(1)
})
