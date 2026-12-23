/**
 * A run that reads conversations with guides for one location and proposes values for its fields
 * (FA-A.17). SERVER-ONLY; the caller has checked who is asking (`requireStaff()`) and passes that id.
 *
 * Conversations that name the location are found by its name → the model reads what guides wrote there about
 * it (`deps.ask`, on the site) → every proposal is checked here against the database: the message is a
 * guide's own, the quote stands in it word for word, the passage or the conversation up to it says that it
 * is about this location and no other (`isAboutLocation`), the field can hold the value → what passes is proposed, never confirmed. The database keeps a confirmed
 * value as it is and never brings back a value already decided from the same quote.
 */
import { ANY_GUIDE, findTalksWith, readGuideMessages } from '@fa/db/archive/guide-messages'
import { GuideFactError } from '@fa/db/guides/facts-shared'
import { LOCATION_MESSAGES_PER_RUN, finishLocationRun, startLocationRun } from '@fa/db/locations/fact-runs'
import { readLocationNames } from '@fa/db/locations/read'
import { proposeLocationField } from '@fa/db/locations/write'
import { checkLocationValue, isLocationFieldKey } from '@fa/db/shared/locations/fields'
import { NOTHING_NAMED, isAboutLocation, namesFor, spellingsOf, standsTwice, type Named } from '@fa/db/shared/locations/naming'
import { costMicros, type FieldItem, type GuideFactsReply } from '../ai/read-guide-facts'
import { LOCATION_MESSAGES_PER_CALL, parseLocationFacts, writtenByGuides, type LocationMessage } from '../ai/read-location-facts'
import { inTurns, quoteStandsIn } from '../guides/extract-facts'
import { readTalksAbout } from './talks'

const CALLS_AT_ONCE = 3

export interface LocationExtractionDeps {
  /** The model's reading of these messages (the site's route in the panel; a fake in tests). */
  ask: (messageIds: string[]) => Promise<GuideFactsReply>
}

export interface LocationRunSummary {
  runId:            string
  status:           'done' | 'failed'
  messagesFound:    number
  messagesRead:     number
  proposalsWritten: number
  proposalsDropped: number
}

/** Is this quote of this message about the location? */
type IsAbout = (quote: string, messageId: string) => boolean

/** Why an answer is not proposed; null = it stands. */
function objection(item: FieldItem, message: LocationMessage | undefined, isAbout: IsAbout): string | null {
  if (!isLocationFieldKey(item.field)) return 'not a field of a location'
  if (message == null) return 'not a message a guide wrote'
  if (!quoteStandsIn(item.quote, message.text)) return 'quote not in the message'
  if (!isAbout(item.quote, message.id)) return 'passage not about this location only'
  return checkLocationValue(item.field, item.value).ok ? null : 'value not valid for the field'
}

interface CallResult { read: number; written: number; dropped: number; inputTokens: number; outputTokens: number; cost: number; model: string | null; failure: string | null }

const NOTHING: CallResult = { read: 0, written: 0, dropped: 0, inputTokens: 0, outputTokens: 0, cost: 0, model: null, failure: null }
const nameOfError = (error: unknown) => (error instanceof Error ? error.name : 'error')

async function readSome(locationId: string, isAbout: IsAbout, messageIds: string[], deps: LocationExtractionDeps): Promise<CallResult> {
  const reply = await deps.ask(messageIds)
  const result: CallResult = {
    ...NOTHING, read: messageIds.length, ...reply.usage, cost: costMicros(reply.model, reply.usage), model: reply.model,
  }
  const items = parseLocationFacts(reply.answer)
  if (items == null) return { ...result, failure: 'the answer does not match the schema' }

  // Read again here, whatever the site sent: the database says who wrote a message and in whose conversation.
  const cited = writtenByGuides(await readGuideMessages(ANY_GUIDE, items.map(i => i.message_id)))
  const messages = new Map(cited.map(m => [m.id, m]))
  const drop = (why: string) => {
    result.dropped++
    console.info('[location-facts] proposal dropped', JSON.stringify({ locationId, why }))
  }
  for (const item of items) {
    const why = objection(item, messages.get(item.message_id), isAbout)
    if (why != null || !isLocationFieldKey(item.field)) { drop(why ?? 'not a field of a location'); continue }
    try {
      const source = { ref: item.message_id, quote: item.quote.trim() }
      if (await proposeLocationField({ locationId, key: item.field, value: item.value, source }) != null) result.written++
    } catch (error) {
      drop(`refused by the database: ${nameOfError(error)}`)
    }
  }
  return result
}

/** One location. Always records the run, also when it finds nothing or a call fails. */
export async function extractLocationFacts(
  input: { locationId: string; actorId: string }, deps: LocationExtractionDeps,
): Promise<LocationRunSummary> {
  const { locationId, actorId } = input
  const about = await readLocationNames(locationId)
  if (about == null) throw new GuideFactError('not_found', `location ${locationId} is not there, or hidden`)
  const runId = await startLocationRun(locationId, actorId)

  let found: string[] = []
  let results: CallResult[] = []
  try {
    const talks = await readTalksAbout(await findTalksWith(spellingsOf(about.location)), about)
    found = talks.filter(m => m.worthReading).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || a.id.localeCompare(b.id)).map(m => m.id)
    const soFar = new Map<string, Named>(talks.map(m => [m.id, m.soFar]))
    const [read, twice] = [namesFor(about.location, about.known), standsTwice(about.location, about.known)]
    const isAbout: IsAbout = (quote, messageId) => isAboutLocation(read(quote), soFar.get(messageId) ?? NOTHING_NAMED, twice)
    const toRead = found.slice(0, LOCATION_MESSAGES_PER_RUN)
    const calls = Array.from({ length: Math.ceil(toRead.length / LOCATION_MESSAGES_PER_CALL) },
      (_, i) => toRead.slice(i * LOCATION_MESSAGES_PER_CALL, (i + 1) * LOCATION_MESSAGES_PER_CALL))
    results = await inTurns(calls, CALLS_AT_ONCE, ids =>
      readSome(locationId, isAbout, ids, deps).catch((error: unknown): CallResult => ({ ...NOTHING, failure: nameOfError(error) })))
  } catch (error) {
    results = [{ ...NOTHING, failure: `search: ${nameOfError(error)}` }]
  }

  const sum = (pick: (r: CallResult) => number) => results.reduce((n, r) => n + pick(r), 0)
  const failures = results.map(r => r.failure).filter(f => f != null)
  const summary: LocationRunSummary = {
    runId, status: failures.length === 0 ? 'done' : 'failed',
    messagesFound: found.length, messagesRead: sum(r => r.read), proposalsWritten: sum(r => r.written), proposalsDropped: sum(r => r.dropped),
  }
  const spent = { inputTokens: sum(r => r.inputTokens), outputTokens: sum(r => r.outputTokens), costMicros: sum(r => r.cost) }
  await finishLocationRun(runId, {
    ...summary, ...spent, model: results.find(r => r.model != null)?.model ?? null,
    failure: failures.length === 0 ? undefined : `${failures.length} of ${results.length} calls failed: ${failures.join('; ')}`.slice(0, 500),
  })
  // Ids, counts, tokens and cost only: never a message's text.
  console.info('[location-facts] run', JSON.stringify({ ...summary, locationId, ...spent, currency: 'USD', failed: failures.length }))
  return summary
}
