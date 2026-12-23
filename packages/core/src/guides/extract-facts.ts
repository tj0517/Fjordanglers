/**
 * A run that reads one guide's conversations and proposes values for the field catalogue and the
 * price list (FA-A.15). SERVER-ONLY; the caller has checked who is asking (`requireStaff()`) and
 * passes that person's id.
 *
 * For each task (a group of fields, or the price list): the archive is searched for this guide
 * (FA-A.14) → the model reads the messages found (`deps.ask`, on the site) → every proposal is checked
 * here against the database → what passes is proposed through FA-A.10, never confirmed. The database
 * functions keep a confirmed value as it is and never bring back a value already decided from the same
 * source; this module adds the rule that the AI never guesses: no verbatim quote, no proposal.
 */
import { readGuideMessages, type GuideMessage } from '@fa/db/archive/guide-messages'
import { indexCounts } from '@fa/db/archive/vector'
import { finishFactRun, startFactRun } from '@fa/db/guides/fact-runs'
import type { FactSource } from '@fa/db/guides/facts-shared'
import { hasFieldValueFromQuote, proposeGuideField } from '@fa/db/guides/fields'
import { hasPriceEntryFromQuote, proposePriceEntry, type PriceEntryContent } from '@fa/db/guides/price-list'
import type { FactValue } from '@fa/db/shared/facts/field'
import { GUIDE_FIELDS, checkFieldValue, isGuideFieldKey, type GuideFieldKey } from '@fa/db/shared/guides/fields'
import {
  GUIDE_FACT_TASKS, TASK_QUERIES, costMicros, parseGuideFactsAnswer,
  type FieldItem, type GuideFactTask, type GuideFactsReply, type PriceItem, type TokenUsage,
} from '../ai/read-guide-facts'
import type { Embedder } from '../archive/embedder'
import type { ArchiveIndexDeps } from '../archive/indexing'
import { searchArchive } from '../archive/search'

/** Chunks asked for per task, and messages sent to the model per task at most. */
const CHUNKS_PER_TASK = 8
const MESSAGES_PER_TASK = 120
/** Tasks asked at the same time, so one guide's run stays well under a minute. */
const AT_ONCE = 4

export interface ExtractionDeps extends ArchiveIndexDeps {
  /** The model's reading of these messages (the site's route in the panel; a fake in tests). */
  ask: (request: { task: GuideFactTask; messageIds: string[] }) => Promise<GuideFactsReply>
}

export interface ExtractionSummary {
  runId:            string
  status:           'done' | 'failed'
  proposalsWritten: number
  quotesRejected:   number
  usage:            TokenUsage
  costMicros:       number
}

/**
 * The verbatim rule (logged in FA-A.15's decisions): the quote must stand in the message's text with
 * only whitespace normalised — every run of spaces, tabs and line breaks counts as one space, and the
 * ends are trimmed — and Unicode in NFC on both sides. Case, punctuation, quotes and digits must match
 * exactly. A quote of fewer than 3 characters proves nothing and is refused.
 */
export function quoteStandsIn(quote: string, text: string): boolean {
  const tidy = (s: string) => s.normalize('NFC').replace(/\s+/gu, ' ').trim()
  const wanted = tidy(quote)
  return wanted.length >= 3 && tidy(text).includes(wanted)
}

type Verdict<T> = { ok: true; value: T; message: GuideMessage } | { ok: false; why: string }

/** The message must be this guide's (read from the database now) and hold the quote. */
function sourced<T>(item: { quote: string; message_id: string }, messages: Map<string, GuideMessage>, value: T): Verdict<T> {
  const message = messages.get(item.message_id)
  if (message == null) return { ok: false, why: 'not a message of this guide' }
  if (!quoteStandsIn(item.quote, message.body)) return { ok: false, why: 'quote not in the message' }
  return { ok: true, value, message }
}

function checkField(task: GuideFactTask, item: FieldItem, messages: Map<string, GuideMessage>): Verdict<{ key: GuideFieldKey; value: FactValue }> {
  if (!isGuideFieldKey(item.field) || GUIDE_FIELDS[item.field].group !== task || GUIDE_FIELDS[item.field].type === 'file') {
    return { ok: false, why: 'not a field of this group' }
  }
  const value = checkFieldValue(item.field, item.value)
  if (!value.ok) return { ok: false, why: 'value not valid for the field' }
  return sourced(item, messages, { key: item.field, value: value.value })
}

function checkPrice(item: PriceItem, messages: Map<string, GuideMessage>): Verdict<PriceEntryContent> {
  const prices = item.prices.map(p => ({ anglers: p.anglers, priceCents: Math.round(p.amount * 100) }))
  const entry = { name: item.name.trim(), areaId: null, currency: item.currency.trim().toUpperCase(), days: item.days, validFrom: null, validTo: null, prices }
  return sourced(item, messages, entry)
}

interface TaskResult { written: number; rejected: number; usage: TokenUsage; model: string | null; failure: string | null }

async function runTask(task: GuideFactTask, guideId: string, deps: ExtractionDeps): Promise<TaskResult> {
  const empty: TaskResult = { written: 0, rejected: 0, usage: { inputTokens: 0, outputTokens: 0 }, model: null, failure: null }
  const hits = await searchArchive({ text: TASK_QUERIES[task], guideId, limit: CHUNKS_PER_TASK }, deps)
  const messageIds = [...new Set(hits.flatMap(h => h.messageIds))].slice(0, MESSAGES_PER_TASK)
  if (messageIds.length === 0) return empty

  const reply = await deps.ask({ task, messageIds })
  const result: TaskResult = { ...empty, usage: reply.usage, model: reply.model }
  const answer = parseGuideFactsAnswer(task, reply.answer)
  if (answer == null) return { ...result, failure: `${task}: the answer does not match the schema` }

  // Read again here, whatever the site sent: the database says which messages are this guide's.
  const cited = await readGuideMessages(guideId, answer.items.map(i => i.message_id))
  const messages = new Map(cited.map(m => [m.id, m]))

  const drop = (why: string) => {
    result.rejected++
    console.info('[guide-facts] proposal dropped', JSON.stringify({ task, why }))
  }
  const propose = async (quote: string, ref: string, write: (source: Extract<FactSource, { kind: 'conversation' }>) => Promise<string | null>) => {
    try {
      if (await write({ kind: 'conversation', ref, quote: quote.trim() }) != null) result.written++
    } catch (error) {
      // What the FA-A.10 rules refuse (a price of 0, a bad currency) is a rejected proposal, not a failed run.
      drop(`refused by the database: ${error instanceof Error ? error.name : 'error'}`)
    }
  }

  if (answer.kind === 'fields') {
    for (const item of answer.items) {
      const verdict = checkField(task, item, messages)
      if (!verdict.ok) drop(verdict.why)
      else await propose(item.quote, verdict.message.id, async source =>
        // Already read from this quote (any value, any state): known, as for the price list.
        await hasFieldValueFromQuote(guideId, verdict.value.key, source)
          ? null
          : proposeGuideField({ guideId, ...verdict.value, source, actorId: null }))
    }
  } else {
    for (const item of answer.items) {
      const verdict = checkPrice(item, messages)
      if (!verdict.ok) drop(verdict.why)
      else await propose(item.quote, verdict.message.id, async source =>
        // Already read from this quote (under any name, in any state): known, as the database's own rule answers.
        await hasPriceEntryFromQuote(guideId, source)
          ? null
          : proposePriceEntry({ guideId, entry: verdict.value, source, actorId: null }))
    }
  }
  return result
}

/** The work on every item, `width` at a time; results in the items' order. */
export async function inTurns<T, R>(items: readonly T[], width: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await work(items[i])
    }
  }))
  return out
}

const reasonOf = (task: GuideFactTask, error: unknown) =>
  `${task}: ${error instanceof Error ? `${error.name}${'reason' in error && typeof error.reason === 'string' ? ` (${error.reason})` : ''}` : 'failed'}`

/** An embedder that answers the given tasks' queries from one call made now; anything else goes to `embedder`. */
async function withQueryVectors(tasks: readonly GuideFactTask[], embedder: Embedder): Promise<Embedder> {
  const queries = [...new Set(tasks.map(task => TASK_QUERIES[task]))]
  const vectors = queries.length === 0 ? [] : await embedder.embed(queries, 'query')
  const known = new Map(queries.map((query, i) => [query, vectors[i]]))
  return {
    model: embedder.model,
    async embed(texts, kind) {
      return kind === 'query' && texts.every(text => known.has(text))
        ? texts.map(text => known.get(text) ?? [])
        : embedder.embed(texts, kind)
    },
  }
}

/** One guide, every task. Always records the run, also when it finds nothing or a task fails. */
export async function extractGuideFacts(
  input: { guideId: string; actorId: string },
  deps: ExtractionDeps,
  tasks: readonly GuideFactTask[] = GUIDE_FACT_TASKS,
): Promise<ExtractionSummary> {
  const runId = await startFactRun(input.guideId, input.actorId)
  // Nothing of the guide is indexed: nothing to search, so no call to the embeddings provider either.
  const { indexed } = await indexCounts(deps.embedder.model, input.guideId)
  const toRun = indexed === 0 ? [] : tasks
  const failed = (task: GuideFactTask, error: unknown): TaskResult => ({
    written: 0, rejected: 0, usage: { inputTokens: 0, outputTokens: 0 }, model: null, failure: reasonOf(task, error),
  })
  // Every part's search query in one call to the embeddings provider, not one call each: eleven calls
  // in a burst hit Voyage's rate limit (429) in the local run with a real key.
  const results = await withQueryVectors(toRun, deps.embedder).then(
    embedder => inTurns(toRun, AT_ONCE, task => runTask(task, input.guideId, { ...deps, embedder }).catch((e: unknown) => failed(task, e))),
    (error: unknown) => toRun.map(task => failed(task, error)),
  )

  const usage = {
    inputTokens:  results.reduce((n, r) => n + r.usage.inputTokens, 0),
    outputTokens: results.reduce((n, r) => n + r.usage.outputTokens, 0),
  }
  const model = results.find(r => r.model != null)?.model ?? null
  const cost = results.reduce((n, r) => n + (r.model == null ? 0 : costMicros(r.model, r.usage)), 0)
  const failures = results.map(r => r.failure).filter(f => f != null)
  const summary: ExtractionSummary = {
    runId,
    status:           failures.length === 0 ? 'done' : 'failed',
    proposalsWritten: results.reduce((n, r) => n + r.written, 0),
    quotesRejected:   results.reduce((n, r) => n + r.rejected, 0),
    usage,
    costMicros:       cost,
  }
  await finishFactRun(runId, {
    status: summary.status, model, proposalsWritten: summary.proposalsWritten, quotesRejected: summary.quotesRejected,
    inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costMicros: cost,
    failure: failures.length === 0 ? undefined : `${failures.length} of ${tasks.length} parts failed: ${failures.join('; ')}`.slice(0, 500),
  })
  // Ids, counts, tokens and cost only: never a message's text.
  console.info('[guide-facts] run', JSON.stringify({
    runId, guideId: input.guideId, status: summary.status, written: summary.proposalsWritten, rejected: summary.quotesRejected,
    inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costMicros: cost, currency: 'USD', failed: failures.length,
  }))
  return summary
}
